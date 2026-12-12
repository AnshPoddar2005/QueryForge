package com.portfolio.nl2sql.security;

import com.portfolio.nl2sql.dataset.DynamicDatasetRegistry;
import com.portfolio.nl2sql.exception.UnsafeSqlException;
import com.portfolio.nl2sql.exception.UnsafeSqlException.Violation;
import net.sf.jsqlparser.JSQLParserException;
import net.sf.jsqlparser.expression.Expression;
import net.sf.jsqlparser.expression.LongValue;
import net.sf.jsqlparser.parser.CCJSqlParserUtil;
import net.sf.jsqlparser.statement.Statement;
import net.sf.jsqlparser.statement.select.Limit;
import net.sf.jsqlparser.statement.select.PlainSelect;
import net.sf.jsqlparser.statement.select.Select;
import net.sf.jsqlparser.util.TablesNamesFinder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.math.BigInteger;
import java.util.Locale;
import java.util.Set;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
- Security guardrail for AI-generated SQL.
 *
- Pipeline: size/hygiene checks -> stacked-statement check -> JSqlParser AST parse ->
- "must be a SELECT" -> token scan of the canonical (AST re-serialised) SQL ->
- table allow-list via the AST -> LIMIT enforcement.
 *
- The string that gets executed is ALWAYS the re-serialised AST, never the raw LLM output,
- so comments and anything the parser dropped can never reach the database.
 *
- The table allow-list is the 4 fixed business tables PLUS any csv_* table that is currently
- registered in DynamicDatasetRegistry (uploaded CSV datasets, 24 h lifetime).
 *
- This is one layer of defence in depth: the analytics_reader role is also read-only,
- has SELECT on the business tables and uploaded csv_* tables only, and a 5 s statement timeout.
 */
@Service
public class SqlGuardrailService {

    private static final Logger log = LoggerFactory.getLogger(SqlGuardrailService.class);

    public static final int MAX_ROWS = 500;
    public static final int MAX_SQL_LENGTH = 4_000;
    public static final Set<String> DEFAULT_ALLOWED_TABLES =
            Set.of("customers", "products", "orders", "order_items");

    // All patterns run against masked, lower-cased SQL (string literals blanked, comments removed).
    private static final Pattern INTO_CLAUSE = Pattern.compile("\\binto\\b");
    private static final Pattern SET_OPERATION = Pattern.compile("\\b(union|intersect|except)\\b");
    private static final Pattern SYSTEM_ACCESS = Pattern.compile(
            "\\b(pg_\\w*|information_schema|current_database|current_schema|current_user|session_user)\\b");
    private static final Pattern DANGEROUS_FUNCTION = Pattern.compile(
            "\\b(dblink\\w*|lo_\\w+|query_to_xml\\w*|table_to_xml\\w*|database_to_xml\\w*|schema_to_xml\\w*"
                    + "|cursor_to_xml\\w*|current_setting|set_config|version|inet_server_addr|inet_client_addr"
                    + "|txid_current\\w*|nextval|setval|currval|lastval)\\s*\\(");
    private static final Pattern LOCKING_CLAUSE =
            Pattern.compile("\\bfor\\s+(no\\s+key\\s+update|key\\s+share|update|share)\\b");
    private static final Pattern DATA_MODIFICATION = Pattern.compile(
            "\\b(insert|update|delete|drop|alter|truncate|create|grant|revoke|copy|call|exec|execute|merge)\\b");
    private static final Pattern FETCH_CLAUSE = Pattern.compile("\\bfetch\\s+(first|next)\\b");
    private static final Pattern LIMIT_TAIL =
            Pattern.compile("\\blimit\\s+(\\d+)(?:\\s+offset\\s+\\d+(?:\\s+rows?)?)?\\s*$");

    private final Set<String> allowedTables;
    private final boolean allowSetOperations;
    private final Predicate<String> dynamicTableCheck;

    /** Production: 4 business tables + registered csv_* tables, UNION/INTERSECT/EXCEPT blocked. */
    @Autowired
    public SqlGuardrailService(DynamicDatasetRegistry datasetRegistry) {
        this(DEFAULT_ALLOWED_TABLES, false, datasetRegistry::isActive);
    }

    /** Fixed allow-list only (no uploaded datasets). */
    public SqlGuardrailService() {
        this(DEFAULT_ALLOWED_TABLES, false);
    }

    public SqlGuardrailService(Set<String> allowedTables, boolean allowSetOperations) {
        this(allowedTables, allowSetOperations, table -> false);
    }

    public SqlGuardrailService(Set<String> allowedTables, boolean allowSetOperations,
                               Predicate<String> dynamicTableCheck) {
        this.allowedTables = allowedTables.stream()
                .map(t -> t.toLowerCase(Locale.ROOT))
                .collect(Collectors.toUnmodifiableSet());
        this.allowSetOperations = allowSetOperations;
        this.dynamicTableCheck = dynamicTableCheck;
    }

