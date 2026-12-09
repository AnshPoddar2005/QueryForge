# Setup-Phase3.ps1
# Phase 3: Spring Boot app, config/profiles, SchemaMetadataService, Spring AI SQL generator,
#          self-healing execution loop, Redis SQL cache, REST controller (/query, /schema)
# Run:  powershell -ExecutionPolicy Bypass -File .\Setup-Phase3.ps1

$ErrorActionPreference = 'Stop'
$Root = 'C:\Text_To_SQL'

if (-not (Test-Path (Join-Path $Root 'backend\src\main\java\com\portfolio\nl2sql\security\SqlGuardrailService.java'))) {
    throw "Phase 2 not found in $Root. Run Setup-Phase2.ps1 first."
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
function Write-File([string]$RelPath, [string]$Content) {
    $full = Join-Path $Root $RelPath
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [System.IO.File]::WriteAllText($full, $Content, $utf8NoBom)
    Write-Host "Wrote $full"
}

$j = 'backend\src\main\java\com\portfolio\nl2sql'
$r = 'backend\src\main\resources'

# ====================== Nl2SqlApplication ======================
Write-File "$j\Nl2SqlApplication.java" @'
package com.portfolio.nl2sql;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class Nl2SqlApplication {

    public static void main(String[] args) {
        SpringApplication.run(Nl2SqlApplication.class, args);
    }
}
'@

# ====================== config ======================
Write-File "$j\config\AnalyticsProperties.java" @'
package com.portfolio.nl2sql.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/** Bound from app.analytics.* in application.yml. */
@ConfigurationProperties(prefix = "app.analytics")
public record AnalyticsProperties(
        /* How many times a failed query is sent back to the LLM for repair. */
        @DefaultValue("2") int maxRepairAttempts,
        /* TTL of the question -> verified SQL cache in Redis. */
        @DefaultValue("24h") Duration cacheTtl,
        /* Statement timeout applied to AI-generated queries. */
        @DefaultValue("5s") Duration queryTimeout) {
}
'@

Write-File "$j\config\DataSourceConfig.java" @'
package com.portfolio.nl2sql.config;

import com.portfolio.nl2sql.security.SqlGuardrailService;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;

/**
 * Two completely separate connection pools:
 *  - analyticsDataSource: analytics_reader (SELECT-only, read-only session) for AI-generated SQL
 *  - auditDataSource:     audit_writer (INSERT/SELECT on query_audit_logs only), used from Phase 4
 */
@Configuration
public class DataSourceConfig {

    @Bean
    public DataSource analyticsDataSource(
            @Value("${app.datasource.analytics.url}") String url,
            @Value("${app.datasource.analytics.username}") String username,
            @Value("${app.datasource.analytics.password}") String password) {
        return pool("analytics-pool", url, username, password, 5, true);
    }

    @Bean
    public DataSource auditDataSource(
            @Value("${app.datasource.audit.url}") String url,
            @Value("${app.datasource.audit.username}") String username,
            @Value("${app.datasource.audit.password}") String password) {
        return pool("audit-pool", url, username, password, 3, false);
    }

    @Bean
    public JdbcTemplate analyticsJdbcTemplate(@Qualifier("analyticsDataSource") DataSource dataSource,
                                              AnalyticsProperties props) {
        JdbcTemplate template = new JdbcTemplate(dataSource);
        template.setQueryTimeout((int) props.queryTimeout().toSeconds());   // JDBC-level statement timeout
        template.setMaxRows(SqlGuardrailService.MAX_ROWS);                  // belt and braces next to LIMIT 500
        return template;
    }

    @Bean
    public JdbcTemplate auditJdbcTemplate(@Qualifier("auditDataSource") DataSource dataSource) {
        return new JdbcTemplate(dataSource);
    }

    private static HikariDataSource pool(String name, String url, String user, String password,
                                         int maxSize, boolean readOnly) {
        HikariConfig cfg = new HikariConfig();
        cfg.setPoolName(name);
        cfg.setJdbcUrl(url);
        cfg.setUsername(user);
        cfg.setPassword(password);
        cfg.setMaximumPoolSize(maxSize);
        cfg.setReadOnly(readOnly);
        cfg.setInitializationFailTimeout(-1); // do not fail startup if the DB is briefly unavailable
        return new HikariDataSource(cfg);
    }
}
'@

# ====================== dto ======================
Write-File "$j\dto\ChartType.java" @'
package com.portfolio.nl2sql.dto;

import java.util.Locale;

public enum ChartType {
    BAR, LINE, PIE, KPI_CARD, TABLE;

    /** Lenient parser for LLM output; anything unknown falls back to TABLE. */
    public static ChartType from(String raw) {
        if (raw == null) {
            return TABLE;
        }
        String n = raw.trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
        return switch (n) {
            case "BAR", "BAR_CHART" -> BAR;
            case "LINE", "LINE_CHART" -> LINE;
            case "PIE", "PIE_CHART", "DONUT" -> PIE;
            case "KPI", "KPI_CARD", "METRIC", "NUMBER" -> KPI_CARD;
            default -> TABLE;
        };
    }
}
'@

Write-File "$j\dto\AiSqlResponse.java" @'
package com.portfolio.nl2sql.dto;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;

/** Structured output the LLM must return (parsed by Spring AI's BeanOutputConverter). */
public record AiSqlResponse(
        @JsonPropertyDescription("A single PostgreSQL SELECT statement ending in LIMIT 500 or less, no trailing semicolon")
        String sql,
        @JsonPropertyDescription("Exactly one of: BAR, LINE, PIE, KPI_CARD, TABLE")
        String chartType,
        @JsonPropertyDescription("Result column alias for the X axis / category labels; null for KPI_CARD and TABLE")
        String xAxisKey,
        @JsonPropertyDescription("Result column alias holding the numeric measure; null for TABLE")
        String yAxisKey,
        @JsonPropertyDescription("One or two plain-English sentences describing what the query computes")
        String explanation) {

    public AiSqlResponse withSql(String newSql) {
        return new AiSqlResponse(newSql, chartType, xAxisKey, yAxisKey, explanation);
    }
}
'@

Write-File "$j\dto\QueryRequest.java" @'
package com.portfolio.nl2sql.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record QueryRequest(
        @NotBlank(message = "question must not be blank")
        @Size(max = 500, message = "question must be at most 500 characters")
        String question) {
}
'@

Write-File "$j\dto\QueryResponse.java" @'
package com.portfolio.nl2sql.dto;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Response contract for POST /api/v1/analytics/query. */
public record QueryResponse(
        UUID queryId,
        String question,
        String sql,
        ChartType chartType,
        String xAxisKey,
        String yAxisKey,
        String explanation,
        List<Map<String, Object>> rows,
        long executionTimeMs,
        boolean cacheHit) {
}
'@

Write-File "$j\dto\SchemaInfo.java" @'
package com.portfolio.nl2sql.dto;

import java.util.List;

/** Response for GET /api/v1/analytics/schema (feeds the schema explorer drawer). */
public record SchemaInfo(List<Table> tables) {

    public record Table(String name, List<Column> columns) {
    }

    /** references is e.g. "customers.customer_id" for a foreign key, otherwise null. */
    public record Column(String name, String dataType, boolean nullable, boolean primaryKey, String references) {
    }
}
'@

# ====================== exceptions ======================
Write-File "$j\exception\AiGenerationException.java" @'
package com.portfolio.nl2sql.exception;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

/** The LLM failed, timed out, or returned unusable output. */
@ResponseStatus(HttpStatus.BAD_GATEWAY)
public class AiGenerationException extends RuntimeException {

    public AiGenerationException(String message) {
        super(message);
    }

    public AiGenerationException(String message, Throwable cause) {
        super(message, cause);
    }
}
'@

Write-File "$j\exception\SqlExecutionException.java" @'
package com.portfolio.nl2sql.exception;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

/** PostgreSQL rejected or aborted the (already guardrail-approved) query. */
@ResponseStatus(HttpStatus.UNPROCESSABLE_ENTITY)
public class SqlExecutionException extends RuntimeException {

    private final String sqlState;
    private final boolean repairable;

    public SqlExecutionException(String message, String sqlState, boolean repairable, Throwable cause) {
        super(message, cause);
        this.sqlState = sqlState;
        this.repairable = repairable;
    }

    public String getSqlState() {
        return sqlState;
    }

    /** True for SQL mistakes the LLM can plausibly fix (syntax, unknown column, type mismatch...). */
    public boolean isRepairable() {
        return repairable;
    }
}
'@

# ====================== SchemaMetadataService ======================
Write-File "$j\service\SchemaMetadataService.java" @'
package com.portfolio.nl2sql.service;

import com.portfolio.nl2sql.dto.SchemaInfo;
import com.portfolio.nl2sql.security.SqlGuardrailService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Inspects the database once at startup (lazily retried if the DB was not ready) and caches:
 *  - CREATE TABLE DDL with PK/FK/allowed-value constraints for the LLM prompt
 *  - a structured SchemaInfo for the schema explorer drawer
 *
 * Columns come from information_schema (visible to a SELECT-only role). Constraints come from
 * pg_catalog.pg_constraint, because information_schema hides constraints from SELECT-only roles.
 * This service is trusted code; the guardrail restrictions apply to AI-generated SQL only.
 */
@Service
public class SchemaMetadataService {

    private static final Logger log = LoggerFactory.getLogger(SchemaMetadataService.class);

    private static final Pattern PK_PATTERN = Pattern.compile("PRIMARY KEY \\(([^)]+)\\)");
    private static final Pattern FK_PATTERN =
            Pattern.compile("FOREIGN KEY \\(([^)]+)\\) REFERENCES ([\\w.\"]+)\\(([^)]+)\\)");

    private static final String COLUMNS_SQL = """
            SELECT table_name, column_name, data_type, character_maximum_length,
                   numeric_precision, numeric_scale, is_nullable, is_generated, generation_expression
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name IN (%s)
            ORDER BY table_name, ordinal_position
            """;

    private static final String CONSTRAINTS_SQL = """
            SELECT c.conrelid::regclass::text AS table_name,
                   c.contype::text            AS contype,
                   pg_get_constraintdef(c.oid) AS definition
            FROM pg_catalog.pg_constraint c
            JOIN pg_catalog.pg_namespace n ON n.oid = c.connamespace
            WHERE n.nspname = 'public' AND c.contype IN ('p', 'f', 'c')
            ORDER BY c.conrelid::regclass::text, c.contype, c.conname
            """;

    private record ColumnRow(String table, String name, String type, boolean nullable,
                             boolean generated, String generationExpression) {
    }

    private record ConstraintRow(String table, String type, String definition) {
    }

    private record Snapshot(String ddl, SchemaInfo info) {
    }

    private final JdbcTemplate jdbc;
    private volatile Snapshot snapshot;

    public SchemaMetadataService(@Qualifier("analyticsJdbcTemplate") JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void loadOnStartup() {
        try {
            refresh();
        } catch (Exception e) {
            log.warn("Schema could not be loaded at startup; it will be loaded on first use. Cause: {}", e.getMessage());
        }
    }

    /** CREATE TABLE statements plus relationship hints, ready to paste into an LLM prompt. */
    public String getSchemaDdl() {
        return current().ddl();
    }

    public SchemaInfo getSchemaInfo() {
        return current().info();
    }

    public synchronized void refresh() {
        this.snapshot = load();
        log.info("Schema metadata cached: {} tables", snapshot.info().tables().size());
    }

    private Snapshot current() {
        Snapshot s = snapshot;
        if (s == null) {
            refresh();
            s = snapshot;
        }
        return s;
    }

    // ------------------------------------------------------------------ loading

    private Snapshot load() {
        List<String> allowed = SqlGuardrailService.DEFAULT_ALLOWED_TABLES.stream().sorted().toList();
        String placeholders = String.join(", ", Collections.nCopies(allowed.size(), "?"));

        List<ColumnRow> columnRows = jdbc.query(COLUMNS_SQL.formatted(placeholders), (rs, i) -> new ColumnRow(
                rs.getString("table_name"),
                rs.getString("column_name"),
                formatType(rs.getString("data_type"),
                        rs.getObject("character_maximum_length", Integer.class),
                        rs.getObject("numeric_precision", Integer.class),
                        rs.getObject("numeric_scale", Integer.class)),
                "YES".equals(rs.getString("is_nullable")),
                "ALWAYS".equals(rs.getString("is_generated")),
                rs.getString("generation_expression")), allowed.toArray());

        if (columnRows.isEmpty()) {
            throw new IllegalStateException(
                    "No tables visible to the analytics role. Has db/init.sql run, and is the DB reachable?");
        }

        List<ConstraintRow> constraints = jdbc.query(CONSTRAINTS_SQL, (rs, i) ->
                        new ConstraintRow(rs.getString("table_name"), rs.getString("contype"),
                                tidy(rs.getString("definition"))))
                .stream()
                .filter(c -> allowed.contains(c.table()))
                .filter(c -> !c.type().equals("c") || c.definition().contains("ARRAY["))   // keep allowed-value lists only
                .toList();

        Map<String, List<ColumnRow>> columnsByTable = columnRows.stream()
                .collect(Collectors.groupingBy(ColumnRow::table, LinkedHashMap::new, Collectors.toList()));

        Map<String, Set<String>> primaryKeys = new HashMap<>();
        Map<String, String> foreignKeyRefs = new HashMap<>();   // "table.column" -> "reftable.refcolumn"
        Map<String, Integer> fkCount = new HashMap<>();
        List<String> relationships = new ArrayList<>();

        for (ConstraintRow c : constraints) {
            if (c.type().equals("p")) {
                Matcher m = PK_PATTERN.matcher(c.definition());
                if (m.find()) {
                    primaryKeys.computeIfAbsent(c.table(), k -> new HashSet<>()).addAll(splitColumns(m.group(1)));
                }
            } else if (c.type().equals("f")) {
                Matcher m = FK_PATTERN.matcher(c.definition());
                if (m.find()) {
                    List<String> cols = splitColumns(m.group(1));
                    String refTable = lastSegment(m.group(2));
                    List<String> refCols = splitColumns(m.group(3));
                    for (int i = 0; i < cols.size() && i < refCols.size(); i++) {
                        String ref = refTable + "." + refCols.get(i);
                        foreignKeyRefs.put(c.table() + "." + cols.get(i), ref);
                        relationships.add(c.table() + "." + cols.get(i) + " -> " + ref);
                    }
                    fkCount.merge(c.table(), 1, Integer::sum);
                }
            }
        }

        // Parents before children so the DDL reads naturally for the LLM.
        List<String> tableOrder = columnsByTable.keySet().stream()
                .sorted(Comparator.<String>comparingInt(t -> fkCount.getOrDefault(t, 0))
                        .thenComparing(Comparator.naturalOrder()))
                .toList();

        StringBuilder ddl = new StringBuilder();
        List<SchemaInfo.Table> tables = new ArrayList<>();

        for (String table : tableOrder) {
            List<String> lines = new ArrayList<>();
            List<SchemaInfo.Column> infoColumns = new ArrayList<>();
            Set<String> pk = primaryKeys.getOrDefault(table, Set.of());

            for (ColumnRow col : columnsByTable.get(table)) {
                StringBuilder line = new StringBuilder("  ").append(col.name()).append(' ').append(col.type());
                if (col.generated()) {
                    line.append(" GENERATED ALWAYS AS ").append(col.generationExpression()).append(" STORED");
                } else if (!col.nullable()) {
                    line.append(" NOT NULL");
                }
                lines.add(line.toString());
                infoColumns.add(new SchemaInfo.Column(col.name(), col.type(), col.nullable(),
                        pk.contains(col.name()), foreignKeyRefs.get(table + "." + col.name())));
            }
            for (ConstraintRow c : constraints) {
                if (c.table().equals(table)) {
                    lines.add("  " + c.definition());
                }
            }
            ddl.append("CREATE TABLE ").append(table).append(" (\n")
                    .append(String.join(",\n", lines)).append("\n);\n\n");
            tables.add(new SchemaInfo.Table(table, infoColumns));
        }

        if (!relationships.isEmpty()) {
            ddl.append("-- Relationships (join paths):\n");
            relationships.forEach(r -> ddl.append("-- ").append(r).append('\n'));
        }
        return new Snapshot(ddl.toString().trim(), new SchemaInfo(tables));
    }

    // ------------------------------------------------------------------ helpers

    private static String formatType(String dataType, Integer charLen, Integer precision, Integer scale) {
        return switch (dataType) {
            case "character varying" -> charLen != null ? "VARCHAR(" + charLen + ")" : "VARCHAR";
            case "numeric" -> precision != null ? "NUMERIC(" + precision + "," + (scale == null ? 0 : scale) + ")" : "NUMERIC";
            case "timestamp with time zone" -> "TIMESTAMPTZ";
            default -> dataType.toUpperCase(Locale.ROOT);
        };
    }

    /** Cosmetic clean-up of pg_get_constraintdef output (drops redundant casts) to keep the prompt readable. */
    private static String tidy(String def) {
        return def.replace("::character varying", "")
                .replace("::text[]", "")
                .replace("::text", "")
                .replace("::numeric", "");
    }

    private static List<String> splitColumns(String csv) {
        return java.util.Arrays.stream(csv.split(","))
                .map(s -> s.trim().replace("\"", ""))
                .toList();
    }

    private static String lastSegment(String qualified) {
        String clean = qualified.replace("\"", "");
        int dot = clean.lastIndexOf('.');
        return dot >= 0 ? clean.substring(dot + 1) : clean;
    }
}
'@

# ====================== AiSqlGeneratorService ======================
Write-File "$j\service\AiSqlGeneratorService.java" @'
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
'@

# ====================== AnalyticsExecutionService ======================
Write-File "$j\service\AnalyticsExecutionService.java" @'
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
'@

# ====================== QueryCacheService ======================
Write-File "$j\service\QueryCacheService.java" @'
package com.portfolio.nl2sql.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.portfolio.nl2sql.config.AnalyticsProperties;
import com.portfolio.nl2sql.dto.AiSqlResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;

/**
 * Redis cache: normalized question -> VERIFIED SQL (plus chart metadata), 24 h TTL by default.
 * Only the SQL is cached, never result rows, so a cache hit skips the LLM but still reads fresh data.
 * Matching is normalization-based (case, whitespace, trailing punctuation), not embedding-based.
 * Redis problems never break a request: they degrade to a cache miss.
 */
@Service
public class QueryCacheService {

    private static final Logger log = LoggerFactory.getLogger(QueryCacheService.class);
    private static final String PREFIX = "nl2sql:sql:";

    private final StringRedisTemplate redis;
    private final ObjectMapper mapper;
    private final AnalyticsProperties props;

    public QueryCacheService(StringRedisTemplate redis, ObjectMapper mapper, AnalyticsProperties props) {
        this.redis = redis;
        this.mapper = mapper;
        this.props = props;
    }

    public Optional<AiSqlResponse> find(String question) {
        try {
            String json = redis.opsForValue().get(key(question));
            return json == null ? Optional.empty() : Optional.of(mapper.readValue(json, AiSqlResponse.class));
        } catch (Exception e) {
            log.warn("Redis cache lookup failed, treating as miss: {}", e.getMessage());
            return Optional.empty();
        }
    }

    public void put(String question, AiSqlResponse response) {
        try {
            redis.opsForValue().set(key(question), mapper.writeValueAsString(response), props.cacheTtl());
        } catch (Exception e) {
            log.warn("Redis cache write failed: {}", e.getMessage());
        }
    }

    public void evict(String question) {
        try {
            redis.delete(key(question));
        } catch (Exception e) {
            log.warn("Redis cache eviction failed: {}", e.getMessage());
        }
    }

    static String normalize(String question) {
        return question.toLowerCase(Locale.ROOT).trim()
                .replaceAll("\\s+", " ")
                .replaceAll("[?.!]+$", "")
                .trim();
    }

    static String key(String question) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256")
                    .digest(normalize(question).getBytes(StandardCharsets.UTF_8));
            return PREFIX + HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
'@

# ====================== AnalyticsQueryService (orchestrator) ======================
Write-File "$j\service\AnalyticsQueryService.java" @'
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
'@

# ====================== controller ======================
Write-File "$j\controller\AnalyticsController.java" @'
package com.portfolio.nl2sql.controller;

import com.portfolio.nl2sql.dto.QueryRequest;
import com.portfolio.nl2sql.dto.QueryResponse;
import com.portfolio.nl2sql.dto.SchemaInfo;
import com.portfolio.nl2sql.service.AnalyticsQueryService;
import com.portfolio.nl2sql.service.SchemaMetadataService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/analytics")
public class AnalyticsController {

    private final AnalyticsQueryService queryService;
    private final SchemaMetadataService schemaService;

    public AnalyticsController(AnalyticsQueryService queryService, SchemaMetadataService schemaService) {
        this.queryService = queryService;
        this.schemaService = schemaService;
    }

    @PostMapping("/query")
    public QueryResponse query(@Valid @RequestBody QueryRequest request) {
        return queryService.query(request.question());
    }

    @GetMapping("/schema")
    public SchemaInfo schema() {
        return schemaService.getSchemaInfo();
    }
}
'@

# ====================== application.yml (+ profiles) ======================
Write-File "$r\application.yml" @'
server:
  port: 8080

spring:
  application:
    name: nl2sql-analytics-engine
  profiles:
    default: ollama            # run with -Dspring-boot.run.profiles=openai to switch
  mvc:
    problemdetails:
      enabled: true
  data:
    redis:
      host: ${REDIS_HOST:localhost}
      port: ${REDIS_PORT:6379}
      timeout: 2s

app:
  datasource:
    analytics:                 # read-only role used for AI-generated SQL
      url: ${DB_URL:jdbc:postgresql://localhost:5432/nl2sql}
      username: ${ANALYTICS_DB_USER:analytics_reader}
      password: ${ANALYTICS_DB_PASSWORD:reader_pass}
    audit:                     # append-only writer used for query_audit_logs (Phase 4)
      url: ${DB_URL:jdbc:postgresql://localhost:5432/nl2sql}
      username: ${AUDIT_DB_USER:audit_writer}
      password: ${AUDIT_DB_PASSWORD:audit_pass}
  analytics:
    max-repair-attempts: 2
    cache-ttl: 24h
    query-timeout: 5s

logging:
  level:
    com.portfolio.nl2sql: INFO
'@

Write-File "$r\application-ollama.yml" @'
# Local, free: Ollama with qwen2.5-coder:7b  (ollama pull qwen2.5-coder:7b)
spring:
  ai:
    model:
      chat: ollama
      # Disable every other model type so the OpenAI starter on the classpath needs no API key.
      embedding: none
      image: none
      moderation: none
      audio:
        speech: none
        transcription: none
    ollama:
      base-url: ${OLLAMA_BASE_URL:http://localhost:11434}
      chat:
        options:
          model: ${OLLAMA_MODEL:qwen2.5-coder:7b}
          temperature: 0.0
          format: json
  http:
    client:
      read-timeout: 120s
'@

Write-File "$r\application-openai.yml" @'
# Hosted: OpenAI gpt-4o-mini  (set the OPENAI_API_KEY environment variable)
spring:
  ai:
    model:
      chat: openai
      embedding: none
      image: none
      moderation: none
      audio:
        speech: none
        transcription: none
    openai:
      api-key: ${OPENAI_API_KEY}
      chat:
        options:
          model: ${OPENAI_MODEL:gpt-4o-mini}
          temperature: 0.0
  http:
    client:
      read-timeout: 60s
'@

Write-Host ""
Write-Host "Phase 3 files written." -ForegroundColor Green
Write-Host "1) docker compose up -d                       (in $Root)"
Write-Host "2) ollama pull qwen2.5-coder:7b               (default profile)"
Write-Host "3) cd $Root\backend ; mvn spring-boot:run"
Write-Host "   OpenAI instead:  `$env:OPENAI_API_KEY='sk-...' ; mvn spring-boot:run '-Dspring-boot.run.profiles=openai'"
Write-Host "4) Invoke-RestMethod -Method Post -Uri http://localhost:8080/api/v1/analytics/query -ContentType 'application/json' -Body '{\"question\":\"Show monthly revenue by product category\"}'"