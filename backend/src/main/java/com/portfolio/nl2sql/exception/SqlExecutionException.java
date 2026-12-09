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