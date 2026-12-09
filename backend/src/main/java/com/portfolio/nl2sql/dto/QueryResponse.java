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