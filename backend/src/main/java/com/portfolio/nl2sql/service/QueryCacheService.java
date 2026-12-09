package com.portfolio.nl2sql.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.portfolio.nl2sql.config.AnalyticsProperties;
import com.portfolio.nl2sql.dto.AiSqlResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;

/**
 * Redis cache: normalized question -> VERIFIED SQL (plus chart metadata), 24 h TTL by default.
 * Only the SQL is cached, never result rows, so a cache hit skips the LLM but still reads fresh data.
 * Matching is normalization-based (case, whitespace, trailing punctuation), not embedding-based.
 * Redis problems never break a request: they degrade to a cache miss.
 */
@Service
public class QueryCacheService {

    private static final Logger log = LoggerFactory.getLogger(QueryCacheService.class);
    private static final String PREFIX = "nl2sql:sql:";

    private final StringRedisTemplate redis;
    private final ObjectMapper mapper;
    private final AnalyticsProperties props;

    public QueryCacheService(StringRedisTemplate redis, ObjectMapper mapper, AnalyticsProperties props) {
        this.redis = redis;
        this.mapper = mapper;
        this.props = props;
    }

    public Optional<AiSqlResponse> find(String question) {
        try {
            String json = redis.opsForValue().get(key(question));
            return json == null ? Optional.empty() : Optional.of(mapper.readValue(json, AiSqlResponse.class));
        } catch (Exception e) {
            log.warn("Redis cache lookup failed, treating as miss: {}", e.getMessage());
            return Optional.empty();
        }
    }

    public void put(String question, AiSqlResponse response) {
        try {
            redis.opsForValue().set(key(question), mapper.writeValueAsString(response), props.cacheTtl());
        } catch (Exception e) {
            log.warn("Redis cache write failed: {}", e.getMessage());
        }
    }

    public void evict(String question) {
        try {
            redis.delete(key(question));
        } catch (Exception e) {
            log.warn("Redis cache eviction failed: {}", e.getMessage());
        }
    }

    static String normalize(String question) {
        return question.toLowerCase(Locale.ROOT).trim()
                .replaceAll("\\s+", " ")
                .replaceAll("[?.!]+$", "")
                .trim();
    }

    static String key(String question) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256")
                    .digest(normalize(question).getBytes(StandardCharsets.UTF_8));
            return PREFIX + HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}