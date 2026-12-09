package com.portfolio.nl2sql.service;

import com.portfolio.nl2sql.config.AnalyticsProperties;
import com.portfolio.nl2sql.dto.AiSqlResponse;
import com.portfolio.nl2sql.exception.SqlExecutionException;
import com.portfolio.nl2sql.exception.UnsafeSqlException;
import com.portfolio.nl2sql.exception.UnsafeSqlException.Violation;
import com.portfolio.nl2sql.security.SqlGuardrailService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.stereotype.Service;

import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Runs guardrail-approved SQL on the read-only analytics DataSource (5 s timeout) and implements
 * the self-healing loop: on a repairable PostgreSQL error the failed SQL and the error message
 * are sent back to the LLM, up to app.analytics.max-repair-attempts times.
 *
 * Security violations are NEVER sent back to the LLM for "fixing". Only unparsable SQL and
 * repairable PostgreSQL errors (syntax, unknown column, type mismatch...) are retried.
 */
@Service
public class AnalyticsExecutionService {

    private static final Logger log = LoggerFactory.getLogger(AnalyticsExecutionService.class);

    public record ExecutionResult(AiSqlResponse response, List<Map<String, Object>> rows, int repairAttempts) {
    }

    private final SqlGuardrailService guardrail;
    private final AiSqlGeneratorService ai;
    private final JdbcTemplate analyticsJdbc;
    private final AnalyticsProperties props;

    public AnalyticsExecutionService(SqlGuardrailService guardrail,
                                     AiSqlGeneratorService ai,
                                     @Qualifier("analyticsJdbcTemplate") JdbcTemplate analyticsJdbc,
                                     AnalyticsProperties props) {
        this.guardrail = guardrail;
        this.ai = ai;
        this.analyticsJdbc = analyticsJdbc;
        this.props = props;
    }

    /** Guardrail + execute, no retries (used for cached SQL). */
    public ExecutionResult executeOnce(AiSqlResponse candidate) {
        String safeSql = guardrail.validateAndRewrite(candidate.sql());
        List<Map<String, Object>> rows = runReadOnly(safeSql);
        return new ExecutionResult(candidate.withSql(safeSql), rows, 0);
    }

    /** Guardrail + execute with the auto-repair loop. */
    public ExecutionResult executeWithRepair(String question, AiSqlResponse candidate) {
        AiSqlResponse current = candidate;
        for (int repairs = 0; ; repairs++) {
            String error;
            RuntimeException failure;
            try {
                ExecutionResult ok = executeOnce(current);
                return new ExecutionResult(ok.response(), ok.rows(), repairs);
            } catch (UnsafeSqlException e) {
                if (e.getViolation() != Violation.PARSE_ERROR) {
                    throw e;                                   // security violation: never retry
                }
                failure = e;
                error = describeParseFailure(e);
            } catch (SqlExecutionException e) {
                if (!e.isRepairable()) {
                    throw e;                                   // timeout, permissions, connectivity...
                }
                failure = e;
                error = e.getMessage();
            }

            if (repairs >= props.maxRepairAttempts()) {
                throw failure;
            }
            log.warn("SQL attempt {} failed ({}); asking the LLM to repair it", repairs + 1, error);
            current = ai.repair(question, current.sql(), error);
        }
    }

    // ------------------------------------------------------------------ execution

    private List<Map<String, Object>> runReadOnly(String sql) {
        ResultSetExtractor<List<Map<String, Object>>> extractor = rs -> {
            ResultSetMetaData md = rs.getMetaData();
            int cols = md.getColumnCount();
            String[] labels = new String[cols];
            for (int i = 0; i < cols; i++) {
                labels[i] = md.getColumnLabel(i + 1);
            }
            List<Map<String, Object>> out = new ArrayList<>();
            while (rs.next() && out.size() < SqlGuardrailService.MAX_ROWS) {
                Map<String, Object> row = new LinkedHashMap<>();
                for (int i = 0; i < cols; i++) {
                    row.put(labels[i], normalize(rs.getObject(i + 1)));
                }
                out.add(row);
            }
            return out;
        };

        try {
            return analyticsJdbc.query(sql, extractor);
        } catch (DataAccessException e) {
            SQLException sqlEx = findSqlException(e);
            String state = sqlEx != null ? sqlEx.getSQLState() : null;
            String message = clip(sqlEx != null ? sqlEx.getMessage() : e.getMessage());
            if ("57014".equals(state)) {
                message = "The query exceeded the " + props.queryTimeout().toSeconds() + " second time limit.";
            }
            throw new SqlExecutionException(message, state, isRepairable(state), e);
        }
    }

    /** SQLSTATE class 42 (syntax / unknown column / unknown table / ...) and 22 (bad data values). */
    private static boolean isRepairable(String sqlState) {
        if (sqlState == null) {
            return false;
        }
        return (sqlState.startsWith("42") && !sqlState.equals("42501")) || sqlState.startsWith("22");
    }

    private static SQLException findSqlException(Throwable t) {
        while (t != null) {
            if (t instanceof SQLException s) {
                return s;
            }
            t = t.getCause();
        }
        return null;
    }

    private static Object normalize(Object v) {
        if (v == null || v instanceof Number || v instanceof Boolean || v instanceof String) {
            return v;
        }
        if (v instanceof java.sql.Timestamp ts) {
            return ts.toInstant().toString();
        }
        if (v instanceof java.sql.Date d) {
            return d.toLocalDate().toString();
        }
        return v.toString();   // UUID, java.time types, PGobject, arrays...
    }

    private static String describeParseFailure(UnsafeSqlException e) {
        Throwable cause = e.getCause();
        String detail = (cause != null && cause.getMessage() != null) ? cause.getMessage() : e.getMessage();
        return "SQL parse error: " + clip(detail);
    }

    private static String clip(String s) {
        if (s == null) {
            return "unknown error";
        }
        String oneLine = s.replaceAll("\\s+", " ").trim();
        return oneLine.length() > 400 ? oneLine.substring(0, 400) + "..." : oneLine;
    }
}