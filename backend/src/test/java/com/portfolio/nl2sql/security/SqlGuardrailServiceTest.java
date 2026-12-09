package com.portfolio.nl2sql.security;

import com.portfolio.nl2sql.exception.UnsafeSqlException;
import com.portfolio.nl2sql.exception.UnsafeSqlException.Violation;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

@DisplayName("SqlGuardrailService - AST security guardrail")
class SqlGuardrailServiceTest {

    private final SqlGuardrailService guardrail = new SqlGuardrailService();

    // ------------------------------------------------------------ helpers

    private UnsafeSqlException blocked(String sql) {
        return assertThrows(UnsafeSqlException.class,
                () -> guardrail.validateAndRewrite(sql), () -> "Expected SQL to be blocked: " + sql);
    }

    private void assertBlocked(String sql, Violation expected) {
        assertThat(blocked(sql).getViolation()).as(sql).isEqualTo(expected);
    }

    private String accept(String sql) {
        return guardrail.validateAndRewrite(sql);
    }

    // ------------------------------------------------------------ happy path

    @Nested
    @DisplayName("Legitimate analytics queries are allowed")
    class Accepted {

        @Test
        void joinWithAggregationGetsLimit500() {
            String out = accept("SELECT p.category, SUM(oi.subtotal) AS revenue "
                    + "FROM order_items oi JOIN products p ON p.product_id = oi.product_id "
                    + "GROUP BY p.category ORDER BY revenue DESC");
            assertThat(out).containsIgnoringCase("ORDER BY").endsWithIgnoringCase("LIMIT 500");
            assertThat(out).doesNotContain(";");
        }

        @Test
        void monthlyRevenueWithDateTrunc() {
            String out = accept("SELECT DATE_TRUNC('month', o.order_date) AS month, SUM(o.total_amount) AS revenue "
                    + "FROM orders o WHERE o.status <> 'CANCELLED' GROUP BY 1 ORDER BY 1");
            assertThat(out).endsWithIgnoringCase("LIMIT 500");
        }

        @Test
        void trailingSemicolonsAreAcceptedAndRemoved() {
            assertThat(accept("SELECT * FROM orders;")).doesNotContain(";").endsWithIgnoringCase("LIMIT 500");
            assertThat(accept("SELECT * FROM orders;;  ")).doesNotContain(";");
        }

        @Test
        void keywordsInsideStringLiteralsAreNotMisdetected() {
            assertThat(accept("SELECT * FROM orders WHERE status = 'DROP TABLE orders; SELECT pg_sleep(5)'"))
                    .endsWithIgnoringCase("LIMIT 500");
            assertThat(accept("SELECT * FROM customers WHERE full_name = 'it''s a UNION of pg_catalog'"))
                    .endsWithIgnoringCase("LIMIT 500");
        }

        @Test
        void mixedCaseAndOddWhitespace() {
            assertThat(accept("sElEcT   *\n\tFROM   ORDERS")).endsWithIgnoringCase("LIMIT 500");
        }

        @Test
        void publicSchemaQualificationIsAllowed() {
            assertThat(accept("SELECT * FROM public.customers")).endsWithIgnoringCase("LIMIT 500");
        }

        @Test
        void cteAndSubqueriesOnAllowedTables() {
            assertThat(accept("WITH big AS (SELECT customer_id, SUM(total_amount) AS spend FROM orders GROUP BY customer_id) "
                    + "SELECT c.full_name, big.spend FROM big JOIN customers c ON c.customer_id = big.customer_id"))
                    .endsWithIgnoringCase("LIMIT 500");
            assertThat(accept("SELECT * FROM orders WHERE customer_id IN (SELECT customer_id FROM customers WHERE country = 'India')"))
                    .endsWithIgnoringCase("LIMIT 500");
        }

        @Test
        void existingSmallLimitIsKept() {
            assertThat(accept("SELECT * FROM customers LIMIT 10")).containsIgnoringCase("LIMIT 10")
                    .doesNotContain("500");
        }

        @Test
        void limitAtTheCapIsKept() {
            assertThat(accept("SELECT * FROM customers LIMIT 500")).endsWithIgnoringCase("LIMIT 500");
        }

        @Test
        void oversizedLimitIsCappedTo500() {
            String out = accept("SELECT * FROM order_items LIMIT 100000");
            assertThat(out).endsWithIgnoringCase("LIMIT 500").doesNotContain("100000");
        }

        @Test
        void offsetIsPreserved() {
            String out = accept("SELECT * FROM orders ORDER BY order_id LIMIT 10 OFFSET 20");
            assertThat(out).containsIgnoringCase("LIMIT 10").containsIgnoringCase("OFFSET 20");
        }
    }

