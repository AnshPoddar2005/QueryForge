package com.portfolio.nl2sql.exception;

/**
 * Thrown by the SQL guardrail when AI-generated SQL must not be executed.
 * The message is safe to show to end users (it never echoes the full SQL).
 */
public class UnsafeSqlException extends RuntimeException {

    public enum Violation {
        EMPTY_QUERY,
        QUERY_TOO_LONG,
        SUSPICIOUS_SYNTAX,
        STACKED_STATEMENTS,
        PARSE_ERROR,
        NON_SELECT_STATEMENT,
        SELECT_INTO,
        SET_OPERATION,
        SYSTEM_CATALOG_ACCESS,
        FORBIDDEN_FUNCTION,
        LOCKING_CLAUSE,
        DATA_MODIFICATION,
        UNAUTHORIZED_TABLE,
        NO_TABLE_REFERENCED,
        UNSUPPORTED_CLAUSE
    }

    private final Violation violation;

    public UnsafeSqlException(Violation violation, String message) {
        super(message);
        this.violation = violation;
    }

    public UnsafeSqlException(Violation violation, String message, Throwable cause) {
        super(message, cause);
        this.violation = violation;
    }

    public Violation getViolation() {
        return violation;
    }
}