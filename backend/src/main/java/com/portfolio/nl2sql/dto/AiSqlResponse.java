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