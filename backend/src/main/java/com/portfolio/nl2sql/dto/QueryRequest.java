package com.portfolio.nl2sql.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record QueryRequest(
        @NotBlank(message = "question must not be blank")
        @Size(max = 500, message = "question must be at most 500 characters")
        String question) {
}