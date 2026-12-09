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