    /**
- Validates the SQL and returns the safe, row-capped SQL that should be executed.
     *
- @throws UnsafeSqlException if the SQL must not be executed
     */
    public String validateAndRewrite(String sql) {
        try {
            return doValidate(sql);
        } catch (UnsafeSqlException e) {
            log.warn("Guardrail blocked SQL [{}]: {}", e.getViolation(), abbreviate(sql));
            throw e;
        }
    }

    // ------------------------------------------------------------------ pipeline

    private String doValidate(String sql) {
        if (sql == null || sql.isBlank()) {
            throw blocked(Violation.EMPTY_QUERY, "The generated SQL was empty.");
        }
        if (sql.length() > MAX_SQL_LENGTH) {
            throw blocked(Violation.QUERY_TOO_LONG, "The generated SQL exceeds " + MAX_SQL_LENGTH + " characters.");
        }

        // 1. Stacked statements ("SELECT ...; DROP TABLE ...")
        String withoutTrailingSemicolons = stripTrailingSemicolons(sql);
        if (stripTrailingSemicolons(mask(sql)).contains(";")) {
            throw blocked(Violation.STACKED_STATEMENTS, "Multiple SQL statements are not allowed.");
        }

        // 2. Parse into an AST
        Statement statement = parse(withoutTrailingSemicolons);

        // 3. Only SELECT
        if (!(statement instanceof Select select)) {
            throw blocked(Violation.NON_SELECT_STATEMENT,
                    "Only SELECT statements are permitted (detected: "
                            + statement.getClass().getSimpleName().toUpperCase(Locale.ROOT) + ").");
        }

        // 4. Token scan of the canonical SQL (what we would actually execute)
        String canonical = select.toString();
        String scan = mask(canonical).toLowerCase(Locale.ROOT);

        if (INTO_CLAUSE.matcher(scan).find()) {
            throw blocked(Violation.SELECT_INTO, "SELECT ... INTO is not allowed.");
        }
        if (!allowSetOperations && SET_OPERATION.matcher(scan).find()) {
            throw blocked(Violation.SET_OPERATION, "UNION / INTERSECT / EXCEPT are not allowed.");
        }
        if (SYSTEM_ACCESS.matcher(scan).find()) {
            throw blocked(Violation.SYSTEM_CATALOG_ACCESS,
                    "Access to system catalogs (pg_catalog, information_schema, pg_*) is blocked.");
        }
        if (DANGEROUS_FUNCTION.matcher(scan).find()) {
            throw blocked(Violation.FORBIDDEN_FUNCTION, "The query uses a function that is not allowed.");
        }
        if (LOCKING_CLAUSE.matcher(scan).find()) {
            throw blocked(Violation.LOCKING_CLAUSE, "Row-locking clauses (FOR UPDATE / FOR SHARE) are not allowed.");
        }
        if (DATA_MODIFICATION.matcher(scan).find()) {
            throw blocked(Violation.DATA_MODIFICATION, "Data-modifying or DDL keywords are not allowed.");
        }
        if (FETCH_CLAUSE.matcher(scan).find()) {
            throw blocked(Violation.UNSUPPORTED_CLAUSE, "FETCH FIRST is not supported; use LIMIT.");
        }

        // 5. Table allow-list (AST-based, covers joins, subqueries, CTEs)
        validateTables(select);

        // 6. Enforce LIMIT 500 and verify the final text
        String safeSql = applyRowLimit(select);
        verifyLimit(safeSql);
        return safeSql;
    }

    // ------------------------------------------------------------------ steps

    private Statement parse(String sql) {
        try {
            return CCJSqlParserUtil.parse(sql);
        } catch (JSQLParserException | RuntimeException e) {
            throw new UnsafeSqlException(Violation.PARSE_ERROR, "The generated SQL could not be parsed.", e);
        } catch (Error e) {
            if (e instanceof VirtualMachineError) {
                throw e;
            }
            throw new UnsafeSqlException(Violation.PARSE_ERROR, "The generated SQL could not be parsed.", e);
        }
    }

    @SuppressWarnings({"rawtypes", "unchecked"})
    private void validateTables(Statement statement) {
        TablesNamesFinder finder = new TablesNamesFinder();
        Set<String> tables = (Set<String>) finder.getTables(statement);

        if (tables.isEmpty()) {
            throw blocked(Violation.NO_TABLE_REFERENCED, "The query must read from at least one allowed table.");
        }
        for (String raw : tables) {
            String name = raw.toLowerCase(Locale.ROOT).replace("\"", "").trim();
            String[] parts = name.split("\\.");
            String table = parts[parts.length - 1];
            boolean schemaOk = parts.length == 1 || (parts.length == 2 && parts[0].equals("public"));
            boolean tableOk = allowedTables.contains(table) || dynamicTableCheck.test(table);
            if (!schemaOk || !tableOk) {
                throw blocked(Violation.UNAUTHORIZED_TABLE,
                        "Table '" + sanitizeForMessage(name) + "' is not on the allow-list.");
            }
        }
    }

