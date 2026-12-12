package com.portfolio.nl2sql.service;

import com.portfolio.nl2sql.dataset.DynamicDatasetRegistry;
import com.portfolio.nl2sql.dto.SchemaInfo;
import com.portfolio.nl2sql.security.SqlGuardrailService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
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
- Inspects the database once at startup (lazily retried if the DB was not ready) and caches:
-  - CREATE TABLE DDL with PK/FK/allowed-value constraints for the LLM prompt
-  - a structured SchemaInfo for the schema explorer drawer
 *
- Columns come from information_schema (visible to a SELECT-only role). Constraints come from
- pg_catalog.pg_constraint, because information_schema hides constraints from SELECT-only roles.
- This service is trusted code; the guardrail restrictions apply to AI-generated SQL only.
 *
- Uploaded CSV datasets (csv_* tables) are NOT part of the cached snapshot: they come and go, so
- getSchemaInfo() appends the currently registered ones on every call (their column list is kept
- in DynamicDatasetRegistry). The LLM prompt DDL stays limited to the business tables; a query
- scoped to an uploaded dataset receives that dataset's DDL from AnalyticsController.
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
    private final DynamicDatasetRegistry datasetRegistry;
    private volatile Snapshot snapshot;

    @Autowired
    public SchemaMetadataService(@Qualifier("analyticsJdbcTemplate") JdbcTemplate jdbc,
                                 DynamicDatasetRegistry datasetRegistry) {
        this.jdbc = jdbc;
        this.datasetRegistry = datasetRegistry;
    }

    /** Business tables only (no uploaded datasets). */
    public SchemaMetadataService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
        this.datasetRegistry = null;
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

    /** Business tables plus every currently registered uploaded csv_* table. */
    public SchemaInfo getSchemaInfo() {
        SchemaInfo base = current().info();
        if (datasetRegistry == null) {
            return base;
        }
        List<DynamicDatasetRegistry.DatasetMeta> uploaded;
        try {
            uploaded = datasetRegistry.list();
        } catch (RuntimeException e) {
            log.warn("Uploaded datasets could not be listed: {}", e.getMessage());
            return base;
        }
        if (uploaded.isEmpty()) {
            return base;
        }
        List<SchemaInfo.Table> tables = new ArrayList<>(base.tables());
        for (DynamicDatasetRegistry.DatasetMeta meta : uploaded) {
            List<SchemaInfo.Column> columns = new ArrayList<>();
            for (DynamicDatasetRegistry.DatasetColumn c : meta.columns()) {
                columns.add(new SchemaInfo.Column(c.name(), c.type(), true, false, null));
            }
            tables.add(new SchemaInfo.Table(meta.tableName(), columns));
        }
        return new SchemaInfo(tables);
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
