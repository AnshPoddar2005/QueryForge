package com.portfolio.nl2sql.dataset;

import com.portfolio.nl2sql.dataset.DynamicDatasetRegistry.DatasetColumn;
import com.portfolio.nl2sql.dataset.DynamicDatasetRegistry.DatasetMeta;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.StringReader;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Types;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
- Turns an uploaded CSV into a real PostgreSQL table (csv_&lt;name&gt;_&lt;6 chars&gt;).
 *
- Limits: 5,000 data rows, 40 columns (larger files are rejected, never silently truncated).
- All identifiers are reduced to [a-z0-9_] and column names that would trip the SQL guardrail
- (reserved words, DML keywords) get a "_col" suffix.
 */
@Service
public class CsvUploadService {

    private static final Logger log = LoggerFactory.getLogger(CsvUploadService.class);

    public static final int MAX_ROWS = 5_000;
    public static final int MAX_COLUMNS = 40;
    private static final int MAX_TABLE_STEM_LENGTH = 30;
    private static final int MAX_COLUMN_NAME_LENGTH = 50;
    private static final int DISTINCT_TRACK_LIMIT = 51;
    private static final int INSERT_BATCH_SIZE = 500;

    private static final Pattern SAFE_IDENTIFIER = Pattern.compile("^[A-Za-z0-9_]{1,63}$");
    private static final Pattern BIGINT_PATTERN = Pattern.compile("^[+-]?(0|[1-9]\\d{0,17})$");
    private static final Pattern NUMERIC_PATTERN = Pattern.compile("^[+-]?((0|[1-9]\\d{0,13})(\\.\\d+)?|\\.\\d+)$");
    private static final Pattern ISO_DATE_SHAPE = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");

    /** PostgreSQL reserved words plus every word the SQL guardrail scans for. */
    private static final Set<String> RESERVED_COLUMN_NAMES = new HashSet<>(Arrays.asList(
            "all", "analyse", "analyze", "and", "any", "array", "as", "asc", "asymmetric", "authorization",
            "between", "binary", "both", "case", "cast", "check", "collate", "collation", "column",
            "concurrently", "constraint", "create", "cross", "current_catalog", "current_database",
            "current_date", "current_role", "current_schema", "current_time", "current_timestamp",
            "current_user", "default", "deferrable", "desc", "distinct", "do", "else", "end", "except",
            "false", "fetch", "for", "foreign", "freeze", "from", "full", "grant", "group", "having",
            "ilike", "in", "initially", "inner", "intersect", "into", "is", "isnull", "join", "lateral",
            "leading", "left", "like", "limit", "localtime", "localtimestamp", "natural", "not", "notnull",
            "null", "offset", "on", "only", "or", "order", "outer", "overlaps", "placing", "primary",
            "references", "returning", "right", "select", "session_user", "similar", "some", "symmetric",
            "system_user", "table", "tablesample", "then", "to", "trailing", "true", "union", "unique",
            "user", "using", "variadic", "verbose", "when", "where", "window", "with",
            "insert", "update", "delete", "drop", "alter", "truncate", "revoke", "copy", "call", "exec",
            "execute", "merge"));

    private enum ColumnType {
        BIGINT("BIGINT", Types.BIGINT),
        NUMERIC("NUMERIC(18,4)", Types.NUMERIC),
        DATE("DATE", Types.DATE),
        BOOLEAN("BOOLEAN", Types.BOOLEAN),
        TEXT("TEXT", Types.VARCHAR);

        final String sql;
        final int jdbcType;

        ColumnType(String sql, int jdbcType) {
            this.sql = sql;
            this.jdbcType = jdbcType;
        }
    }

    public record UploadResult(String tableName, int rowCount, List<DatasetColumn> columns,
                               List<String> suggestedPrompts) {
    }

    public static class CsvUploadException extends RuntimeException {
        private final HttpStatus status;

        public CsvUploadException(String message) {
            this(HttpStatus.BAD_REQUEST, message);
        }

        public CsvUploadException(HttpStatus status, String message) {
            super(message);
            this.status = status;
        }

        public HttpStatus status() {
            return status;
        }
    }

    private record ParsedCsv(List<String> header, List<String[]> rows) {
    }

    private static final class ColumnProfile {
        boolean boolOk = true;
        boolean bigintOk = true;
        boolean numericOk = true;
        boolean dateOk = true;
        int nonEmpty = 0;
        final Set<String> distinct = new HashSet<>();