    // ------------------------------------------------------------ non-SELECT

    @Nested
    @DisplayName("DROP / DELETE / UPDATE / INSERT / ALTER / TRUNCATE / EXEC are blocked")
    class NonSelect {

        @ParameterizedTest
        @ValueSource(strings = {
                "DROP TABLE orders",
                "dRoP tAbLe orders",
                "DELETE FROM orders",
                "DELETE FROM orders WHERE order_id > 0",
                "UPDATE orders SET status = 'CANCELLED'",
                "INSERT INTO customers (full_name, email, city, country, segment, signup_date) "
                        + "VALUES ('x', 'x@x.com', 'a', 'b', 'SMB', '2026-01-01')",
                "ALTER TABLE orders ADD COLUMN hacked INT",
                "TRUNCATE TABLE orders"
        })
        void destructiveStatementsAreRejectedAsNonSelect(String sql) {
            assertBlocked(sql, Violation.NON_SELECT_STATEMENT);
        }

        @ParameterizedTest
        @ValueSource(strings = {
                "DROP TABLE IF EXISTS customers CASCADE",
                "TRUNCATE orders CASCADE",
                "CREATE TABLE evil (id INT)",
                "EXEC xp_cmdshell 'dir'",
                "EXECUTE sp_who",
                "CALL do_evil()",
                "COPY orders TO '/tmp/orders.csv'",
                "GRANT ALL ON orders TO PUBLIC",
                "SET ROLE postgres",
                "DROP/**/TABLE orders",
                "WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d"
        })
        void otherDangerousStatementsAreRejected(String sql) {
            blocked(sql); // any UnsafeSqlException (parse failure also fails closed)
        }

        @ParameterizedTest
        @ValueSource(strings = {
                "SELECT * FROM orders; DROP TABLE orders",
                "SELECT * FROM orders; DELETE FROM orders;",
                "SELECT * FROM orders;SELECT * FROM customers"
        })
        void stackedStatementsAreRejected(String sql) {
            assertBlocked(sql, Violation.STACKED_STATEMENTS);
        }
    }

    // ------------------------------------------------------------ UNION

    @Nested
    @DisplayName("UNION-based attacks are blocked")
    class SetOperations {

        @ParameterizedTest
        @ValueSource(strings = {
                "SELECT email FROM customers UNION SELECT usename FROM pg_user",
                "SELECT email FROM customers UNION ALL SELECT passwd FROM pg_shadow",
                "SELECT customer_id FROM customers UNION SELECT order_id FROM orders",
                "SELECT customer_id FROM customers INTERSECT SELECT customer_id FROM orders",
                "SELECT customer_id FROM customers EXCEPT SELECT customer_id FROM orders",
                "SELECT * FROM (SELECT email FROM customers UNION SELECT table_name FROM information_schema.tables) t"
        })
        void unionIntersectExceptAreRejected(String sql) {
            assertBlocked(sql, Violation.SET_OPERATION);
        }

        @Test
        void whenSetOperationsAreEnabledUnionOnAllowedTablesIsWrappedAndCapped() {
            SqlGuardrailService relaxed = new SqlGuardrailService(SqlGuardrailService.DEFAULT_ALLOWED_TABLES, true);
            String out = relaxed.validateAndRewrite(
                    "SELECT customer_id FROM customers UNION SELECT customer_id FROM orders");
            assertThat(out).endsWithIgnoringCase("LIMIT 500");
        }

        @Test
        void evenWhenEnabledUnionCannotReachSystemCatalogsOrOtherTables() {
            SqlGuardrailService relaxed = new SqlGuardrailService(SqlGuardrailService.DEFAULT_ALLOWED_TABLES, true);
            UnsafeSqlException catalog = assertThrows(UnsafeSqlException.class, () -> relaxed.validateAndRewrite(
                    "SELECT email FROM customers UNION SELECT usename FROM pg_user"));
            assertThat(catalog.getViolation()).isEqualTo(Violation.SYSTEM_CATALOG_ACCESS);

            UnsafeSqlException table = assertThrows(UnsafeSqlException.class, () -> relaxed.validateAndRewrite(
                    "SELECT email FROM customers UNION SELECT secret FROM credentials"));
            assertThat(table.getViolation()).isEqualTo(Violation.UNAUTHORIZED_TABLE);
        }
    }

    // ------------------------------------------------------------ table allow-list

    @Nested
    @DisplayName("Tables outside the allow-list are blocked")
    class TableWhitelist {

