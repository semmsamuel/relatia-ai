# Design.md — Design System & Tokens (Relatia AI)

Mengacu pada prinsip **Developer-Grade Dark Studio** (terinspirasi dari Linear, Supabase Studio, dan Raycast) untuk menghindari tampilan generik.

## 1. Palet Warna (Color Tokens)
- **Background & Surface**:
  - `--bg-canvas`: `#0B0D11` (Latar utama kanvas ERD dengan dot-grid halus `#1E232D`)
  - `--bg-panel`: `#12151C` (Sidebar AI, SQL Preview, dan Inspector)
  - `--bg-surface`: `#181C25` (Kartu tabel ERD & modal)
  - `--bg-surface-hover`: `#1F2430`
- **Border**:
  - `--border-subtle`: `#262B36`
  - `--border-focus`: `#3B82F6`
- **Brand & Accent**:
  - `--accent-primary`: `#3B82F6` (Electric Blue — tombol utama, edge aktif)
  - `--accent-ai`: `#8B5CF6` (Violet — indikator AI Schema Generator)
  - `--accent-pk`: `#F59E0B` (Amber — badge Primary Key)
  - `--accent-fk`: `#10B981` (Emerald — badge Foreign Key & relasi)
- **Text**:
  - `--text-primary`: `#F3F4F6`
  - `--text-secondary`: `#9CA3AF`
  - `--text-muted`: `#6B7280`

## 2. Tipografi (Typography)
- **UI Font**: `Inter`, `system-ui`, `sans-serif`
- **Code / SQL / Column Types**: `JetBrains Mono`, `monospace`
- **Scale**:
  - Panel Title: `14px` (`font-semibold`, `tracking-tight`)
  - Table Node Header: `13px` (`font-semibold`, `font-mono`)
  - Column Name & Type: `12px` (`font-mono`)
  - Helper / Badge: `11px` (`font-medium`)

## 3. Spacing & Radius
- **Spacing Scale**: `4px` base (`4, 8, 12, 16, 24, 32`)
- **Border Radius**:
  - Panel / Modal: `10px` (`rounded-xl`)
  - Table Node Card: `8px` (`rounded-lg`)
  - Button / Input / Badge: `6px` (`rounded-md`)

## 4. Komponen Dasar
1. **`TableNode` (React Flow)**: Header berwarna `#1F2430` dengan ikon tabel + nama tabel; daftar kolom menampilkan ikon `PK` (amber) / `FK` (emerald), nama kolom, dan tipe data rata kanan (`text-muted`).
2. **`AIGeneratorPanel`**: Floating atau docked sidebar kiri dengan input prompt, tombol generate beraksen `--accent-ai`, dan riwayat prompt singkat.
3. **`SQLPreviewPanel`**: Drawer/panel kanan dengan syntax highlighting PostgreSQL DDL, tombol `Copy SQL`, dan `Download .sql`.
4. **`Toolbar`**: Floating top-center bar untuk `Add Table`, `Auto Layout`, `Import SQL`, `Export SQL`, dan `Share/Save`.