        void accept(String v) {
            nonEmpty++;
            if (distinct.size() < DISTINCT_TRACK_LIMIT) {
                distinct.add(v);
            }
            if (boolOk && !(v.equalsIgnoreCase("true") || v.equalsIgnoreCase("false"))) {
                boolOk = false;
            }
            if (bigintOk && !BIGINT_PATTERN.matcher(v).matches()) {
                bigintOk = false;
            }
            if (numericOk && !NUMERIC_PATTERN.matcher(v).matches()) {
                numericOk = false;
            }
            if (dateOk && !isIsoDate(v)) {
                dateOk = false;
            }
        }

        ColumnType resolve() {
            if (nonEmpty == 0) {
                return ColumnType.TEXT;
            }
            if (boolOk) {
                return ColumnType.BOOLEAN;
            }
            if (bigintOk) {
                return ColumnType.BIGINT;
            }
            if (numericOk) {
                return ColumnType.NUMERIC;
            }
            if (dateOk) {
                return ColumnType.DATE;
            }
            return ColumnType.TEXT;
        }
    }

    private final DatasetWriter writer;
    private final DynamicDatasetRegistry registry;
    private final String readerRole;

    public CsvUploadService(DatasetWriter writer,
                            DynamicDatasetRegistry registry,
                            @Value("${app.datasource.analytics.username}") String readerRole) {
        this.writer = writer;
        this.registry = registry;
        this.readerRole = readerRole;
    }

    // ------------------------------------------------------------------ public API

    public UploadResult upload(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new CsvUploadException("Please choose a non-empty CSV file.");
        }
        String originalName = file.getOriginalFilename() == null ? "" : file.getOriginalFilename();
        if (!originalName.toLowerCase(Locale.ROOT).endsWith(".csv")) {
            throw new CsvUploadException("Only .csv files are supported.");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new CsvUploadException("The uploaded file could not be read.");
        }
        String text = decode(bytes);
        if (!text.isEmpty() && text.charAt(0) == '\uFEFF') {
            text = text.substring(1);
        }

        ParsedCsv parsed = parse(text);

        List<String> columnNames = buildColumnNames(parsed.header());
        int columnCount = columnNames.size();
        ColumnProfile[] profiles = new ColumnProfile[columnCount];
        for (int i = 0; i < columnCount; i++) {
            profiles[i] = new ColumnProfile();
        }
        for (String[] row : parsed.rows()) {
            for (int i = 0; i < columnCount; i++) {
                if (row[i] != null) {
                    profiles[i].accept(row[i]);
                }
            }
        }
        ColumnType[] types = new ColumnType[columnCount];
        List<DatasetColumn> columns = new ArrayList<>();
        for (int i = 0; i < columnCount; i++) {
            types[i] = profiles[i].resolve();
            columns.add(new DatasetColumn(columnNames.get(i), types[i].sql));
        }

        String tableName = buildTableName(originalName);
        DatasetMeta meta = new DatasetMeta(tableName, parsed.rows().size(), columns, System.currentTimeMillis());

