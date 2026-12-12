package com.portfolio.nl2sql.controller;

import com.portfolio.nl2sql.dataset.DynamicDatasetRegistry;
import com.portfolio.nl2sql.dto.QueryRequest;
import com.portfolio.nl2sql.dto.QueryResponse;
import com.portfolio.nl2sql.dto.SchemaInfo;
import com.portfolio.nl2sql.service.AnalyticsQueryService;
import com.portfolio.nl2sql.service.SchemaMetadataService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/v1/analytics")
public class AnalyticsController {

    /**
- The frontend scopes a question to an uploaded CSV dataset by prefixing it with
- "[[dataset:csv_name_abc123]] ". The table name is validated against the registry here, and the
- prefix is replaced by that table's real DDL, so the LLM only sees columns that actually exist.
     */
    private static final Pattern DATASET_MARKER = Pattern.compile("^\\s*\\[\\[dataset:(csv_[a-z0-9_]+)\\]\\]\\s*");

    private final AnalyticsQueryService queryService;
    private final SchemaMetadataService schemaService;
    private final DynamicDatasetRegistry datasetRegistry;

    public AnalyticsController(AnalyticsQueryService queryService,
                               SchemaMetadataService schemaService,
                               DynamicDatasetRegistry datasetRegistry) {
        this.queryService = queryService;
        this.schemaService = schemaService;
        this.datasetRegistry = datasetRegistry;
    }

    @PostMapping("/query")
    public QueryResponse query(@Valid @RequestBody QueryRequest request) {
        return queryService.query(resolveScope(request.question()));
    }

    @GetMapping("/schema")
    public SchemaInfo schema() {
        return schemaService.getSchemaInfo();
    }

    private String resolveScope(String question) {
        Matcher marker = DATASET_MARKER.matcher(question);
        if (!marker.find()) {
            return question;
        }
        String tableName = marker.group(1);
        String plainQuestion = question.substring(marker.end()).trim();
        if (plainQuestion.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please enter a question.");
        }
        DynamicDatasetRegistry.DatasetMeta dataset = datasetRegistry.find(tableName)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "The uploaded dataset has expired or does not exist. "
                                + "Remove it with the X button and upload the CSV again."));
        return "Answer using ONLY the following table and ignore every other table in the schema:\n"
                + dataset.toDdl() + "\n"
                + "Question: " + plainQuestion;
    }
}
