# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/vanilla JS (no framework, no build step), confirmed by the user. Chart.js 4.4.1 and sql.js 1.10.3 from cdnjs; Google Fonts. Deployed to Vercel from `website/` (https://edufund-dw.vercel.app).

## Users

Primary (confirmed, simulated scenario): campus leadership (pimpinan kampus) reading scholarship reports — how much money was disbursed, to whom, from which funder, how selection went, and whether reviewers are consistent. They read on a laptop or a projected screen in a meeting.

Secondary (from the project context): the course lecturer assessing the group's data warehouse work (design, ETL, OLAP), and group members checking numbers.

## Product Purpose

A dashboard over the EduFund data warehouse (`dw_edufund`): three fact tables (pencairan dana, pendaftaran beasiswa, penilaian reviewer) sharing five conformed dimensions. It turns the OLTP scholarship system's data into answers leadership cannot get from the operational app: totals per quarter, funder and faculty; acceptance rates and targeting; reviewer score consistency. Success: a reader understands each report and its finding without needing the SQL, and can still verify the SQL when they want to.

## Positioning

Every number on the page is computed live in the browser by SQL against the real warehouse file (SQLite via sql.js), and every filter and drill-down re-runs that query. Nothing is a static screenshot or hand-typed figure.

## Operating Context

University course project (Basis Data, UAS) for the EduFund scholarship app (Laravel, MySQL `bursary_db`). ETL built in Pentaho PDI (`pentaho_dw_edufund/`), mirrored by `website/etl/build_dw.py`, which regenerates `website/dw_edufund.sqlite` and `website/data/dw_edufund.js`. Companion Word document: `Tugas_Lanjutan_UTS_Data_Warehouse_EduFund.docx` (pages map to its sections).

## Capabilities and Constraints

- Executive dashboard only (decided 2026-12-01): Ringkasan, Pencairan Dana (DW 1), Pendaftaran (DW 2), Penilaian Reviewer (DW 3). Explanatory pages (Mengapa DW, Skema, ETL), OLAP Explorer, SQL Console, findings text and the group table were removed on request.
- Global filters (slice/dice): periode (kuartal or semester akademik), fakultas, sumber dana, jenis beasiswa. Drill-down by clicking a bar, roll-up via breadcrumb.
- No SQL shown in the UI. Light theme only. Indonesian copy.
- Read-only; needs internet for CDN scripts and fonts.

## Brand Commitments

Name "EduFund". Visual system follows the OLTP app's design system (github.com/auliamnaufal/scholarship-management, app "Bursary"): its logo (graduation cap + coin), Inter / Plus Jakarta Sans, Tailwind slate neutrals with the institutional indigo scale (#223e9c), rounded-xl cards with shadow-soft + ring, icon stat cards, dark slate-900 to indigo-950 sidebar with amber active marker, uppercase data-table headers. Core tokens and components only, no floating/blob decoration.

## Evidence on Hand

Real warehouse data for 2026: 126 pencairan (Rp 253,6 jt, 49 penerima), 256 pendaftaran (68 diterima), 243 penilaian by 12 reviewers, 75 mahasiswa, 25 program, 4 faculties. Group members listed on Beranda (only one NIM known). No testimonials, users, or metrics beyond the warehouse data; do not invent any.

## Product Principles

1. Decision first: each view answers one leadership question (fund absorption, selection backlog, equity, reviewer consistency); no explanatory prose.
2. Every figure traces to the warehouse; never hard-code a statistic.
3. Readable from the back of a meeting room: large, calm, high-contrast figures on wide screens, still usable on a phone.
4. Teach the data-warehouse concepts through the real data, not through decoration.