        try {
            writer.transactions().executeWithoutResult(tx -> {
                writer.jdbc().execute(buildCreateTableSql(tableName, columns));
                writer.jdbc().execute("GRANT SELECT ON " + quote(tableName) + " TO " + quote(readerRole));
                insertRows(tableName, columns, types, parsed.rows());
                registry.register(meta);
            });
        } catch (RuntimeException e) {
            safeUnregister(tableName);
            log.error("CSV upload failed for table {} (does the dataset_writer role exist? "
                    + "run db/dataset_writer.sql)", tableName, e);
            throw new CsvUploadException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "The dataset could not be stored. Please try again later.");
        }

        log.info("CSV uploaded as {} ({} rows, {} columns)", tableName, parsed.rows().size(), columnCount);
        return new UploadResult(tableName, parsed.rows().size(), columns,
                buildSuggestedPrompts(columns, profiles, types));
    }

    // ------------------------------------------------------------------ parsing

    private ParsedCsv parse(String text) {
        CSVFormat format = CSVFormat.DEFAULT.builder()
                .setDelimiter(detectDelimiter(text))
                .setIgnoreEmptyLines(true)
                .setTrim(true)
                .build();

        List<String> header = null;
        List<String[]> rows = new ArrayList<>();
        try (CSVParser parser = format.parse(new StringReader(text))) {
            for (CSVRecord record : parser) {
                if (header == null) {
                    header = readHeader(record);
                    continue;
                }
                String[] row = new String[header.size()];
                boolean hasValue = false;
                for (int i = 0; i < record.size(); i++) {
                    String value = clean(record.get(i));
                    if (i < row.length) {
                        row[i] = value;
                        hasValue |= value != null;
                    } else if (value != null) {
                        throw new CsvUploadException("Record " + record.getRecordNumber()
                                + " has more values than the header has columns (" + row.length + ").");
                    }
                }
                if (!hasValue) {
                    continue;
                }
                if (rows.size() >= MAX_ROWS) {
                    throw new CsvUploadException("The CSV has more than " + MAX_ROWS
                            + " data rows. Please upload a smaller file.");
                }
                rows.add(row);
            }
        } catch (IOException | UncheckedIOException | IllegalArgumentException e) {
            throw new CsvUploadException("The file is not a valid CSV: " + abbreviate(e.getMessage()));
        }

        if (header == null) {
            throw new CsvUploadException("The CSV file is empty.");
        }
        if (rows.isEmpty()) {
            throw new CsvUploadException("The CSV has a header but no data rows.");
        }
        return new ParsedCsv(header, rows);
    }

    private static List<String> readHeader(CSVRecord record) {
        List<String> header = new ArrayList<>();
        for (int i = 0; i < record.size(); i++) {
            String cell = record.get(i);
            header.add(cell == null ? "" : cell.replace("\uFEFF", ""));
        }
        while (!header.isEmpty() && header.get(header.size() - 1).isBlank()) {
            header.remove(header.size() - 1);
        }
        if (header.isEmpty()) {
            throw new CsvUploadException("The CSV header row is empty.");
        }
        if (header.size() > MAX_COLUMNS) {
            throw new CsvUploadException("The CSV has " + header.size() + " columns; the limit is "
                    + MAX_COLUMNS + ".");
        }
        return header;
    }

    private static String decode(byte[] bytes) {
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes))
                    .toString();
        } catch (CharacterCodingException e) {
            return new String(bytes, Charset.forName("windows-1252"));
        }
    }

    private static char detectDelimiter(String text) {
        String firstLine = text.lines().filter(l -> !l.isBlank()).findFirst().orElse("");
        char[] candidates = {',', ';', '\t', '|'};
        int[] counts = new int[candidates.length];
        boolean inQuotes = false;
        for (char c : firstLine.toCharArray()) {
            if (c == '"') {
                inQuotes = !inQuotes;
            } else if (!inQuotes) {
                for (int i = 0; i < candidates.length; i++) {
                    if (c == candidates[i]) {
                        counts[i]++;
                    }
                }
            }
        }
        int best = 0;
        for (int i = 1; i < candidates.length; i++) {
            if (counts[i] > counts[best]) {
                best = i;
            }
        }
        return counts[best] == 0 ? ',' : candidates[best];
    }

    private static String clean(String value) {
        if (value == null) {
            return null;
        }
        String v = value.replace("\0", "").trim();
        return v.isEmpty() ? null : v;
    }

    private static boolean isIsoDate(String v) {
        if (!ISO_DATE_SHAPE.matcher(v).matches()) {
            return false;
        }
        try {
            LocalDate.parse(v);
            return true;
        } catch (DateTimeParseException e) {
            return false;
        }
    }

    // ------------------------------------------------------------------ identifiers

    static String sanitizeToken(String raw) {
        String s = Normalizer.normalize(raw == null ? "" : raw, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        s = s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "_");
        return s.replaceAll("^_+|_+$", "");
    }

    private static String buildTableName(String originalFilename) {
        String base = originalFilename;
        int slash = Math.max(base.lastIndexOf('/'), base.lastIndexOf('\\'));
        if (slash >= 0) {
            base = base.substring(slash + 1);
        }
        if (base.toLowerCase(Locale.ROOT).endsWith(".csv")) {
            base = base.substring(0, base.length() - 4);
        }
        String stem = sanitizeToken(base);
        if (stem.length() > MAX_TABLE_STEM_LENGTH) {
            stem = stem.substring(0, MAX_TABLE_STEM_LENGTH).replaceAll("_+$", "");
        }
        if (stem.isEmpty()) {
            stem = "data";
        }
        String id = UUID.randomUUID().toString().replace("-", "").substring(0, 6);
        return "csv_" + stem + "_" + id;
    }

    private static List<String> buildColumnNames(List<String> header) {
        List<String> result = new ArrayList<>();
        Set<String> used = new HashSet<>();
        for (int i = 0; i < header.size(); i++) {
            String base = sanitizeToken(header.get(i));
            if (base.isEmpty()) {
                base = "col_" + (i + 1);
            }
            if (Character.isDigit(base.charAt(0)) || base.startsWith("pg_") || base.equals("information_schema")) {
                base = "c_" + base;
            }
            if (base.length() > MAX_COLUMN_NAME_LENGTH) {
                base = base.substring(0, MAX_COLUMN_NAME_LENGTH).replaceAll("_+$", "");
            }
            if (RESERVED_COLUMN_NAMES.contains(base)) {
                base = base + "_col";
            }
            String candidate = base;
            int n = 2;
            while (used.contains(candidate)) {
                candidate = base + "_" + n++;
            }
            used.add(candidate);
            result.add(candidate);
        }
        return result;
    }

    private static String quote(String identifier) {
        if (!SAFE_IDENTIFIER.matcher(identifier).matches()) {
            throw new IllegalStateException("Unsafe SQL identifier: " + identifier);
        }
        return "\"" + identifier + "\"";
    }

    // ------------------------------------------------------------------ SQL

    private static String buildCreateTableSql(String tableName, List<DatasetColumn> columns) {
        String body = columns.stream()
                .map(c -> quote(c.name()) + " " + c.type())
                .collect(Collectors.joining(", "));
        return "CREATE TABLE " + quote(tableName) + " (" + body + ")";
    }

    private void insertRows(String tableName, List<DatasetColumn> columns, ColumnType[] types, List<String[]> rows) {
        String columnList = columns.stream().map(c -> quote(c.name())).collect(Collectors.joining(", "));
        String placeholders = String.join(", ", Collections.nCopies(columns.size(), "?"));
        String sql = "INSERT INTO " + quote(tableName) + " (" + columnList + ") VALUES (" + placeholders + ")";
        writer.jdbc().batchUpdate(sql, rows, INSERT_BATCH_SIZE, (ps, row) -> bindRow(ps, row, types));
    }

    private static void bindRow(PreparedStatement ps, String[] row, ColumnType[] types) throws SQLException {
        for (int i = 0; i < types.length; i++) {
            int index = i + 1;
            String value = row[i];
            if (value == null) {
                ps.setNull(index, types[i].jdbcType);
                continue;
            }
            switch (types[i]) {
                case BIGINT -> ps.setLong(index, Long.parseLong(value));
                case NUMERIC -> ps.setBigDecimal(index, new BigDecimal(value));
                case DATE -> ps.setDate(index, java.sql.Date.valueOf(LocalDate.parse(value)));
                case BOOLEAN -> ps.setBoolean(index, Boolean.parseBoolean(value));
                case TEXT -> ps.setString(index, value);
            }
        }
    }

    private void safeUnregister(String tableName) {
        try {
            registry.unregister(tableName);
        } catch (RuntimeException e) {
            log.warn("Could not unregister {} after a failed upload: {}", tableName, e.getMessage());
        }
    }

    // ------------------------------------------------------------------ suggested prompts

    private static List<String> buildSuggestedPrompts(List<DatasetColumn> columns, ColumnProfile[] profiles,
                                                      ColumnType[] types) {
        String numeric = null;
        String category = null;
        String date = null;
        for (int i = 0; i < columns.size(); i++) {
            String name = columns.get(i).name();
            ColumnType type = types[i];
            if (numeric == null && (type == ColumnType.BIGINT || type == ColumnType.NUMERIC) && !isIdLike(name)) {
                numeric = name;
            } else if (category == null && (type == ColumnType.TEXT || type == ColumnType.BOOLEAN)
                    && profiles[i].nonEmpty > 0 && profiles[i].distinct.size() <= 25) {
                category = name;
            } else if (date == null && type == ColumnType.DATE) {
                date = name;
            }
        }

        List<String> prompts = new ArrayList<>();
        prompts.add("How many rows are in this dataset?");
        if (category != null) {
            prompts.add("How many records are there for each " + humanize(category) + "?");
        }
        if (category != null && numeric != null) {
            prompts.add("What is the total " + humanize(numeric) + " by " + humanize(category) + "?");
            prompts.add("Show the top 5 " + humanize(category) + " by average " + humanize(numeric));
        }
        if (date != null && numeric != null) {
            prompts.add("Show the monthly trend of total " + humanize(numeric) + " by " + humanize(date));
        } else if (date != null) {
            prompts.add("How many records are there per month of " + humanize(date) + "?");
        }
        if (numeric != null) {
            prompts.add("What are the average, minimum and maximum " + humanize(numeric) + "?");
        }
        if (prompts.size() < 3) {
            prompts.add("Show the first 10 rows of this dataset");
        }
        return prompts.stream().limit(5).toList();
    }

    private static boolean isIdLike(String name) {
        return name.equals("id") || name.endsWith("_id") || name.startsWith("id_");
    }

    private static String humanize(String columnName) {
        return columnName.replace('_', ' ');
    }

    private static String abbreviate(String message) {
        if (message == null) {
            return "unreadable content";
        }
        String oneLine = message.replaceAll("\\s+", " ").trim();
        return oneLine.length() > 200 ? oneLine.substring(0, 200) + "..." : oneLine;
    }
}
