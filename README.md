<div align="center">

<img src="./public/og-image.svg" alt="Relatia AI — Interactive SQL & PostgreSQL Schema Visualizer" width="100%" />

# Relatia AI

**Interactive PostgreSQL Schema Visualizer, Bidirectional DDL Studio & AI ERD Architect**

[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=next.js)](https://nextjs.org/)
[![TypeScript 5.7](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-DDL-336791?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Drizzle ORM](https://img.shields.io/badge/Drizzle-ORM-C5F74F?style=flat-square&logo=drizzle&logoColor=black)](https://orm.drizzle.team/)
[![React Flow](https://img.shields.io/badge/React_Flow-12-FF0072?style=flat-square)](https://reactflow.dev/)
[![Gemini AI](https://img.shields.io/badge/Google_Gemini-2.5_Flash-8B5CF6?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![CI Passing](https://img.shields.io/badge/CI-Typecheck_%7C_Lint_%7C_Vitest_%7C_Playwright-10B981?style=flat-square)](#quality-assurance--ci-pipeline)

</div>

---

## Overview

**Relatia AI** is a developer-grade web studio for designing, visualizing, and evolving **PostgreSQL** database schemas in real time. Built with a **Dark Studio** aesthetic inspired by Linear, Supabase Studio, and Raycast, it combines an interactive node-based Entity-Relationship Diagram (ERD) canvas, an iterative **Google Gemini** schema generator, and a lossless **PostgreSQL DDL** parser/exporter—backed by capability-secured shareable workspaces.

---

## Key Features

- **Interactive ERD Canvas (`@xyflow/react` + `dagre`)**
  - Drag-and-drop table cards (`#181C25`) over a precision dot-grid canvas (`#0B0D11`) with zoom/pan controls and minimap.
  - Visual `PK` (amber) and `FK` (emerald) badges, inline column editor (`UNIQUE`, `NOT NULL`, `DEFAULT`), drag-to-connect foreign keys, and clickable `1:1` / `1:N` / `N:M` cardinality badges.
  - One-click **Auto-Layout** powered by `dagre` (`LR` / `TB`) with safe handling of self-referencing relationships.
- **Iterative AI Schema Generator (`@google/genai`)**
  - Generate complete relational schemas from natural-language prompts (e.g., *"Multi-tenant SaaS billing with organizations, subscriptions, invoices, and webhooks"*).
  - **Iterative evolution mode**: ask Gemini to add or refine tables on an active canvas while preserving existing table IDs, coordinates, and foreign-key integrity.
- **Bidirectional PostgreSQL DDL Engine**
  - **Import SQL (`parseDDL`)**: Custom SQL lexer and parser supporting `CREATE TABLE`, `ALTER TABLE`, composite primary/foreign keys, `CREATE TYPE ... AS ENUM`, self-referencing FKs, `UNIQUE` / partial / expression indexes, and `GENERATED ... AS IDENTITY`.
  - **Export SQL (`generateDDL`)**: Emits clean, execution-ready PostgreSQL DDL (`CREATE TABLE`, automatic `N:M` junction tables, deferred `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY`, and `CREATE INDEX` on FK columns) with one-click Copy and `.sql` download.
- **Hybrid Persistence & Capability-Secured Sharing**
  - **Zero-friction anonymous studio**: start designing immediately and generate shareable links (`/p/[slug]`) protected by cryptographic edit tokens—visitors without the token get clean **Read-Only** mode with a *Save as New Copy* workflow.
  - **Authenticated workspaces**: optional OAuth sign-in (GitHub / Google via NextAuth v4) to manage private and public schemas in PostgreSQL.

---

## System Architecture

```mermaid
flowchart TB
  subgraph Client["Browser — Developer Dark Studio (Next.js App Router)"]
    Canvas["ERD FlowCanvas (@xyflow/react)"]
    Panels["AI Generator, SQL Preview & Table Editor"]
    Hooks["State & Hooks (useSchemaStore, useApiClient)"]
    Canvas <--> Hooks
    Panels <--> Hooks
  end

  subgraph Core["Shared Type-Safe Core Engine (src/lib & src/types)"]
    DDL["PostgreSQL DDL Lexer, Parser & Generator"]
    Layout["Dagre Auto-Layout & Graph Normalizer"]
    Types["Shared Contracts (SchemaGraph, TableNode, RelationEdge)"]
  end

  subgraph Server["Next.js Node.js Runtime API Routes (src/app/api)"]
    AIGen["POST /api/ai/generate"]
    ProjAPI["GET & POST /api/projects"]
    SlugAPI["GET, PATCH & DELETE /api/projects/[slug]"]
    AuthAPI["/api/auth/[...nextauth] (NextAuth JWT + HMAC)"]
    HealthAPI["GET /api/health"]
  end

  subgraph External["Persistence & AI Services"]
    Gemini["Google Gemini API (@google/genai)"]
    Drizzle["Drizzle ORM + node-postgres Pool"]
    PG[("PostgreSQL Database (users, projects)")]
  end

  Hooks <--> DDL
  Hooks <--> Layout
  Hooks -->|"JSON + X-Edit-Token / HttpOnly Cookie"| Server
  AIGen -->|"Server-Only GEMINI_API_KEY"| Gemini
  AIGen --> Layout
  ProjAPI --> Drizzle
  SlugAPI -->|"timingSafeEqual HMAC Check"| Drizzle
  AuthAPI --> Drizzle
  HealthAPI --> Drizzle
  Drizzle --> PG
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 15 (App Router, React 19, TypeScript 5.7 `strict`) |
| **ERD Canvas & Layout** | `@xyflow/react` v12, `dagre` deterministic graph layout |
| **Styling & UI** | Tailwind CSS 3.4, Lucide Icons, offline-safe `Inter` & `JetBrains Mono` token variables |
| **AI Engine** | Google Gemini SDK (`@google/genai`, structured JSON output + defensive normalizer) |
| **Database & ORM** | PostgreSQL, Drizzle ORM, `drizzle-kit`, `pg` connection pool |
| **Authentication** | NextAuth.js v4 (JWT session strategy, GitHub & Google OAuth) + HMAC-SHA256 capabilities |
| **Validation** | Zod strict request schemas + defensive `SchemaGraph` sanitizer |
| **Testing & CI/CD** | Vitest (unit & integration), Playwright (E2E), ESLint, GitHub Actions CI |

---

## Security Architecture & Pre-Launch Audit

Relatia AI was hardened and verified through dedicated application & API security auditing (OWASP API Top 10 / Strix methodology + automated QA security suites):

1. **Zero-IDOR Anonymous Ownership via HMAC-SHA256 (`editToken`)**
   - When an anonymous user saves a project (`POST /api/projects`), the server mints an unforgeable capability token (`et1.<base64url-hmac>`) computed with `HMAC-SHA256(NEXTAUTH_SECRET, "relatia:edit:v1:" + projectId + ":" + slug)`.
   - The token is delivered in the response body (sent back via the `X-Edit-Token` header, never in URL query strings) and persisted in an `HttpOnly; SameSite=Lax` cookie jar (`relatia_edit_tokens`).
   - Every `PATCH` and `DELETE /api/projects/[slug]` verifies ownership in constant time via `crypto.timingSafeEqual`, preventing both unauthorized mutation and cross-project token replay.
2. **Authenticated Isolation & Owner Privacy**
   - User-owned projects (`user_id !== null`) strictly require a verified server-side session (`next-auth/jwt` or HMAC-signed session cookie); non-owners receive `404` to prevent resource enumeration.
   - `serializeProject()` strips internal `userId` UUIDs from all JSON payloads, exposing only a boolean `canEdit` flag on `GET /api/projects/[slug]`.
3. **SQL Injection & DDL Sanitization**
   - All PostgreSQL operations use parameterized Drizzle ORM queries (`eq`, `desc`) with zero raw SQL string interpolation.
   - Route parameters enforce `/^[A-Za-z0-9_-]{1,64}$/` slug validation, request bodies use Zod `.strict()`, and `formatDefault()` rejects statement-breaking tokens (`;`, `--`, `/*`) during DDL code generation.
4. **Server-Side Secret Isolation**
   - `GEMINI_API_KEY` and `NEXTAUTH_SECRET` execute exclusively inside Next.js `nodejs` server routes (`typeof window !== 'undefined'` runtime guard, zero `NEXT_PUBLIC_` variables, and sanitized client error responses).

---

## API Reference Summary

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/ai/generate` | Generate or iteratively modify a `SchemaGraph` from natural language via Gemini. |
| `GET` | `/api/projects` | List projects owned by the currently authenticated user (`401` if anonymous). |
| `POST` | `/api/projects` | Create a new project (returns `{ project, editToken? }` + `HttpOnly` token cookie). |
| `GET` | `/api/projects/[slug]` | Load project by slug (`{ project, canEdit }`); enforces visibility for private schemas. |
| `PATCH` | `/api/projects/[slug]` | Update `title`, `isPublic`, or `schemaJson` (requires owner session or valid `X-Edit-Token`). |
| `DELETE` | `/api/projects/[slug]` | Delete a project (requires owner session or valid `X-Edit-Token`). |
| `GET` | `/api/health` | PostgreSQL readiness probe (`200 { status: "ok", db: "connected" }` or `503`). |

Full request/response schemas are documented in [`API_SPEC.md`](./API_SPEC.md).

---

## Getting Started (Local Development)

### Prerequisites
- **Node.js** `>= 20.x` and **npm**
- **PostgreSQL** `>= 14` (local instance, Docker, Neon, or Supabase)
- **Google Gemini API Key** ([Google AI Studio](https://aistudio.google.com/))

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/your-username/relatia-ai.git
cd relatia-ai
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and populate your credentials:

```bash
cp .env.example .env.local
```

Generate a strong signing secret for `NEXTAUTH_SECRET`:

```bash
openssl rand -base64 32
```

### 3. Run PostgreSQL Migrations & Optional Seed

```bash
npm run db:migrate
npm run db:seed
```

### 4. Start the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to launch the Relatia AI ERD Studio.

---

## Environment Variables

| Variable | Required | Description |
| :--- | :---: | :--- |
| `DATABASE_URL` | **Yes** | PostgreSQL connection URI (`postgresql://user:pass@host:5432/relatia_ai`). |
| `GEMINI_API_KEY` | **Yes** | Server-only Google Gemini API key (never prefix with `NEXT_PUBLIC_`). |
| `NEXTAUTH_SECRET` | **Yes** | 32-byte secret used to sign NextAuth JWTs and HMAC-SHA256 `editToken` capabilities. |
| `NEXTAUTH_URL` | Recommended | Canonical base URL of the app (defaults to `http://localhost:3000` in dev). |
| `GEMINI_MODEL` | Optional | Gemini model identifier (defaults to `gemini-2.5-flash`). |
| `GITHUB_ID` | Optional | GitHub OAuth App Client ID for NextAuth login. |
| `GITHUB_SECRET` | Optional | GitHub OAuth App Client Secret. |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth Client ID for NextAuth login. |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth Client Secret. |

---

## Quality Assurance & CI Pipeline

Every push and pull request is validated by GitHub Actions (`.github/workflows/ci.yml`):

```bash
npm run db:check     # Validate Drizzle migration snapshot integrity
npm run typecheck    # Strict TypeScript compiler check (tsc --noEmit)
npm run lint         # Next.js & TypeScript ESLint rules
npm test             # Vitest unit & API security/integration test suites
npm run test:e2e     # Playwright end-to-end studio canvas tests
npm run build        # Offline-capable Next.js production build
```

---

## Project Structure

```text
relatia-ai/
├── drizzle/                      # Generated PostgreSQL SQL migrations & snapshots
├── public/                       # Static assets & Dark Studio OpenGraph banner
├── scripts/                      # Programmatic Drizzle PostgreSQL migration runner
├── src/
│   ├── app/
│   │   ├── (frontend)/           # Studio UI routes (/ and /p/[slug]), layout & theme tokens
│   │   └── api/                  # Route Handlers (ai/generate, projects, auth, health)
│   ├── components/
│   │   ├── canvas/               # React Flow TableNode, ERDEdge & FlowCanvas
│   │   ├── panels/               # Toolbar, AIGeneratorPanel, SQLPreviewPanel & Modals
│   │   └── ui/                   # Dark Studio UI primitives (Button, Badge, Modal, Toast)
│   ├── hooks/                    # Schema store, live API client, auto-layout & SQL hooks
│   ├── lib/
│   │   ├── ai/                   # Gemini structured generator, prompts & iterative merger
│   │   ├── db/                   # Drizzle schema, connection pool, NextAuth & HMAC tokens
│   │   ├── layout/               # Dagre auto-layout & React Flow graph adapters
│   │   └── sql/                  # PostgreSQL DDL lexer, parser, generator & normalizer
│   └── types/                    # Single-source TypeScript contracts (SchemaGraph, DTOs)
├── tests/
│   ├── unit/                     # DDL parser/generator & auto-layout unit tests
│   ├── integration/              # API routes, Zod validation & anti-IDOR security tests
│   └── e2e/                      # Playwright browser E2E smoke tests
├── API_SPEC.md                   # Canonical REST API & authorization specification
└── .github/workflows/ci.yml      # Automated CI pipeline
```

---

## License

Released under the MIT License.
