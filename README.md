<div align="center">

# ⚡ QueryForge
### Governed Natural-Language Business Intelligence & Self-Healing NL2SQL Platform

[![Live Demo](https://img.shields.io/badge/Live_Demo-Cloudflare_Workers-10b981?style=for-the-badge&logo=cloudflare&logoColor=white)](https://queryforge.anshpoddar2004.workers.dev)
[![React](https://img.shields.io/badge/Frontend-React_18_+_Vite-0f172a?style=for-the-badge&logo=react&logoColor=38bdf8)](https://react.dev/)
[![Spring Boot](https://img.shields.io/badge/Backend-Java_17_+_Spring_Boot-0f172a?style=for-the-badge&logo=springboot&logoColor=10b981)](https://spring.io/projects/spring-boot)
[![PostgreSQL](https://img.shields.io/badge/Database-Neon_PostgreSQL-0f172a?style=for-the-badge&logo=postgresql&logoColor=38bdf8)](https://neon.tech/)
[![Redis](https://img.shields.io/badge/Cache-Upstash_Redis-0f172a?style=for-the-badge&logo=redis&logoColor=f43f5e)](https://upstash.com/)
[![Render](https://img.shields.io/badge/API_Hosting-Render_Cloud-0f172a?style=for-the-badge&logo=render&logoColor=10b981)](https://render.com/)
[![Author](https://img.shields.io/badge/Built_by-Ansh_Poddar-10b981?style=for-the-badge&logo=github&logoColor=white)](https://github.com/AnshPoddar2005)

*Ask business questions in plain English. Get AST-validated, read-only SQL, automatic error self-healing, sub-second Redis caching, custom CSV sandbox analytics, and interactive visualizations.*

[Explore Live App](https://queryforge.anshpoddar2004.workers.dev) · [System Architecture](#-system-architecture) · [Database Schema](#-built-in-relational-schema) · [Workspace Capabilities](#-workspace-modules--capabilities) · [Security Model](#-defense-in-depth-sql-security) · [API Reference](#-rest-api-reference) · [Local Setup](#-local-development-setup)

</div>

---

## 🎯 Overview & Engineering Motivation

Giving a Large Language Model (LLM) direct access to a relational database introduces three critical engineering challenges:
- **Arbitrary Query Execution Risks:** Prompt injection or hallucinated DDL/DML statements (`DROP`, `DELETE`, `UPDATE`, `GRANT`) can corrupt or exfiltrate production data.
- **Schema & Syntax Brittleness:** LLMs occasionally reference non-existent columns, produce invalid PostgreSQL casts, or omit `GROUP BY` clauses.
- **High Latency & Token Cost:** Re-running identical analytical prompts repeatedly incurs multi-second LLM round-trips.

**QueryForge** solves all three by treating LLM SQL generation as an **untrusted compiler frontend** wrapped in deterministic backend guardrails:

1. **Deterministic AST SQL Governance:** Every generated query is parsed into an Abstract Syntax Tree (AST) before touching PostgreSQL—enforcing single-statement `SELECT` semantics, strict table allow-listing, system catalog isolation, and automatic `LIMIT 500` row caps.
2. **Self-Healing SQL Execution Loop:** When PostgreSQL rejects a query due to a subtle syntax or schema error, QueryForge captures the database error message and feeds it back into the LLM repair loop to regenerate valid SQL automatically before surfacing results.
3. **Sub-Second Upstash Redis Caching:** Verified SQL queries and serialized result payloads are cached in Redis, turning repeated analytical queries into sub-second cache hits (`cacheHit: true`).
4. **Ephemeral CSV Bring-Your-Own-Data (BYOD):** Users can upload custom `.csv` datasets through a 6-stage ingestion pipeline that infers SQL types, provisions isolated `csv_*` PostgreSQL tables with a 24-hour auto-expiry TTL, and unlocks instant natural-language querying.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    User([User Browser]) -->|HTTPS| CF[Cloudflare Workers<br/>React 18 + Vite + Tailwind + Recharts]
    CF -->|REST API / JSON| API[Render Cloud<br/>Spring Boot Backend]

    subgraph Execution & Governance Pipeline
        API --> Cache{Upstash Redis<br/>Cache Lookup}
        Cache -->|Cache Hit| CF
        Cache -->|Cache Miss| LLM[LLM NL2SQL Engine]
        LLM --> AST[AST SQL Validator<br/>Single SELECT · Allow-List · LIMIT 500]
        AST -->|Policy Violation| Audit[(Security & Audit Telemetry)]
        AST -->|Approved Read-Only SQL| PG[(Neon PostgreSQL<br/>Read-Only Role + CSV Sandbox)]
        PG -->|Syntax / Schema Error| Heal[Self-Healing SQL Repair]
        Heal --> AST
        PG -->|Verified Result Set| Store[Write to Redis Cache]
        Store --> CF
    end
