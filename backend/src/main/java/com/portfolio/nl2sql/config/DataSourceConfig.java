package com.portfolio.nl2sql.config;

import com.portfolio.nl2sql.security.SqlGuardrailService;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;

/**
 * Two completely separate connection pools:
 *  - analyticsDataSource: analytics_reader (SELECT-only, read-only session) for AI-generated SQL
 *  - auditDataSource:     audit_writer (INSERT/SELECT on query_audit_logs only), used from Phase 4
 */
@Configuration
public class DataSourceConfig {

    @Bean
    public DataSource analyticsDataSource(
            @Value("${app.datasource.analytics.url}") String url,
            @Value("${app.datasource.analytics.username}") String username,
            @Value("${app.datasource.analytics.password}") String password) {
        return pool("analytics-pool", url, username, password, 5, true);
    }

    @Bean
    public DataSource auditDataSource(
            @Value("${app.datasource.audit.url}") String url,
            @Value("${app.datasource.audit.username}") String username,
            @Value("${app.datasource.audit.password}") String password) {
        return pool("audit-pool", url, username, password, 3, false);
    }

    @Bean
    public JdbcTemplate analyticsJdbcTemplate(@Qualifier("analyticsDataSource") DataSource dataSource,
                                              AnalyticsProperties props) {
        JdbcTemplate template = new JdbcTemplate(dataSource);
        template.setQueryTimeout((int) props.queryTimeout().toSeconds());   // JDBC-level statement timeout
        template.setMaxRows(SqlGuardrailService.MAX_ROWS);                  // belt and braces next to LIMIT 500
        return template;
    }

    @Bean
    public JdbcTemplate auditJdbcTemplate(@Qualifier("auditDataSource") DataSource dataSource) {
        return new JdbcTemplate(dataSource);
    }

    private static HikariDataSource pool(String name, String url, String user, String password,
                                         int maxSize, boolean readOnly) {
        HikariConfig cfg = new HikariConfig();
        cfg.setPoolName(name);
        cfg.setJdbcUrl(url);
        cfg.setUsername(user);
        cfg.setPassword(password);
        cfg.setMaximumPoolSize(maxSize);
        cfg.setReadOnly(readOnly);
        cfg.setInitializationFailTimeout(-1); // do not fail startup if the DB is briefly unavailable
        return new HikariDataSource(cfg);
    }
}