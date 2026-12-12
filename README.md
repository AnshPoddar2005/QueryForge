$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$readme = @'
<div align="center">

# ⚡ QueryForge
### Governed Natural-Language Business Intelligence & Self-Healing NL2SQL Platform

[![Live Demo](https://img.shields.io/badge/Live_Demo-Cloudflare_Workers-10b981?style=for-the-badge&logo=cloudflare&logoColor=white)](https://queryforge.anshpoddar2004.workers.dev)
[![React](https://img.shields.io/badge/Frontend-React_18_+_Vite-0f172a?style=for-the-badge&logo=react&logoColor=38bdf8)](https://react.dev/)
[![Spring Boot](https://img.shields.io/badge/Backend-Java_17_+_Spring_Boot-0f172a?style=for-the-badge&logo=springboot&logoColor=10b981)](https://spring.io/projects/spring-boot)
[![PostgreSQL](https://img.shields.io/badge/Database-Neon_PostgreSQL-0f172a?style=for-the-badge&logo=postgresql&logoColor=38bdf8)](https://neon.tech/)
[![Redis](https://img.shields.io/badge/Cache-Upstash_Redis-0f172a?style=for-the-badge&logo=redis&logoColor=f43f5e)](https://upstash.com/)

*Ask questions in plain English. Get AST-validated, read-only SQL, automatic error self-healing, sub-second Redis caching, and interactive visualizations.*

[Explore Live App](https://queryforge.anshpoddar2004.workers.dev) · [Architecture](#-system-architecture) · [Security Model](#-defense-in-depth-sql-security) · [Local Setup](#-local-development-setup)

</div>

---

## 🎯 Overview & Engineering Motivation

Giving an LLM direct access to a production SQL database introduces three critical engineering problems: **arbitrary query execution risks** (DDL/DML injection), **hallucinated schemas or syntax errors**, and **high inference latency/cost** on repeated analytical questions.

**QueryForge** solves all three by treating LLM SQL generation as an untrusted compiler frontend backed by deterministic guardrails:

1. **Deterministic AST Governance:** Every generated query is parsed into an Abstract Syntax Tree (AST) before touching PostgreSQL—enforcing single-statement `SELECT` semantics, strict table allow-listing, system catalog isolation, and automatic `LIMIT 500` row caps.
2. **Self-Healing Execution Loop:** When PostgreSQL rejects a query due to a subtle column or type mismatch, QueryForge captures the exact database error and feeds it back to the LLM for automated repair before surfacing results.
3. **Sub-Second Redis Caching:** Verified SQL and result payloads are cached in Upstash Redis, turning repeat analytical queries from multi-second LLM round-trips into millisecond cache hits.
4. **Ephemeral CSV Bring-Your-Own-Data (BYOD):** Users can upload custom `.csv` files through a 6-stage ingestion pipeline that infers column types, provisions isolated PostgreSQL sandbox tables with a 24-hour TTL, and enables immediate natural-language querying.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    User([User Browser]) -->|HTTPS| CF[Cloudflare Workers<br/>React + Vite + Tailwind + Recharts]
    CF -->|REST API / JSON| API[Render Cloud<br/>Spring Boot Backend]

    subgraph Execution & Governance Pipeline
        API --> Cache{Upstash Redis<br/>Cache Lookup}
        Cache -->|Cache Hit| CF
        Cache -->|Cache Miss| LLM[LLM NL2SQL Engine]
        LLM --> AST[AST SQL Validator<br/>Single SELECT · Allow-List · LIMIT 500]
        AST -->|Blocked| Audit[(Security & Audit Telemetry)]
        AST -->|Approved| PG[(Neon PostgreSQL<br/>Read-Only Role + CSV Sandbox)]
        PG -->|Syntax / Schema Error| Heal[Self-Healing SQL Repair]
        Heal --> AST
        PG -->|Verified Rows| Store[Write to Redis Cache]
        Store --> CF
    end