    private String applyRowLimit(Select select) {
        PlainSelect plain = toPlainSelect(select);
        Limit limit = plain.getLimit();
        if (limit == null) {
            limit = new Limit();
            limit.setRowCount(new LongValue(MAX_ROWS));
            plain.setLimit(limit);
        } else if (!isWithinCap(limit.getRowCount())) {
            limit.setRowCount(new LongValue(MAX_ROWS));
        }
        return plain.toString();
    }

    /** UNION / parenthesised selects are wrapped so the cap applies to the whole result. */
    private PlainSelect toPlainSelect(Select select) {
        if (select instanceof PlainSelect plain) {
            return plain;
        }
        try {
            return (PlainSelect) CCJSqlParserUtil.parse("SELECT * FROM (" + select + ") AS guarded_result");
        } catch (JSQLParserException | RuntimeException e) {
            throw new UnsafeSqlException(Violation.UNSUPPORTED_CLAUSE,
                    "The query shape is not supported by the row limiter.", e);
        }
    }

    private static boolean isWithinCap(Expression rowCount) {
        return rowCount instanceof LongValue lv && lv.getValue() >= 0 && lv.getValue() <= MAX_ROWS;
    }

    /** Last line of defence: the SQL we return must visibly end in LIMIT <= 500. */
    private void verifyLimit(String safeSql) {
        Matcher m = LIMIT_TAIL.matcher(mask(safeSql).toLowerCase(Locale.ROOT));
        if (!m.find() || new BigInteger(m.group(1)).compareTo(BigInteger.valueOf(MAX_ROWS)) > 0) {
            throw blocked(Violation.UNSUPPORTED_CLAUSE, "Could not enforce the " + MAX_ROWS + "-row limit.");
        }
    }

    // ------------------------------------------------------------------ lexical helpers

    /**
- Blanks string literals ('...' -> ''), unquotes "identifiers" (keeping their text so
- they are still scanned) and removes comments. Rejects escape strings (E'...') and
- dollar quoting ($$...$$), whose quoting rules differ from standard SQL and could
- be used to smuggle tokens past a scanner.
     */
    static String mask(String sql) {
        StringBuilder out = new StringBuilder(sql.length());
        int i = 0;
        final int n = sql.length();
        while (i < n) {
            char c = sql.charAt(i);
            if (c == '\'') {
                if (i > 0 && (sql.charAt(i - 1) == 'e' || sql.charAt(i - 1) == 'E')
                        && (i < 2 || !isIdentifierChar(sql.charAt(i - 2)))) {
                    throw blocked(Violation.SUSPICIOUS_SYNTAX, "Escape-string literals (E'...') are not allowed.");
                }
                i = skipQuoted(sql, i, '\'');
                out.append("''");
            } else if (c == '"') {
                int end = skipQuoted(sql, i, '"');
                int contentEnd = (end - 1 > i && sql.charAt(end - 1) == '"') ? end - 1 : end;
                out.append(sql, i + 1, contentEnd);
                i = end;
            } else if (c == '-' && i + 1 < n && sql.charAt(i + 1) == '-') {
                while (i < n && sql.charAt(i) != '\n') {
                    i++;
                }
                out.append(' ');
            } else if (c == '/' && i + 1 < n && sql.charAt(i + 1) == '*') {
                int end = sql.indexOf("*/", i + 2);
                i = end < 0 ? n : end + 2;
                out.append(' ');
            } else if (c == '$') {
                throw blocked(Violation.SUSPICIOUS_SYNTAX, "Dollar-quoting and positional parameters are not allowed.");
            } else {
                out.append(c);
                i++;
            }
        }
        return out.toString();
    }

    /** Returns the index just after the closing quote (handles doubled quotes). */
    private static int skipQuoted(String s, int start, char quote) {
        int i = start + 1;
        while (i < s.length()) {
            if (s.charAt(i) == quote) {
                if (i + 1 < s.length() && s.charAt(i + 1) == quote) {
                    i += 2;
                    continue;
                }
                return i + 1;
            }
            i++;
        }
        return s.length();
    }

    private static boolean isIdentifierChar(char c) {
        return Character.isLetterOrDigit(c) || c == '_';
    }

    private static String stripTrailingSemicolons(String s) {
        return s.replaceAll("[\\s;]+$", "");
    }

    private static String sanitizeForMessage(String s) {
        String clean = s.replaceAll("[^a-z0-9_.]", "?");
        return clean.length() > 60 ? clean.substring(0, 60) + "..." : clean;
    }

    private static String abbreviate(String sql) {
        if (sql == null) {
            return "<null>";
        }
        String oneLine = sql.replaceAll("\\s+", " ").trim();
        return oneLine.length() > 200 ? oneLine.substring(0, 200) + "..." : oneLine;
    }

    private static UnsafeSqlException blocked(Violation violation, String message) {
        return new UnsafeSqlException(violation, message);
    }
}
