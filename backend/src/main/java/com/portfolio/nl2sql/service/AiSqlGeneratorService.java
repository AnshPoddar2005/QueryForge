package com.portfolio.nl2sql.service;

import com.portfolio.nl2sql.dto.AiSqlResponse;
import com.portfolio.nl2sql.dto.ChartType;
import com.portfolio.nl2sql.exception.AiGenerationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.converter.BeanOutputConverter;
import org.springframework.stereotype.Service;

import java.time.LocalDate;

/**
 * Natural language -> structured AiSqlResponse using Spring AI's ChatClient and BeanOutputConverter.
 * The provider (Ollama or OpenAI) is chosen by the active Spring profile.
 *
 * All dynamic text (schema, question, failed SQL, DB error) is passed as template PARAMETERS,
 * never concatenated into the template, so braces in user input cannot break prompt rendering.
 */
@Service
public class AiSqlGeneratorService {

    private static final Logger log = LoggerFactory.getLogger(AiSqlGeneratorService.class);

    private static final String SYSTEM_PROMPT = """
            You are a senior PostgreSQL 16 analytics engineer for an e-commerce business.
            Translate the user's question into ONE read-only PostgreSQL SELECT query and choose the best visualization.

            TODAY'S DATE: {today}

            DATABASE SCHEMA (the only tables you may use):
            {schema}

            SQL RULES:
            - Output exactly one SELECT statement. No semicolons, no comments, no markdown.
            - Use only the tables and columns listed above. Never reference system catalogs, pg_* objects or information_schema.
            - Do not use UNION, INTERSECT or EXCEPT. Use JOINs, subqueries or CTEs instead.
            - Revenue means SUM(order_items.subtotal). Exclude orders with status 'CANCELLED' from revenue and sales metrics.
            - Give every selected expression a short snake_case alias and wrap SUM/AVG results in ROUND(value, 2).
            - For monthly trends use TO_CHAR(DATE_TRUNC('month', orders.order_date), 'YYYY-MM') AS month and ORDER BY month.
            - Always end with LIMIT 500 or smaller (use a smaller LIMIT for "top N" questions).

            VISUALIZATION RULES (chartType must be exactly one of BAR, LINE, PIE, KPI_CARD, TABLE):
            - LINE: a measure over time. xAxisKey = the time column alias, yAxisKey = the measure alias.
            - BAR: comparing a measure across categories (up to about 15 rows). xAxisKey = category alias, yAxisKey = measure alias.
            - PIE: share of a whole across at most 8 categories. xAxisKey = category alias, yAxisKey = measure alias.
            - KPI_CARD: the result is one row with one number. yAxisKey = that column alias, xAxisKey = null.
            - TABLE: detailed listings or multi-column results. xAxisKey and yAxisKey = null.
            - xAxisKey and yAxisKey must exactly match column aliases in your SELECT.
            - explanation: one or two plain-English sentences describing what the query computes.
            """;

    private static final String QUESTION_USER = "{question}";

    private static final String REPAIR_USER = """
            Your previous SQL for the question below failed when executed.

            Question: {question}

            Failed SQL:
            {failedSql}

            PostgreSQL error:
            {error}

            Fix the SQL using only the schema in your instructions and return the corrected JSON.
            """;

    private final ChatClient chatClient;
    private final SchemaMetadataService schemaService;
    private final BeanOutputConverter<AiSqlResponse> converter = new BeanOutputConverter<>(AiSqlResponse.class);

    public AiSqlGeneratorService(ChatClient.Builder chatClientBuilder, SchemaMetadataService schemaService) {
        this.chatClient = chatClientBuilder.build();
        this.schemaService = schemaService;
    }

    public AiSqlResponse generate(String question) {
        return call(QUESTION_USER, question, null, null);
    }

    /** Self-healing: feed the failed query and the database error back to the model. */
    public AiSqlResponse repair(String question, String failedSql, String error) {
        return call(REPAIR_USER, question, failedSql, error);
    }

    // ------------------------------------------------------------------ internals

    private AiSqlResponse call(String userTemplate, String question, String failedSql, String error) {
        long start = System.nanoTime();
        try {
            AiSqlResponse raw = chatClient.prompt()
                    .system(s -> s.text(SYSTEM_PROMPT)
                            .param("today", LocalDate.now().toString())
                            .param("schema", schemaService.getSchemaDdl()))
                    .user(u -> {
                        u.text(userTemplate).param("question", question);
                        if (failedSql != null) {
                            u.param("failedSql", failedSql).param("error", error);
                        }
                    })
                    .call()
                    .entity(converter);
            AiSqlResponse clean = sanitize(raw);
            log.info("LLM responded in {} ms ({})", (System.nanoTime() - start) / 1_000_000, clean.chartType());
            return clean;
        } catch (AiGenerationException e) {
            throw e;
        } catch (RuntimeException e) {
            throw new AiGenerationException("The AI model failed to produce a valid response: " + e.getMessage(), e);
        }
    }

    private static AiSqlResponse sanitize(AiSqlResponse r) {
        if (r == null || r.sql() == null || r.sql().isBlank()) {
            throw new AiGenerationException("The AI model did not return a SQL query.");
        }
        String sql = r.sql().trim()
                .replaceAll("(?is)^```(?:sql)?\\s*", "")
                .replaceAll("(?s)\\s*```$", "")
                .trim();
        return new AiSqlResponse(sql, ChartType.from(r.chartType()).name(),
                blankToNull(r.xAxisKey()), blankToNull(r.yAxisKey()), r.explanation());
    }

    private static String blankToNull(String s) {
        return (s == null || s.isBlank() || s.equalsIgnoreCase("null")) ? null : s.trim();
    }
}