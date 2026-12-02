---
version: 1
slug: "website-index-html"
primary_target: "website/index.html"
related_targets: ["website/assets/style.css","website/assets/app.js"]
---

## Scope

Whole EduFund DW dashboard (`website/index.html`, `assets/style.css`, `assets/app.js`, `assets/olap.js`). Mode: Operate. Audience: pimpinan kampus (simulated) reading reports on laptop/projector; lecturer and group as secondary. All content, pages, IDs and behaviour stay; static HTML/CSS/JS.

## Direction contract

THESIS: Every warehouse report is issued like an official campus notice: numbered, letterheaded, status-stamped. Refuses the grey SaaS admin template (grey sidebar, identical white KPI cards, blue accent).

OWN-WORLD: Painted notice-board green (#1f4d3f family) owns the nav rail and the letterhead band; HVS-white work sheets on a faint green-grey ground; ink near-black; stamp vermilion for DITOLAK / alerts, confirmation green for DITERIMA, pin colours for the three DWs (DW1 board green-teal, DW2 pin amber, DW3 pin blue). Workhorse sans (Archivo) with Archivo Narrow for labels and document numbers; JetBrains Mono only for SQL. Squared corners (2-4px), 1px rules, no soft shadows.

STORY: Leadership opens a report, reads the letterhead (which DW, number, date of ETL), sees the headline figures, reads the numbered table and charts, then the stamped findings; the SQL sits one click below every figure.

FIRST VIEWPORT: Green rail left (brand, numbered report index, theme toggle). Main column: letterhead band with document number "Laporan DW-1 / 2026", title, grain sentence, ETL date on the right. Below, a 4-column headline-figure strip set in large tabular numerals divided by rules, then Tabel 1 (7 cols) beside Temuan (5 cols), then Grafik 1.1 / 1.2.

FORM: Papan Pengumuman Kampus, position 4 of my ordered list; seed key 14ba1977. Signature move: the letterhead number + stamp marks (status pills rendered as rotated rubber stamps for decisions, findings tagged with a stamp). Raises: stable numbering of every report/table/chart; one 12-col grid; shared axis scales for compared charts; status recolours rows without moving columns.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
