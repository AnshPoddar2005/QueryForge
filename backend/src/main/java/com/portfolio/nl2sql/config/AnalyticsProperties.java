package com.portfolio.nl2sql.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/** Bound from app.analytics.* in application.yml. */
@ConfigurationProperties(prefix = "app.analytics")
public record AnalyticsProperties(
        /* How many times a failed query is sent back to the LLM for repair. */
        @DefaultValue("2") int maxRepairAttempts,
        /* TTL of the question -> verified SQL cache in Redis. */
        @DefaultValue("24h") Duration cacheTtl,
        /* Statement timeout applied to AI-generated queries. */
        @DefaultValue("5s") Duration queryTimeout) {
}