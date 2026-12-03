# API_SPEC.md — Kontrak API & Skema PostgreSQL (Relatia AI)

Dokumen ini adalah acuan tunggal (*single source of truth*) untuk seluruh endpoint API, otorisasi keamanan, dan skema tabel PostgreSQL menggunakan Drizzle ORM.

## 1. Skema Tabel Relasional PostgreSQL (Drizzle)

```text
users (id, email, name, image, created_at)
  └──< projects (id, user_id, title, slug, is_public, schema_json, created_at, updated_at)
```

### Definisi Tabel
1. **`users`**
   - `id`: `uuid` (PK, default `gen_random_uuid()`)
   - `email`: `varchar(255)` (UNIQUE, NOT NULL)
   - `name`: `varchar(255)`
   - `image`: `text`
   - `created_at`: `timestamp` (default `now()`, NOT NULL)

2. **`projects`**
   - `id`: `uuid` (PK, default `gen_random_uuid()`)
   - `user_id`: `uuid` (FK → `users.id` ON DELETE CASCADE, nullable untuk proyek anonim)
   - `title`: `varchar(255)` (NOT NULL, default `'Untitled Schema'`)
   - `slug`: `varchar(64)` (UNIQUE, NOT NULL — 12-char CSPRNG base64url untuk shareable URL)
   - `is_public`: `boolean` (default `false`, NOT NULL)
   - `schema_json`: `jsonb` (NOT NULL — menyimpan `{ tables: TableNode[], relations: RelationEdge[] }`)
   - `created_at`: `timestamp` (default `now()`, NOT NULL)
   - `updated_at`: `timestamp` (default `now()`, NOT NULL)

### Alur Migrasi Database
- Generate SQL migration: `npm run db:generate` (output di `./drizzle`)
- Validasi integritas snapshot migrasi: `npm run db:check`
- Jalankan migrasi ke PostgreSQL: `npm run db:migrate` (`tsx scripts/migrate.ts`)
- Seed data awal: `npm run db:seed` (`tsx src/lib/db/seed.ts`)

---

## 2. Mekanisme Autentikasi & Otorisasi (`editToken`)

1. **Pengguna Terautentikasi (`user_id !== null`)**:
   - Diverifikasi melalui sesi JWT NextAuth (`/api/auth/[...nextauth]`) atau signed session cookie HMAC-SHA256 (`relatia_session`).
   - Hanya pemilik (`user_id === sessionUserId`) yang dapat melakukan `PATCH` / `DELETE` (non-owner menerima `404`).
2. **Proyek Anonim (`user_id === null`)**:
   - Saat `POST /api/projects`, server menghasilkan capability token HMAC-SHA256 (`editToken` berformat `et1.<mac>`) yang terikat ke `(project.id, project.slug)` menggunakan `NEXTAUTH_SECRET`.
   - Server juga menyetel cookie `HttpOnly; SameSite=Lax` bernama `relatia_edit_tokens`.
   - Client wajib menyertakan header `X-Edit-Token: <editToken>` (atau mengandalkan cookie `relatia_edit_tokens` / field body `editToken`) saat melakukan `GET`, `PATCH`, atau `DELETE /api/projects/[slug]`. Jangan pernah menaruh `editToken` di query parameter URL.
3. **Privasi Identitas**:
   - Objek `Project` yang dikembalikan API **tidak pernah menyertakan `userId`** agar UUID pemilik tidak bocor pada proyek publik maupun shared link.

---

## 3. Kontrak API (REST / Next.js Route Handlers)

### A. `POST /api/ai/generate`
Menghasilkan atau memodifikasi skema ERD dari prompt bahasa natural menggunakan Gemini API.
- **Request Body**:
  ```json
  {
    "prompt": "Buatkan skema e-commerce dengan users, products, orders",
    "currentSchema": { "tables": [], "relations": [] }
  }
  ```
- **Response `200 OK`**: `SchemaGraph` (`{ tables: TableNode[], relations: RelationEdge[] }`)
- **Error `400` / `500`**: `{ "error": "string" }`

### B. `GET /api/projects`
Mengambil daftar proyek milik user yang sedang login.
- **Response `200 OK`**: `{ "projects": ProjectSummary[] }`
- **Error `401`**: `{ "error": "Unauthorized" }`

### C. `POST /api/projects`
Menyimpan proyek baru (anonim maupun login).
- **Request Body**: `{ "title"?: "string", "isPublic"?: boolean, "schemaJson": SchemaGraph }`
- **Response `201 Created`**:
  - Login user: `{ "project": Project }`
  - Anonim: `{ "project": Project, "editToken": "et1...." }` (+ `Set-Cookie: relatia_edit_tokens=...; HttpOnly; SameSite=Lax`)

### D. `GET /api/projects/[slug]`
Mengambil detail proyek berdasarkan `slug` (menerima opsional header `X-Edit-Token` atau cookie sesi).
- **Response `200 OK`**: `{ "project": Project, "canEdit": boolean }`
- **Error `404`**: `{ "error": "Project not found" }` (jika proyek privat dan pemanggil bukan pemilik / tidak memegang `editToken` valid)

### E. `PATCH /api/projects/[slug]`
Memperbarui `title`, `isPublic`, atau `schemaJson` proyek.
- **Headers**: `X-Edit-Token: <editToken>` (untuk proyek anonim, selain cookie `relatia_edit_tokens`)
- **Request Body**: `{ "title"?: "string", "isPublic"?: boolean, "schemaJson"?: SchemaGraph, "editToken"?: "string" }`
- **Response `200 OK`**: `{ "project": Project }`
- **Error `403`**: `{ "error": "Forbidden: valid edit token required" }` (proyek anonim publik tanpa `editToken` valid)
- **Error `404`**: `{ "error": "Project not found" }`

### F. `DELETE /api/projects/[slug]`
Menghapus proyek milik user atau proyek anonim dengan `editToken` valid.
- **Headers**: `X-Edit-Token: <editToken>` (untuk proyek anonim)
- **Response `200 OK`**: `{ "deleted": true }`
- **Error `403` / `404`**: `{ "error": "string" }`
