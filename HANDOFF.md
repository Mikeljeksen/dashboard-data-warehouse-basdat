# Handoff: EduFund Data Warehouse dashboard

Continue work on my EduFund data-warehouse dashboard (Basis Data UAS project).
Reply in the language I write in (usually Indonesian).

## Where things are
- Project folder: `C:\Users\HP\OneDrive\Documents\Kuliah\Semester 5\Basis Data\UAS`
- Website (static HTML/CSS/vanilla JS, no build step): `website/`
  - `index.html` (shell + 4 pages), `assets/style.css`, `assets/app.js`, `favicon.svg`
  - Data: `data/dw_edufund.js` (base64 SQLite, loaded in-browser with sql.js 1.10.3 + Chart.js 4.4.1 from cdnjs)
  - ETL mirror: `etl/build_dw.py` regenerates `dw_edufund.sqlite` + `data/dw_edufund.js` from `../edufund_oltp_dump.sql`
- Product notes: `PRODUCT.md` (scope, users, brand commitments). Read it first.
- Live site: https://edufund-dw.vercel.app (Vercel project `edufund-dw`, linked in `website/.vercel`)
- DW database copies: `dw_edufund.sqlite`, `dw_edufund_dump.sql` (project root)
- Pentaho: all dim/fact transformations + master job in `pentaho_dw_edufund/` (PDI 9.4 at `C:\pentaho`)
- Oldest backup of the site: `website_backup_sebelum_redesign/`

## Current state (decided with me, deployed 2026-12-01)
- Purpose: executive OLAP dashboard for leadership decisions; also demoed to our lecturer.
- Pages: Ringkasan, Pencairan Dana (DW 1), Pendaftaran (DW 2), Penilaian Reviewer (DW 3). Hash routing (#ringkasan, #pencairan, #pendaftaran, #penilaian).
- Removed on purpose, do NOT bring back: Mengapa DW, Skema & Dimensi, Proses ETL, OLAP Explorer, SQL Console, "Temuan" findings text, SQL blocks, group-member table, dark mode, explanatory prose.
- Global filters (slice/dice): Periode (kuartal or semester akademik), Fakultas, Sumber dana, Jenis beasiswa; reset button.
- OLAP: click a bar in each page's main chart to drill down (kuartal→bulan, fakultas→program studi, sumber dana/jenis→program); breadcrumb rolls up.
- Ringkasan panels: serapan dana per sumber dana (DW1 vs DW2 drill-across), antrean seleksi per kuartal, pemerataan per fakultas, reviewer perlu kalibrasi (±5 points from average).
- Design system: follows https://github.com/auliamnaufal/scholarship-management (app "Bursary") core tokens/components only: its logo, Inter + Plus Jakarta Sans, Tailwind slate + institutional indigo (#223e9c), rounded-xl cards with shadow-soft + ring, icon stat cards, dark slate-900→indigo-950 sidebar with amber active marker, uppercase data-table headers. Name stays "EduFund". Indonesian copy. No floating/blob animations.

## Data facts (2026)
126 pencairan (Rp 253,6 jt, 49 penerima), 256 pendaftaran (68 diterima, 69 masih diproses), 243 penilaian by 12 reviewers, 75 mahasiswa, 25 program, 4 fakultas. Faculty columns are derived from `dim_mahasiswa`, never hard-coded.

## How to run / deploy on this machine
- Preview: use the browser preview config `edufund-dw` in `.claude/launch.json` (python http.server on port 8765 serving `website/`). Starting a server via plain Bash was blocked before.
- Bump the `?v=N` query on the CSS/JS links in `index.html` after edits (browser caching).
- Deploy from `website/`: `vercel.cmd deploy --prod --yes` (use `vercel.cmd`; PowerShell blocks `vercel.ps1`). Already logged in. `.vercelignore` excludes `etl/`, `*.sqlite`, `README.md`, `.env*`.

## Open items (not done)
1. No independent design review was run on the current Bursary-style dashboard.
2. Pentaho: `pentaho_dw_edufund/01_ddl_dw_edufund.sql` does not create `dim_reviewer` and `fact_penilaian`; XAMPP MySQL was not running, so `job_dw_edufund.kjb` has never been executed end to end.
3. `website/README.md` still describes the old pages; update it if needed.

Start by reading `PRODUCT.md` and `website/assets/app.js`, then ask me what I want to do next.
