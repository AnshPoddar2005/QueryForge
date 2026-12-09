Act as a Principal Java Backend Architect and Senior React Frontend Engineer. I am building an enterprise-grade, portfolio-ready **Natural Language-to-SQL & BI Analytics Engine** to showcase on my resume.

---

### PART 1: INFRASTRUCTURE & DATABASE REQUIREMENTS
- **Docker Compose (`docker-compose.yml`):** Single-command setup running:
  1. **PostgreSQL 16** with an automated `init.sql` script that:
     - Creates a realistic multi-table e-commerce dataset (`customers`, `products`, `orders`, `order_items`) populated with 50+ realistic records spanning multiple months and categories so charts look rich immediately.
     - Creates a restricted read-only PostgreSQL user (`analytics_reader`) granted **only `SELECT` permissions** on those 4 business tables (zero `INSERT`, `UPDATE`, `DELETE`, `DROP`, or system catalog privileges).
  2. **Redis 7** for query caching and rate limiting.

---

### PART 2: BACKEND REQUIREMENTS (Java 21 + Spring Boot 3.4+ + Spring AI)
- **Dependencies (`pom.xml`):** `spring-boot-starter-web`, `spring-boot-starter-jdbc`, `spring-boot-starter-data-redis`, `spring-boot-starter-validation`, `spring-ai-openai-spring-boot-starter` & `spring-ai-ollama-spring-boot-starter` (profile-switchable so I can run locally for free with Ollama `qwen2.5-coder:7b` or OpenAI `gpt-4o-mini`), `postgresql`, `jsqlparser`, `lombok`, and `junit-jupiter`.
- **Architecture:** Clean layered package structure (`config`, `controller`, `service`, `security`, `dto`, `exception`).
- **Core Backend Features:**
  1. **Dynamic Schema Inspector (`SchemaMetadataService`):** Queries PostgreSQL `information_schema` at startup (and caches it) to build clean `CREATE TABLE` DDL + foreign key relationship context for the LLM prompt.
  2. **Structured Spring AI Engine (`AiSqlGeneratorService`):** Uses Spring AI `ChatClient` + `BeanOutputConverter` to force deterministic JSON output matching `AiSqlResponse(String sql, String chartType, String xAxisKey, String yAxisKey, String explanation)`.
  3. **AST Security Guardrail (`SqlGuardrailService` using JSqlParser):**
     - Parses the AI-generated SQL string into an Abstract Syntax Tree before execution.
     - Strictly rejects anything other than a `Select` statement (`DROP`, `DELETE`, `UPDATE`, `INSERT`, `ALTER`, `TRUNCATE`, `EXEC` throw `UnsafeSqlException`).
     - Whitelists only the 4 allowed tables (`customers`, `products`, `orders`, `order_items`) and blocks `pg_catalog` / `information_schema`.
     - Automatically injects or caps `LIMIT 500` to protect JVM memory.
  4. **Sandboxed Execution & Self-Healing Loop (`AnalyticsExecutionService`):**
     - Connects exclusively via the read-only `analytics_reader` DataSource with a 5-second statement timeout.
     - **Auto-Repair Loop:** If PostgreSQL throws a SQL syntax/column error, catches the `SQLException` and feeds the failed query + error message back to Spring AI (up to 2 retries) to fix itself automatically.
  5. **Redis Semantic Cache & Rate Limiter:**
     - Caches normalized prompt -> verified SQL mappings in Redis (24h TTL) to bypass LLM calls on repeated queries (`cacheHit: true`).
     - Implements a simple Redis fixed-window rate limiter (e.g., max 20 AI queries/minute per IP) to prevent token abuse.
  6. **Audit & Query History Persistence:** Stores executed queries, latency (`ms`), row count, status (`SUCCESS` / `BLOCKED` / `FAILED`), and `cacheHit` flag in a separate writable audit table (`query_audit_logs`) using a dedicated audit DataSource.
  7. **Global Exception Handling (`@RestControllerAdvice`):** Returns clean RFC-7807 `ProblemDetail` JSON responses for blocked SQL injections, LLM timeouts, or invalid inputs.

