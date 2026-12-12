package com.portfolio.nl2sql.dataset;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
- Small private connection pool for the dataset_writer role.
 *
- It is deliberately NOT exposed as a DataSource / JdbcTemplate bean, so nothing else in the
- application can pick it up by accident and AI-generated SQL can never run through it.
- The pool starts lazily, so the application still boots if the role has not been created yet.
 */
@Component
public class DatasetWriter {

    private final HikariDataSource dataSource;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;

    public DatasetWriter(@Value("${app.datasource.dataset-writer.url}") String url,
                         @Value("${app.datasource.dataset-writer.username}") String username,
                         @Value("${app.datasource.dataset-writer.password}") String password) {
        HikariConfig config = new HikariConfig();
        config.setPoolName("dataset-writer");
        config.setJdbcUrl(url);
        config.setUsername(username);
        config.setPassword(password);
        config.setMaximumPoolSize(2);
        config.setMinimumIdle(0);
        config.setConnectionTimeout(10_000);
        config.setInitializationFailTimeout(-1);
        this.dataSource = new HikariDataSource(config);
        this.jdbc = new JdbcTemplate(dataSource);
        this.transactions = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    }

    public JdbcTemplate jdbc() {
        return jdbc;
    }

    public TransactionTemplate transactions() {
        return transactions;
    }

    @PreDestroy
    void close() {
        dataSource.close();
    }
}
