---
trigger: always_on
---

# Relatia AI — Best Practices & Security Rules

## 1. Architecture & Strict Boundaries
- **Single Source of Truth**: All shared domain types (`SchemaGraph`, `TableNode`, `ColumnDef`, `RelationEdge`, `Project`, API DTOs) live in `src/types/schema.ts`.
- **Module Boundaries**:
  - Frontend (`src/app/(frontend)/**`, `src/components/**`, `src/hooks/**`) must never import `@/lib/db` or `@/lib/ai` or read `process.env` secrets.
  - Backend/API (`src/app/api/**`, `src/lib/db/**`, `src/lib/ai/**`) runs strictly with `export const runtime = "nodejs"`.
  - Shared Pure Logic (`src/lib/sql/**`, `src/lib/layout/**`) has zero runtime React or DB dependencies so it can be unit-tested and reused across client and server.
  - Offline-safe styling: use local CSS variable font stacks (`--font-inter`, `--font-jetbrains-mono`) instead of runtime external font fetches so builds and E2E tests succeed offline.

## 2. Security & Anti-IDOR Patterns (HMAC-SHA256)
- **API Key Protection (`GEMINI_API_KEY`)**:
  - Read `process.env.GEMINI_API_KEY` only inside `src/lib/ai/gemini.ts` with a `typeof window !== 'undefined'` guard.
  - Never prefix server secrets with `NEXT_PUBLIC_`.
  - In `POST /api/ai/generate`, map `INVALID_INPUT` to HTTP `400` and return generic `500` messages on upstream failures so stack traces or keys never leak.
- **Session & Capability Tokens (`src/lib/db/tokens.ts`, `src/lib/db/session.ts`)**:
  - Derive signing keys from `NEXTAUTH_SECRET` / `AUTH_SECRET` (or a per-process 256-bit CSPRNG fallback; never a hardcoded secret).
  - Verify `relatia_session` and NextAuth JWTs on the server; never trust unsigned client headers for user identity.
  - For anonymous projects (`userId === null`), issue an HMAC-SHA256 `editToken` (`et1.<mac>`) bound to `relatia:edit:v1:${projectId}:${slug}` and verify with `crypto.timingSafeEqual`.
  - Transmit `editToken` via `X-Edit-Token` header, `HttpOnly; SameSite=Lax` cookie jar, or request body — never in URL query parameters.
- **Authorization & Privacy (`src/lib/db/projects.ts`)**:
  - Owned projects (`userId !== null`): require `p.userId === userId` for `PATCH`/`DELETE` and private `GET`; return `404` to non-owners to prevent existence enumeration.
  - Public anonymous projects without a valid `editToken`: allow `GET` (`canEdit: false`) and reject `PATCH`/`DELETE` with `403`.
  - Omit `userId` from `serializeProject()` responses so owner UUIDs are never exposed.

## 3. Drizzle ORM & PostgreSQL Rules
- **Parameterized Queries Only**: Use Drizzle query builders (`eq`, `desc`) and never use `sql.raw` or string interpolation with user input.
- **Strict Input Validation**: Validate all request bodies with Zod `.strict()` schemas and validate `[slug]` against `/^[A-Za-z0-9_-]{1,64}$/` before querying.
- **DDL Safety**: Sanitize `DEFAULT` expressions in `formatDefault()` to reject `;`, `--`, and `/*`, and quote reserved/special PostgreSQL identifiers via `quoteIdent()`.
- **Migrations**: Use `getDb()` lazy singleton for runtime queries and manage schema changes via `npm run db:generate`, `npm run db:migrate`, and `npm run db:check`.

## 4. React Flow & Dagre Auto-Layout Rules
- **Node/Edge Conventions**: Keep `TableNode` (`type: 'table'`) and `ERDEdge` (`type: 'relation'`) aligned with `schemaToFlow`/`flowToSchema`, using `${columnId}-source` and `${columnId}-target` handle IDs.
- **Pure Layout**: `layoutSchemaGraph` and `getLayoutedElements` in `src/lib/layout/auto-layout.ts` must never mutate input arrays, must skip self-referential/dangling edges during `dagre` ranking, and must handle empty graphs safely.

## 5. Verification Gates
Before release or merge, verify all gates pass:
1. `npm run db:check`
2. `npm run typecheck` (`tsc --noEmit`)
3. `npm run lint` (`next lint`)
4. `npm test` (`vitest run` for `tests/unit/**` and `tests/integration/**`)
5. `npm run build` (`next build`)
6. `npm run test:e2e` (`playwright test` in `tests/e2e/**`)
