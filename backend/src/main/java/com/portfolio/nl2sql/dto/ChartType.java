package com.portfolio.nl2sql.dto;

import java.util.Locale;

public enum ChartType {
    BAR, LINE, PIE, KPI_CARD, TABLE;

    /** Lenient parser for LLM output; anything unknown falls back to TABLE. */
    public static ChartType from(String raw) {
        if (raw == null) {
            return TABLE;
        }
        String n = raw.trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
        return switch (n) {
            case "BAR", "BAR_CHART" -> BAR;
            case "LINE", "LINE_CHART" -> LINE;
            case "PIE", "PIE_CHART", "DONUT" -> PIE;
            case "KPI", "KPI_CARD", "METRIC", "NUMBER" -> KPI_CARD;
            default -> TABLE;
        };
    }
}