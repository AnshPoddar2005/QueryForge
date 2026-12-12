package com.portfolio.nl2sql.dataset;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
- Registry of uploaded (dynamic) csv_* tables.
 *
- Redis layout:
-  - Set  "queryforge:dynamic_tables"            -> names of all registered csv_* tables (24 h TTL, renewed on upload)
-  - Key  "queryforge:dynamic_table:<tableName>" -> JSON metadata of one dataset (its own 24 h TTL)
 *
- A table counts as active only while its metadata key exists, so every table expires exactly
- 24 hours after it was uploaded. The scheduled cleanup then drops expired tables from PostgreSQL.
 */
@Component
public class DynamicDatasetRegistry {

    private static final Logger log = LoggerFactory.getLogger(DynamicDatasetRegistry.class);

    public static final String TABLES_SET_KEY = "queryforge:dynamic_tables";
    public static final Duration TTL = Duration.ofHours(24);
    private static final String META_KEY_PREFIX = "queryforge:dynamic_table:";
    private static final Pattern TABLE_NAME = Pattern.compile("^csv_[a-z0-9_]{1,80}$");

    public record DatasetColumn(String name, String type) {
    }

    public record DatasetMeta(String tableName, long rowCount, List<DatasetColumn> columns, long createdAtEpochMs) {

        /** CREATE TABLE text shown to the LLM so it knows exactly which columns exist. */
        public String toDdl() {
            StringBuilder sb = new StringBuilder("CREATE TABLE ").append(tableName).append(" (\n");
            for (int i = 0; i < columns.size(); i++) {
                DatasetColumn c = columns.get(i);
                sb.append("  ").append(c.name()).append(' ').append(c.type());
                if (i < columns.size() - 1) {
                    sb.append(',');
                }
                sb.append('\n');
            }
            return sb.append(");").toString();
        }
    }

    private final StringRedisTemplate redis;
    private final DatasetWriter writer;
    private final ObjectMapper mapper = new ObjectMapper();

    public DynamicDatasetRegistry(StringRedisTemplate redis, DatasetWriter writer) {
        this.redis = redis;
        this.writer = writer;
    }

    public static boolean isValidTableName(String name) {
        return name != null && TABLE_NAME.matcher(name).matches();
    }

    // ------------------------------------------------------------------ registry

    public void register(DatasetMeta meta) {
        requireValidName(meta.tableName());
        try {
            redis.opsForValue().set(metaKey(meta.tableName()), mapper.writeValueAsString(meta), TTL);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not serialise dataset metadata", e);
        }
        redis.opsForSet().add(TABLES_SET_KEY, meta.tableName());
        redis.expire(TABLES_SET_KEY, TTL);
    }

    public void unregister(String tableName) {
        if (!isValidTableName(tableName)) {
            return;
        }
        redis.delete(metaKey(tableName));
        redis.opsForSet().remove(TABLES_SET_KEY, tableName);
    }

    public Optional<DatasetMeta> find(String tableName) {
        if (!isValidTableName(tableName)) {
            return Optional.empty();
        }
        String json = redis.opsForValue().get(metaKey(tableName));
        if (json == null) {
            return Optional.empty();
        }
        try {
            return Optional.of(mapper.readValue(json, DatasetMeta.class));
        } catch (JsonProcessingException e) {
            log.warn("Unreadable dataset metadata for {}: {}", tableName, e.getMessage());
            return Optional.empty();
        }
    }

    /**
- Used by the SQL guardrail. Fails closed: if Redis is unreachable, no dynamic table is allowed.
     */
    public boolean isActive(String tableName) {
        if (!isValidTableName(tableName)) {
            return false;
        }
        try {
            return Boolean.TRUE.equals(redis.opsForSet().isMember(TABLES_SET_KEY, tableName))
                    && Boolean.TRUE.equals(redis.hasKey(metaKey(tableName)));
        } catch (RuntimeException e) {
            log.warn("Dataset registry lookup failed for {}: {}", tableName, e.getMessage());
            return false;
        }
    }

    /** All live datasets, oldest first. Members whose metadata expired are removed from the set. */
    public List<DatasetMeta> list() {
        Set<String> names = redis.opsForSet().members(TABLES_SET_KEY);
        if (names == null || names.isEmpty()) {
            return List.of();
        }
        List<DatasetMeta> result = new ArrayList<>();
        for (String name : names) {
            Optional<DatasetMeta> meta = find(name);
            if (meta.isPresent()) {
                result.add(meta.get());
            } else {
                redis.opsForSet().remove(TABLES_SET_KEY, name);
            }
        }
        result.sort(Comparator.comparingLong(DatasetMeta::createdAtEpochMs));
        return result;
    }

    public Set<String> activeTableNames() {
        return list().stream().map(DatasetMeta::tableName).collect(Collectors.toSet());
    }

    // ------------------------------------------------------------------ cleanup

    /**
- Drops every csv_* table in PostgreSQL that is no longer registered (24 h TTL elapsed).
- If Redis cannot be read the run is skipped, so a Redis outage never deletes live data.
     */
    @Scheduled(initialDelayString = "${app.datasets.cleanup-initial-delay:PT2M}",
            fixedDelayString = "${app.datasets.cleanup-interval:PT1H}")
    public void cleanupExpiredTables() {
        Set<String> active;
        try {
            active = activeTableNames();
        } catch (RuntimeException e) {
            log.warn("Dataset cleanup skipped, registry unavailable: {}", e.getMessage());
            return;
        }

        List<String> existing;
        try {
            existing = writer.jdbc().queryForList(
                    "SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'public' "
                            + "AND tablename LIKE 'csv\\_%' ESCAPE '\\'", String.class);
        } catch (RuntimeException e) {
            log.warn("Dataset cleanup skipped, could not list tables: {}", e.getMessage());
            return;
        }

        int dropped = 0;
        for (String table : existing) {
            if (active.contains(table) || !isValidTableName(table)) {
                continue;
            }
            try {
                writer.jdbc().execute("DROP TABLE IF EXISTS \"" + table + "\"");
                dropped++;
            } catch (RuntimeException e) {
                log.warn("Could not drop expired dataset table {}: {}", table, e.getMessage());
            }
        }
        if (dropped > 0) {
            log.info("Dropped {} expired uploaded dataset table(s)", dropped);
        }
    }

    // ------------------------------------------------------------------ helpers

    private static String metaKey(String tableName) {
        return META_KEY_PREFIX + tableName;
    }

    private static void requireValidName(String tableName) {
        if (!isValidTableName(tableName)) {
            throw new IllegalArgumentException("Invalid dataset table name: " + tableName);
        }
    }
}
