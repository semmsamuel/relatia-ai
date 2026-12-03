# PRD: Relatia AI — Interactive SQL & Database Schema Visualizer

## 1. Ringkasan Produk
**Relatia AI** adalah aplikasi web interaktif untuk merancang, memvisualisasikan, dan menghasilkan skema database PostgreSQL menggunakan kanvas ERD interaktif dan AI Schema Generator (Gemini API).

## 2. Tech Stack Terkunci
- **Framework**: Next.js (App Router, TypeScript)
- **Styling**: Tailwind CSS
- **Database & ORM**: PostgreSQL + Drizzle ORM
- **Auth**: Hybrid — Workspace anonim instan (session/local + shareable URL) & opsional Login (Auth.js / NextAuth) untuk menyimpan dan mengelola proyek di PostgreSQL
- **ERD Canvas**: React Flow (`@xyflow/react`) + `dagre` auto-layout
- **AI Engine**: Gemini API langsung (`@google/genai`)
- **SQL Dialect**: PostgreSQL DDL (Import & Export)

## 3. Fitur Wajib (MVP v1)
1. **Interactive ERD Canvas**:
   - Tambah, edit, hapus tabel dan kolom (nama, tipe data PostgreSQL, `PK`, `FK`, `UNIQUE`, `NOT NULL`, `DEFAULT`).
   - Relasi visual `1:1`, `1:N`, `N:M` antar tabel.
   - Drag-and-drop node tabel, zoom/pan, minimap, dan auto-layout (`dagre`).
2. **AI Schema Generator (Gemini API)**:
   - Input prompt bahasa natural (contoh: *"Buatkan skema e-commerce dengan tabel users, products, orders, dan order_items"*).
   - Output JSON terstruktur yang langsung dirender ke kanvas ERD.
   - Mode iteratif: user bisa meminta AI menambah/mengubah tabel pada skema yang sedang aktif.
3. **PostgreSQL DDL Import & Export**:
   - **Export**: Menghasilkan skema SQL PostgreSQL (`CREATE TABLE`, `PRIMARY KEY`, `FOREIGN KEY`, `CONSTRAINT`, `INDEX`) siap pakai + tombol Copy & Download `.sql`.
   - **Import**: Paste DDL PostgreSQL untuk di-parse menjadi node & edge di kanvas ERD.
4. **Workspace & Persistence**:
   - Workspace anonim instan tanpa login.
   - Opsional login untuk menyimpan daftar proyek ke PostgreSQL dan membuat shareable read-only/editable link.

## 4. Alur Pengguna Utama
1. User membuka aplikasi → langsung masuk ke kanvas ERD (workspace anonim).
2. User mengetik prompt di panel AI Generator **atau** menambah tabel manual / import SQL PostgreSQL.
3. Kanvas ERD menampilkan tabel & relasi; user mengatur posisi atau klik Auto-Layout.
4. User mengekspor hasil ke PostgreSQL DDL (`.sql`) atau menyimpan/membagikan proyek.

## 5. Arsitektur Struktur Folder (Pemisahan Ketat Wilayah Kerja)
Untuk mencegah *file conflict* saat pengembangan paralel oleh beberapa agent:

```text
relatia-ai/
├── src/
│   ├── app/                      # Next.js App Router
│   │   ├── (frontend)/           # [FRONTEND] Halaman UI, layout, globals.css
│   │   └── api/                  # [BACKEND] Route Handlers (/api/projects, /api/ai/generate, /api/auth)
│   ├── components/               # [FRONTEND] Komponen UI & React Flow Canvas
│   │   ├── canvas/               # [FRONTEND] ERDNode, ERDEdge, FlowCanvas, Minimap
│   │   ├── panels/               # [FRONTEND] AIGeneratorPanel, SQLPreviewPanel, TableEditorModal
│   │   └── ui/                   # [FRONTEND] Komponen dasar sesuai Design.md
│   ├── hooks/                    # [FRONTEND] Custom React hooks (useSchemaStore, useAutoLayout)
│   ├── lib/
│   │   ├── db/                   # [BACKEND] Drizzle client, schema.ts, migrations
│   │   ├── ai/                   # [BACKEND] Gemini API client & prompt templates
│   │   └── sql/                  # [SHARED] PostgreSQL DDL parser & generator
│   └── types/                    # [SHARED] Kontrak tipe TypeScript (SchemaGraph, TableNode, Edge)
├── tests/
│   ├── unit/                     # [TESTING] Unit test (DDL parser/generator, utils)
│   ├── integration/              # [TESTING] API route & Drizzle DB tests
│   └── e2e/                      # [TESTING] Playwright E2E tests
├── PRD.md/                       # Dokumen spesifikasi produk
├── API_SPEC.md                   # Kontrak API & skema PostgreSQL
└── Design.md/                    # Design tokens & panduan UI
```