---

### PART 3: SHARED REST API CONTRACT
- `POST /api/v1/analytics/query`
  - **Request:** `{ "question": "Show monthly revenue by product category" }`
  - **Response (`200 OK`):**
    ```json
    {
      "queryId": "uuid",
      "question": "Show monthly revenue by product category",
      "sql": "SELECT category, SUM(subtotal) AS revenue FROM ... LIMIT 500",
      "chartType": "BAR",
      "xAxisKey": "category",
      "yAxisKey": "revenue",
      "explanation": "Aggregates total order item revenue grouped by product category.",
      "rows": [ { "category": "Electronics", "revenue": 14250.00 } ],
      "executionTimeMs": 42,
      "cacheHit": false
    }
    ```
- `GET /api/v1/analytics/schema` — Returns table & column metadata so the frontend can display an interactive database schema explorer drawer.
- `GET /api/v1/analytics/history` — Returns the last 15 executed queries from `query_audit_logs` for one-click re-running.

---

### PART 4: FRONTEND REQUIREMENTS (React 18 + Vite + Tailwind CSS + Recharts)
Build a modern, executive-grade BI Analytics Dashboard (`frontend/`) with clean component architecture (`components/`, `services/api.js`, `hooks/`):
1. **Natural Language Query Bar & Prompt Chips:**
   - Prominent search input with `Cmd/Ctrl + Enter` shortcut, loading skeleton animations, and 5 clickable sample prompt chips (covering Bar, Line, Pie, KPI, and Table queries).
2. **Dynamic Visualization Canvas (`ChartRenderer.jsx`):**
   - Automatically renders the right **Recharts** visualization based on `chartType` (`BAR` -> `BarChart`, `LINE` -> `LineChart`, `PIE` -> `PieChart`, `KPI_CARD` -> big metric summary card, `TABLE` -> sortable data table), plus a manual toggle allowing the user to switch between Chart View and Raw Table View anytime.
3. **SQL Transparency & Performance Telemetry Panel:**
   - Collapsible panel displaying the AI-generated SQL with syntax highlighting, a 1-click **Copy SQL** button, the plain-English `explanation`, execution latency badge (`42 ms`), row count, and a green **`⚡ Redis Cache Hit`** badge when served from cache.
4. **Data Export & Guardrail Feedback:**
   - **Export CSV** button that downloads the current `rows` dataset cleanly.
   - Dedicated red security alert banner when a user tests a malicious prompt (e.g., *"Drop the orders table"*), clearly showing that `JSqlParser` blocked the request.
5. **Sidebar / Drawer Tools:**
   - **Schema Explorer Drawer:** Fetches `/api/v1/analytics/schema` so users can inspect available tables and columns while typing questions.
   - **Recent Query History:** Fetches `/api/v1/analytics/history` allowing 1-click replay of past analytics queries.

---

### PART 5: STEP-BY-STEP EXECUTION RULES
Do NOT dump all files at once. Build iteratively and wait for my confirmation after each phase:
- **Phase 1:** Full project folder structure, `docker-compose.yml`, PostgreSQL `init.sql` (schema, 50+ realistic seed rows, `analytics_reader` read-only role, and `query_audit_logs` table), and `pom.xml`.
- **Phase 2:** Backend `SqlGuardrailService` (JSqlParser AST validation) + JUnit 5 security tests proving `DROP`, `DELETE`, `UNION`, and unauthorized table queries are blocked.
- **Phase 3:** Backend Spring AI configuration (Ollama + OpenAI profiles), `SchemaMetadataService`, `BeanOutputConverter`, and the self-healing `SQLException` retry loop.
- **Phase 4:** Backend Redis caching, rate limiting, audit logging, REST controllers (`/query`, `/schema`, `/history`), and `@RestControllerAdvice`.
- **Phase 5:** Complete React + Tailwind + Recharts frontend (`QueryBar`, `ChartRenderer`, `SqlInspector`, `SchemaDrawer`, `HistorySidebar`, and `api.js`) wired to the Spring Boot backend.

Start now with **Phase 1** only.