package com.portfolio.nl2sql.controller;

import com.portfolio.nl2sql.dto.QueryRequest;
import com.portfolio.nl2sql.dto.QueryResponse;
import com.portfolio.nl2sql.dto.SchemaInfo;
import com.portfolio.nl2sql.service.AnalyticsQueryService;
import com.portfolio.nl2sql.service.SchemaMetadataService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/analytics")
public class AnalyticsController {

    private final AnalyticsQueryService queryService;
    private final SchemaMetadataService schemaService;

    public AnalyticsController(AnalyticsQueryService queryService, SchemaMetadataService schemaService) {
        this.queryService = queryService;
        this.schemaService = schemaService;
    }

    @PostMapping("/query")
    public QueryResponse query(@Valid @RequestBody QueryRequest request) {
        return queryService.query(request.question());
    }

    @GetMapping("/schema")
    public SchemaInfo schema() {
        return schemaService.getSchemaInfo();
    }
}