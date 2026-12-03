---
trigger: always_on
---

# Relatia AI — Aturan Lokal Proyek & Arsitektur Keamanan

Semua agent yang bekerja pada proyek **Relatia AI** wajib mematuhi aturan berikut:

1. **Kepatuhan Kontrak**:
   - Semua endpoint API, mekanisme otorisasi (`editToken` & NextAuth/session), dan skema database Drizzle wajib mengikuti `API_SPEC.md` dan `src/types/schema.ts` secara ketat.
   - Semua komponen UI dan styling wajib menggunakan design tokens yang didefinisikan di `Design.md` (font stack offline CSS variable `--font-inter` dan `--font-jetbrains-mono` agar build & E2E berjalan tanpa ketergantungan jaringan eksternal).
   - Semua fitur dan batasan produk wajib mengacu pada `PRD.md`.

2. **Pemisahan Wilayah Kerja (Anti-Conflict)**:
   - **Frontend Agent** hanya boleh mengubah `src/app/(frontend)/**`, `src/components/**`, dan `src/hooks/**`.
   - **Backend/Database Agent** hanya boleh mengubah `src/app/api/**` dan `src/lib/db/**`.
   - **Core Engine Agent** hanya boleh mengubah `src/lib/sql/**`, `src/lib/layout/**`, dan `src/lib/ai/**`.
   - **Integration & CI/CD Agent** hanya boleh mengubah konfigurasi root, `drizzle/**`, `scripts/**`, `src/types/**`, `.github/workflows/**`, dan aturan arsitektur ini.
   - **Testing & Security Agent** hanya boleh mengubah `tests/**`.

3. **Standar Keamanan & Anti-IDOR (Wajib)**:
   - **Proteksi Rahasia Server**: `GEMINI_API_KEY` dan `NEXTAUTH_SECRET` hanya boleh diakses di runtime server (`nodejs`). Dilarang keras memakai prefix `NEXT_PUBLIC_` atau membocorkan detail error internal ke response client.
   - **Anti-IDOR Proyek Anonim (`editToken`)**: Proyek anonim (`userId === null`) menerbitkan capability token HMAC-SHA256 (`et1.<hmac>`) terikat `(project.id, project.slug)` saat `POST /api/projects` (dikirim via body `editToken` dan cookie `HttpOnly; SameSite=Lax` `relatia_edit_tokens`). Mutasi `PATCH` / `DELETE /api/projects/[slug]` wajib memverifikasi `X-Edit-Token` header / cookie / body secara constant-time (`timingSafeEqual`). Jangan pernah mengirim `editToken` di query string URL.
   - **Privasi Pemilik (`userId` Redaction)**: Payload `serializeProject()` pada response API dilarang menyertakan UUID `userId` pemilik. Gunakan boolean `canEdit` pada `GET /api/projects/[slug]` untuk menentukan hak edit di UI.
   - **Query & Migrasi Database**: Seluruh akses PostgreSQL wajib memakai Drizzle parameterized queries (tanpa `sql.raw` dari input user). Perubahan skema Drizzle wajib disinkronkan melalui `npm run db:generate` dan diverifikasi dengan `npm run db:check`.

4. **Tech Stack Terkunci**:
   - Next.js 15 (App Router, TypeScript), Tailwind CSS, PostgreSQL + Drizzle ORM (`drizzle-kit` + `scripts/migrate.ts`), NextAuth v4, React Flow (`@xyflow/react`) + `dagre`, dan Gemini API (`@google/genai`).
   - Dialek SQL hanya PostgreSQL DDL.
