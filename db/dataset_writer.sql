-- One-time setup for the CSV upload feature.
-- Run as a PostgreSQL superuser (for example "postgres") against the nl2sql database.
--
-- Why a separate role? The analytics_reader role must stay SELECT-only because it executes
-- AI-generated SQL. Uploaded CSVs need CREATE TABLE / INSERT / DROP TABLE, so those rights
-- go to a dedicated role that is never used for AI-generated SQL.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'dataset_writer') THEN
        CREATE ROLE dataset_writer LOGIN PASSWORD 'writer_pass';
    END IF;
END
$$;

GRANT CONNECT ON DATABASE nl2sql TO dataset_writer;
GRANT USAGE, CREATE ON SCHEMA public TO dataset_writer;
ALTER ROLE dataset_writer SET statement_timeout = '30s';

-- The upload service grants SELECT on every new csv_* table to analytics_reader itself
-- (the table owner can do that), so no other grant is needed here.
