package com.portfolio.nl2sql.service;

import com.portfolio.nl2sql.dto.AiSqlResponse;
import com.portfolio.nl2sql.dto.ChartType;
import com.portfolio.nl2sql.dto.QueryResponse;
import com.portfolio.nl2sql.exception.SqlExecutionException;
import com.portfolio.nl2sql.exception.UnsafeSqlException;
import com.portfolio.nl2sql.service.AnalyticsExecutionService.ExecutionResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Request pipeline: Redis cache -> (LLM) -> AST guardrail -> sandboxed execution (+ self-healing)
 * -> cache write -> response. Phase 4 wraps this with rate limiting and audit logging.
 */
@Service
public class AnalyticsQueryService {

    private static final Logger log = LoggerFactory.getLogger(AnalyticsQueryService.class);

    private final QueryCacheService cache;
    private final AiSqlGeneratorService ai;
    private final AnalyticsExecutionService execution;

    public AnalyticsQueryService(QueryCacheService cache, AiSqlGeneratorService ai, AnalyticsExecutionService execution) {
        this.cache = cache;
        this.ai = ai;
        this.execution = execution;
    }

    public QueryResponse query(String rawQuestion) {
        long startNanos = System.nanoTime();
        String question = rawQuestion.trim();

        ExecutionResult result = null;
        boolean cacheHit = false;

        Optional<AiSqlResponse> cached = cache.find(question);
        if (cached.isPresent()) {
            try {
                result = execution.executeOnce(cached.get());
                cacheHit = true;
            } catch (UnsafeSqlException | SqlExecutionException e) {
                log.warn("Cached SQL is no longer valid ({}); evicting and regenerating", e.getMessage());
                cache.evict(question);
            }
        }

        if (result == null) {
            AiSqlResponse generated = ai.generate(question);
            result = execution.executeWithRepair(question, generated);
        }

        AiSqlResponse finalResponse = reconcileAxisKeys(result.response(), result.rows());
        if (!cacheHit) {
            cache.put(question, finalResponse);
        }

        long elapsedMs = (System.nanoTime() - startNanos) / 1_000_000;
        return new QueryResponse(
                UUID.randomUUID(),
                question,
                finalResponse.sql(),
                ChartType.from(finalResponse.chartType()),
                finalResponse.xAxisKey(),
                finalResponse.yAxisKey(),
                finalResponse.explanation(),
                result.rows(),
                elapsedMs,
                cacheHit);
    }

    /**
     * Small local models often name axis keys that are not in the result set. Match them
     * case-insensitively against the real columns, fall back to the first text / numeric column,
     * and downgrade to TABLE when a chart cannot be drawn from the data.
     */
    private static AiSqlResponse reconcileAxisKeys(AiSqlResponse r, List<Map<String, Object>> rows) {
        ChartType type = ChartType.from(r.chartType());
        if (type == ChartType.TABLE || rows.isEmpty()) {
            return r;
        }
        Map<String, Object> first = rows.get(0);

        String x = matchColumn(first, r.xAxisKey());
        String y = matchColumn(first, r.yAxisKey());
        if (x == null && type != ChartType.KPI_CARD) {
            x = firstColumn(first, false, null);
        }
        if (y == null) {
            y = firstColumn(first, true, x);
        }
        if (y == null || (type == ChartType.KPI_CARD && rows.size() != 1)) {
            return new AiSqlResponse(r.sql(), ChartType.TABLE.name(), null, null, r.explanation());
        }
        return new AiSqlResponse(r.sql(), type.name(), type == ChartType.KPI_CARD ? null : x, y, r.explanation());
    }

    private static String matchColumn(Map<String, Object> row, String key) {
        if (key == null) {
            return null;
        }
        for (String column : row.keySet()) {
            if (column.equalsIgnoreCase(key)) {
                return column;
            }
        }
        return null;
    }

    private static String firstColumn(Map<String, Object> row, boolean numeric, String exclude) {
        for (Map.Entry<String, Object> e : row.entrySet()) {
            boolean isNumber = e.getValue() instanceof Number;
            if (isNumber == numeric && !e.getKey().equals(exclude)) {
                return e.getKey();
            }
        }
        return null;
    }
}