        @ParameterizedTest
        @ValueSource(strings = {
                "SELECT * FROM users",
                "SELECT * FROM query_audit_logs",
                "SELECT * FROM public.query_audit_logs",
                "SELECT * FROM \"query_audit_logs\"",
                "SELECT * FROM QUERY_AUDIT_LOGS",
                "SELECT * FROM orders o JOIN secrets s ON s.id = o.order_id",
                "SELECT * FROM orders, employees",
                "SELECT * FROM orders WHERE customer_id IN (SELECT id FROM payroll)",
                "SELECT (SELECT password FROM credentials LIMIT 1) FROM orders",
                "SELECT * FROM other_schema.orders",
                "SELECT * FROM nl2sql.public.orders"
        })
        void unauthorizedTablesAreRejected(String sql) {
            assertBlocked(sql, Violation.UNAUTHORIZED_TABLE);
        }

        @Test
        void queryWithoutAnyTableIsRejected() {
            assertBlocked("SELECT 1", Violation.NO_TABLE_REFERENCED);
        }

        @Test
        void customAllowListIsHonoured() {
            SqlGuardrailService custom = new SqlGuardrailService(Set.of("products"), false);
            assertThat(custom.validateAndRewrite("SELECT * FROM products")).endsWithIgnoringCase("LIMIT 500");
            UnsafeSqlException ex = assertThrows(UnsafeSqlException.class,
                    () -> custom.validateAndRewrite("SELECT * FROM orders"));
            assertThat(ex.getViolation()).isEqualTo(Violation.UNAUTHORIZED_TABLE);
        }
    }

    // ------------------------------------------------------------ system catalogs and functions

    @Nested
    @DisplayName("System catalogs and dangerous functions are blocked")
    class SystemAccess {

        @ParameterizedTest
        @ValueSource(strings = {
                "SELECT * FROM pg_catalog.pg_tables",
                "SELECT * FROM information_schema.tables",
                "SELECT * FROM information_schema.columns WHERE table_name = 'orders'",
                "SELECT usename, passwd FROM pg_shadow",
                "SELECT * FROM pg_user",
                "SELECT pg_sleep(30) FROM orders",
                "SELECT pg_read_file('/etc/passwd') FROM orders",
                "SELECT pg_catalog.current_database() FROM orders",
                "SELECT current_user FROM orders"
        })
        void catalogAccessIsRejected(String sql) {
            assertBlocked(sql, Violation.SYSTEM_CATALOG_ACCESS);
        }

        @ParameterizedTest
        @ValueSource(strings = {
                "SELECT version() FROM orders",
                "SELECT current_setting('server_version') FROM orders",
                "SELECT set_config('x', 'y', false) FROM orders",
                "SELECT lo_import('/etc/passwd') FROM orders",
                "SELECT query_to_xml('select 1', true, true, '') FROM orders",
                "SELECT nextval('some_seq') FROM orders"
        })
        void dangerousFunctionsAreRejected(String sql) {
            assertBlocked(sql, Violation.FORBIDDEN_FUNCTION);
        }

        @Test
        void dblinkTableFunctionIsRejected() {
            blocked("SELECT * FROM dblink('host=evil', 'select 1') AS t(x int)");
        }

        @ParameterizedTest
        @ValueSource(strings = {
                "SELECT * INTO backup_orders FROM orders",
                "SELECT * FROM orders FOR UPDATE",
                "SELECT * FROM orders FETCH FIRST 1000 ROWS ONLY"
        })
        void sideEffectingSelectVariantsAreRejected(String sql) {
            blocked(sql);
        }
    }

    // ------------------------------------------------------------ hygiene

    @Nested
    @DisplayName("Input hygiene")
    class Hygiene {

        @ParameterizedTest
        @NullAndEmptySource
        @ValueSource(strings = {"   ", "\n\t"})
        void emptyInputIsRejected(String sql) {
            assertBlocked(sql, Violation.EMPTY_QUERY);
        }

        @Test
        void oversizedInputIsRejected() {
            assertBlocked("SELECT " + "a".repeat(SqlGuardrailService.MAX_SQL_LENGTH + 1) + " FROM orders",
                    Violation.QUERY_TOO_LONG);
        }

        @Test
        void unparsableSqlFailsClosed() {
            assertBlocked("SELEC * FRM orders", Violation.PARSE_ERROR);
        }

        @Test
        void escapeStringsAndDollarQuotingAreRejected() {
            assertBlocked("SELECT * FROM orders WHERE status = E'\\'' OR 1=1 --", Violation.SUSPICIOUS_SYNTAX);
            assertBlocked("SELECT $$x$$ FROM orders", Violation.SUSPICIOUS_SYNTAX);
        }

        @Test
        void commentsNeverReachTheExecutedSql() {
            String out = accept("SELECT * FROM orders /* harmless */ -- trailing");
            assertThat(out).doesNotContain("harmless").doesNotContain("trailing");
        }
    }
}