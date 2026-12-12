<div align="center">

# ⚡ QueryForge

### Governed Natural-Language Business Intelligence & Self-Healing NL2SQL Platform

[![Live Demo](https://img.shields.io/badge/Live_Demo-Cloudflare_Workers-10b981?style=for-the-badge&logo=cloudflare&logoColor=white)](https://queryforge.anshpoddar2004.workers.dev)
[![React](https://img.shields.io/badge/Frontend-React_18_+_Vite-0f172a?style=for-the-badge&logo=react&logoColor=38bdf8)](https://react.dev/)
[![Spring Boot](https://img.shields.io/badge/Backend-Java_21_+_Spring_Boot-0f172a?style=for-the-badge&logo=springboot&logoColor=10b981)](https://spring.io/projects/spring-boot)
[![PostgreSQL](https://img.shields.io/badge/Database-Neon_PostgreSQL-0f172a?style=for-the-badge&logo=postgresql&logoColor=38bdf8)](https://neon.tech/)
[![Redis](https://img.shields.io/badge/Cache-Upstash_Redis-0f172a?style=for-the-badge&logo=redis&logoColor=f43f5e)](https://upstash.com/)
[![Render](https://img.shields.io/badge/API_Hosting-Render_Cloud-0f172a?style=for-the-badge&logo=render&logoColor=10b981)](https://render.com/)
[![CI/CD Pipeline](https://img.shields.io/github/actions/workflow/status/AnshPoddar2005/QueryForge/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI%2FCD%20PIPELINE)](https://github.com/AnshPoddar2005/QueryForge/actions/workflows/ci.yml)
[![Author](https://img.shields.io/badge/Built_by-Ansh_Poddar-10b981?style=for-the-badge&logo=github&logoColor=white)](https://github.com/AnshPoddar2005)

**Ask business questions in plain English. Get AST-validated, read-only SQL, automatic error self-healing, sub-second Redis caching, custom CSV sandbox analytics, and interactive visualizations.**

[Explore Live App](https://queryforge.anshpoddar2004.workers.dev) • [System Architecture](#-system-architecture) • [Database Schema](#-built-in-relational-schema) • [Workspace Modules](#-workspace-modules--capabilities) • [Security Model](#-defense-in-depth-sql-security) • [API Reference](#-rest-api-reference) • [Local Setup](#-local-development-setup)

</div>

---

## 🎯 Overview & Engineering Motivation

Giving a Large Language Model (LLM) direct access to a production SQL database introduces three critical engineering challenges:

- **Arbitrary Query Execution Risks:** Prompt injection or hallucinated DDL/DML statements (`DROP`, `DELETE`, `UPDATE`, `GRANT`) can corrupt or exfiltrate production data.
- **Schema & Syntax Brittleness:** LLMs occasionally reference non-existent columns, produce invalid PostgreSQL casts, or omit `GROUP BY` clauses.
- **High Latency & Token Cost:** Re-running identical analytical questions repeatedly incurs multi-second LLM inference round-trips.

**QueryForge** solves all three by treating LLM SQL generation as an **untrusted compiler frontend** wrapped in deterministic backend guardrails:

1. **Deterministic AST SQL Governance:** Every generated query is parsed into an Abstract Syntax Tree (AST) before touching PostgreSQL—enforcing single-statement `SELECT` semantics, strict table allow-listing, system catalog isolation, and automatic `LIMIT 500` row caps.
2. **Self-Healing SQL Execution Loop:** When PostgreSQL rejects a query due to a subtle syntax or schema mismatch, QueryForge captures the exact database error diagnostic and feeds it back into the LLM repair loop to regenerate valid SQL automatically before surfacing results.
3. **Sub-Second Upstash Redis Caching:** Verified SQL queries and serialized result payloads are cached in Redis, turning repeated analytical queries into sub-second cache hits (`cacheHit: true`).
4. **Ephemeral CSV Bring-Your-Own-Data (BYOD):** Users can upload custom `.csv` datasets through a 6-stage ingestion pipeline that infers SQL column types, provisions isolated `csv_*` PostgreSQL sandbox tables with a 24-hour TTL, and unlocks immediate natural-language querying.

---

## 🏗️ System Architecture

```text
+---------------------------------------------------------------------------------------------------+
|                                        CLIENT LAYER (EDGE)                                        |
|  Browser  ──(HTTPS)──▶  Cloudflare Workers (React 18 + Vite + Tailwind CSS + Recharts)            |
+---------------------------------------------------------------------------------------------------+
                                                 │
                                          REST API / JSON
                                                 ▼
+---------------------------------------------------------------------------------------------------+
|                                 APPLICATION LAYER (RENDER CLOUD)                                  |
|  Spring Boot Backend (Java 17)                                                                    |
|                                                                                                   |
|   [1] Cache Check ──▶ Upstash Redis ──(Cache Hit)────────────────────────────────────────┐        |
|          │                                                                               │        |
|     (Cache Miss)                                                                         │        |
|          ▼                                                                               │        |
|   [2] NL2SQL Engine (LLM + Active Table DDL & Foreign Keys)                              │        |
|          │                                                                               │        |
|          ▼                                                                               │        |
|   [3] AST SQL Validator (Single SELECT · Table Allow-List · No Catalogs · LIMIT 500)     │        |
|          ├──(Policy Violation)──▶ Security & Governance Audit Log (Blocked)              │        |
|          │                                                                               │        |
|     (Approved SQL)                                                                       │        |
|          ▼                                                                               │        |
|   [4] Neon PostgreSQL (Least-Privilege Read-Only Role + Isolated csv_* Sandbox Tables)   │        |
|          ├──(Syntax / Column Error)──▶ [Self-Healing LLM Repair Loop] ──(Re-validate)─┘  │        |
|          │                                                                               │        |
|     (Verified Rows)                                                                      │        |
|          ▼                                                                               ▼        |
|   [5] Write Verified Result to Redis Cache ─────────────────────────────────────▶ JSON Response   |
+---------------------------------------------------------------------------------------------------+
```

### Request-to-Visualization Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant FE as React SPA (Cloudflare)
    participant BE as Spring Boot API (Render)
    participant RD as Upstash Redis
    participant AI as LLM Engine
    participant DB as Neon PostgreSQL

    U->>FE: Enter natural-language question (+ optional CSV dataset)
    FE->>BE: POST /api/v1/analytics/query
    BE->>RD: Lookup normalized prompt + schema hash
    alt Cache Hit
        RD-->>BE: Cached SQL + rows + chart metadata
        BE-->>FE: 200 OK (cacheHit: true)
    else Cache Miss
        BE->>AI: Prompt + active table DDL + foreign keys
        AI-->>BE: Candidate SQL + chart type recommendation
        BE->>BE: AST Validation (SELECT-only, allow-list, LIMIT 500)
        BE->>DB: Execute read-only query
        alt Database Syntax/Column Error
            DB-->>BE: PostgreSQL error diagnostic
            BE->>AI: Repair prompt with original SQL + DB error
            AI-->>BE: Repaired SQL
            BE->>BE: Re-validate AST
            BE->>DB: Re-execute read-only query
        end
        DB-->>BE: Result rows + executionTimeMs
        BE->>RD: Cache verified response
        BE-->>FE: 200 OK (cacheHit: false)
    end
    FE-->>U: Render KPI strip, interactive chart, data table & SQL drawer
```

---

## 🗄️ Built-In Relational Schema

Out of the box, QueryForge ships with a normalized e-commerce relational schema in Neon PostgreSQL (`nl2sql`) alongside dynamic `csv_*` sandbox tables:

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : included_in

    CUSTOMERS {
        int customer_id PK
        varchar name
        varchar email
        varchar segment
        varchar country
        timestamp created_at
    }

    PRODUCTS {
        int product_id PK
        varchar name
        varchar category
        numeric unit_price
        int stock_quantity
    }

    ORDERS {
        int order_id PK
        int customer_id FK
        varchar status
        numeric total_amount
        timestamp order_date
    }

    ORDER_ITEMS {
        int order_item_id PK
        int order_id FK
        int product_id FK
        int quantity
        numeric unit_price
    }
```

---

## ✨ Workspace Modules & Capabilities

### 1. 🔍 Query Analyzer (`/query`)
- **Natural-Language to SQL & Interactive Visualizations:** Converts plain-English analytical questions into verified PostgreSQL queries, KPI summary cards, sortable data tables, and responsive Recharts visualizations (Bar, Line, Pie/Donut, and Tabular views).
- **Dynamic Dataset Scope:** Switch seamlessly between the core `nl2sql` relational schema (`customers`, `products`, `orders`, `order_items`) and any uploaded CSV dataset, with dataset-aware starter prompts.
- **Command-Bar Ergonomics:** Keyboard-first input (`Ctrl + K`), live backend health status indicator, database execution latency vs. Redis cache hit badges, an inspectable SQL drawer with one-click copy, and prompt bookmarking.

### 2. 📂 Data Sources & 6-Stage CSV Pipeline (`/data-sources`)
- **Transparent Ingestion Stepper:** Drag-and-drop `.csv` upload (up to `10 MB`, `5,000` rows, `40` columns) with real-time stage progression and actionable retry recovery on validation errors:
  ```text
  Uploading ──▶ Validating ──▶ Inferring schema ──▶ Importing ──▶ Indexing ──▶ Completed
  ```
- **Isolated Sandbox Tables:** Automatically infers SQL column types, executes parameterized batch inserts into isolated `csv_*` tables in PostgreSQL, and displays a live 24-hour TTL countdown.
- **Full Dataset Controls:** Every imported dataset card includes inline row preview with live search filtering, inferred schema inspection, one-click table name copying, direct **Query this dataset** launch, and two-step safe deletion.

### 3. 🗺️ Schema Explorer (`/schema`)
- **Unified Schema Directory:** Filterable explorer spanning both built-in PostgreSQL tables and uploaded CSV datasets (`All`, `Built-in`, `CSV`).
- **Four-Part Table Inspector:**
  - **Overview Strip:** Row count, source (`PostgreSQL · nl2sql` vs `CSV Upload`), creation/import timestamp, and column/FK counts.
  - **Columns & Types:** Full column definitions with `PRIMARY KEY`, `FOREIGN KEY`, and `NOT NULL` constraint badges.
  - **Live Data Preview:** Interactive `50` or `100` row table preview with instant client-side row search.
  - **Relationship Graph:** Maps both outgoing foreign keys and incoming table references with one-click cross-table navigation.
- **Context-Aware Prompt Prefill:** Clicking **Query this dataset** routes directly to `/query` with the target dataset active and a tailored analytical prompt pre-populated in the command bar.

### 4. 📜 Query History & Saved Queries (`/history`, `/saved`)
- **Comprehensive Execution Audit Log:** Persists Query ID, original question, generated SQL, execution status (`success` / `failed`), duration (`ms`/`s`), referenced tables, and error diagnostics.
- **Zero-Latency Result Reopening:** Captures compact result snapshots so previous charts and tables can be reopened directly in Query Analyzer without re-running the LLM.
- **Multi-Dimensional Filtering & Pagination:** Search across questions, SQL, and table names, filter by execution status (`All`, `Success`, `Failed`) and date range (`Today`, `Last 7d`, `Last 30d`), and navigate cleanly with pagination.

### 5. 🛡️ SQL Security & Governance Center (`/security`)
- **Real-Time Audit & Violation Stream:** Logs every passed, failed, and policy-blocked query with rule identifiers (`POL-01`–`POL-06`) and offending SQL snippets.
- **Approved Table Allow-List:** Live governance table displaying every queryable relation, scope (`Core nl2sql` vs `CSV Sandbox`), permission (`SELECT ONLY`), and retention policy.
- **Interactive SQL Policy Sandbox:** Built-in dry-run validator with adversarial attack presets (`DROP TABLE`, stacked `; DELETE` injection, `pg_catalog` probes) to test AST enforcement rules live without touching production data.

### 6. 📊 Observability Dashboard (`/dashboard`)
- **Time-Filtered Analytics:** All KPIs and charts dynamically recalculate across `Last 24 Hours`, `Last 7 Days`, `Last 30 Days`, and `All Time` with period-over-period comparison deltas.
- **Interactive Telemetry Charts:**
  - **Query Execution Trends:** Dual-series line chart tracking successful vs. failed query volume over adaptive hourly/daily buckets.
  - **Query Status Distribution:** Donut chart breaking down `Successful`, `Failed`, and `Blocked` executions.
  - **Most Queried Datasets:** Ranked horizontal bar chart with direct navigation to Data Sources or Schema Explorer.
- **Performance & Activity Stream:** Tracks Redis cache hits, misses, cache hit rate, average database execution duration, and a chronological workspace activity feed.

---

## 🔒 Defense-in-Depth SQL Security

QueryForge enforces six layered security policies before any query executes against PostgreSQL:

| Policy ID | Control Layer | Enforcement Rule |
| :--- | :--- | :--- |
| **POL-01** | **AST Query Parser** | Rejects `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `GRANT`, `COPY`, and multi-statement `;` queries. |
| **POL-02** | **Schema Allow-List** | Blocks `pg_catalog`, `information_schema`, and any table outside active workspace relations. |
| **POL-03** | **Database IAM Role** | Connects via a least-privilege PostgreSQL role restricted strictly to `SELECT` grants. |
| **POL-04** | **Row-Cap Injection** | Automatically wraps or appends `LIMIT 500` to prevent unbounded result-set memory spikes. |
| **POL-05** | **Bounded Execution** | Enforces query statement timeouts and caps self-healing LLM retry loops. |
| **POL-06** | **CSV Sandbox Isolation** | Validates file size (`≤ 10 MB`), row bounds (`≤ 5,000`), and purges temporary tables after 24 hours. |

---

## 🔌 REST API Reference

| Method | Endpoint | Request / Purpose | Response Highlights |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/analytics/query` | `{ "question": "..." }` — Translates NL to SQL, validates AST, checks Redis cache, and executes on PostgreSQL (with self-healing retry). | `queryId`, `sql`, `rows`, `columns`, `chartType`, `executionTimeMs`, `cacheHit` |
| `GET` | `/api/v1/analytics/schema` | Fetches active built-in and uploaded CSV tables, column types, primary keys, and foreign keys. | `tables[]` with `name`, `uploaded`, `columns[]` |
| `POST` | `/api/v1/datasets/upload` | `multipart/form-data` (`file`) — Validates `.csv`, infers SQL schema, creates isolated `csv_*` table, and inserts rows. | `tableName`, `rowCount`, `columns[]`, `suggestedPrompts[]` |
| `DELETE` | `/api/v1/datasets/{tableName}` | Drops an uploaded CSV sandbox table on user request before its 24-hour TTL expires. | `200 OK` / `204 No Content` |
| `GET` | `/actuator/health` | Backend liveness & database connectivity probe monitored by the frontend status pill. | `{ "status": "UP" }` |

---

## 🛠️ Tech Stack & Project Structure

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite, Tailwind CSS, Recharts, Lucide Icons |
| **Backend** | Java 17, Spring Boot, JDBC / Spring Data, SQL AST Validation |
| **Database & Cache** | PostgreSQL ([Neon](https://neon.tech)), Redis ([Upstash](https://upstash.com)) |
| **Edge & Cloud Hosting** | Cloudflare Workers (Frontend SPA), Render (Dockerized Spring Boot API) |

```text
Text_To_SQL/
├── backend/                        # Java 17 + Spring Boot REST API
│   ├── src/main/java/...           # Controllers, NL2SQL service, AST SQL validator, CSV importer, Redis cache
│   ├── Dockerfile                  # Production multi-stage container image deployed on Render
│   └── pom.xml                     # Maven dependencies
└── frontend/                       # React 18 + Vite + Tailwind CSS SPA
    ├── src/
    │   ├── api/                    # datasetsApi.js (CSV upload, schema fetch, 50-100 row preview, delete)
    │   ├── components/             # QueryBar, KpiStrip, VisualizationCard, SqlDrawer, EmptyState, Skeletons
    │   ├── hooks/                  # useAnalytics, useQueryHistory, useSavedQueries, useSchema, useValidationLog
    │   ├── pages/                  # DashboardPage, QueryPage, DataSourcesPage, SchemaPage, HistoryPage, SecurityPage
    │   ├── services/               # api.js (analytics query client & error normalization)
    │   └── shell/                  # AppShell layout, client-side SPA router, design tokens & UI primitives
    ├── package.json
    ├── vite.config.js
    └── wrangler.jsonc              # Cloudflare Workers SPA asset routing configuration
```

---

## 🚀 Local Development Setup

### Prerequisites
- **Node.js** 18+ and **npm**
- **Java** 17+ and **Maven**
- **PostgreSQL** instance (e.g., Neon) and **Redis** instance (e.g., Upstash)
- **LLM API Key** (Groq / OpenAI-compatible endpoint)

### 1. Clone the Repository
```bash
git clone https://github.com/AnshPoddar2005/QueryForge.git
cd QueryForge
```

### 2. Configure & Start the Spring Boot Backend
Set the required environment variables (or configure `backend/src/main/resources/application.yml`):

| Variable | Description |
| :--- | :--- |
| `SPRING_DATASOURCE_URL` | JDBC connection string for PostgreSQL (`jdbc:postgresql://...`) |
| `SPRING_DATASOURCE_USERNAME` | PostgreSQL database username |
| `SPRING_DATASOURCE_PASSWORD` | PostgreSQL database password |
| `SPRING_DATA_REDIS_URL` | Redis connection URI (`rediss://...` for Upstash) |
| `LLM_API_KEY` | API key for the NL2SQL language model provider |
| `CORS_ALLOWED_ORIGINS` | Frontend origin(s), e.g., `http://localhost:5173,https://queryforge.anshpoddar2004.workers.dev` |

```bash
cd backend
./mvnw spring-boot:run
```
The backend API starts on `http://localhost:8080`.

### 3. Configure & Start the React Frontend
```bash
cd frontend
cp .env.example .env
# Set VITE_API_BASE_URL=http://localhost:8080 inside .env
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 4. Build & Deploy Frontend to Cloudflare Workers
```bash
cd frontend
npm run build
npx wrangler deploy
```

---

## 👨‍💻 Author & Maintainer

<div align="center">

### **Ansh Poddar**
*Full-Stack Software Engineer · Computer Science Undergraduate*

[![GitHub](https://img.shields.io/badge/GitHub-@AnshPoddar2005-0f172a?style=for-the-badge&logo=github&logoColor=white)](https://github.com/AnshPoddar2005)
[![Live Project](https://img.shields.io/badge/Live_Deployment-QueryForge-10b981?style=for-the-badge&logo=cloudflare&logoColor=white)](https://queryforge.anshpoddar2004.workers.dev)

Built with ❤️ by **Ansh Poddar** · Released under the MIT License.

</div>
