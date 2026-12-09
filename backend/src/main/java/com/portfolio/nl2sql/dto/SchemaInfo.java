package com.portfolio.nl2sql.dto;

import java.util.List;

/** Response for GET /api/v1/analytics/schema (feeds the schema explorer drawer). */
public record SchemaInfo(List<Table> tables) {

    public record Table(String name, List<Column> columns) {
    }

    /** references is e.g. "customers.customer_id" for a foreign key, otherwise null. */
    public record Column(String name, String dataType, boolean nullable, boolean primaryKey, String references) {
    }
}