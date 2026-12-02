# Website Data Warehouse EduFund

Dashboard untuk tiga data warehouse EduFund (DW 1 Pencairan, DW 2 Pendaftaran, DW 3 Penilaian).

## Cara membuka

Dobel-klik `index.html`, atau jalankan server lokal dari folder ini:

```
python -m http.server 8765
```

lalu buka http://localhost:8765. Butuh internet untuk memuat sql.js, Chart.js, dan font dari CDN.

## Isi halaman

| Halaman | Isi (bagian di dokumen Word) |
|---|---|
| Beranda | KPI, tiga DW, aktivitas bulanan, dana dijanjikan vs dicairkan |
| Mengapa Data Warehouse | Bagian 2.1–2.3, 2.5, 8 |
| Skema & Dimensi | Fact constellation + star schema interaktif, dimensi bersama, desain fakta, DDL |
| Proses ETL | Urutan transformasi Pentaho, aturan transformasi, `meta_etl` |
| DW 1 / DW 2 / DW 3 | Tabel 1–4, grafik, temuan (dihitung otomatis dari data) |
| OLAP Explorer | Roll-up, drill-down, slice, dice, pivot, drill-across (Bagian 7) |
| SQL Console | Query SELECT bebas ke DW + telusuri semua tabel |

## Memperbarui data

Data diambil dari `../edufund_oltp_dump.sql`. Jika dump berubah, jalankan:

```
python etl/build_dw.py
```

Skrip ini meniru job Pentaho kelompok (filter QA, value mapper, kelompok IPK/penghasilan,
lookup surrogate key, measure 1/0), lalu menghasilkan `dw_edufund.sqlite` dan
`data/dw_edufund.js` yang dibaca website. Hasilnya sama dengan README Pentaho:
75 mahasiswa, 25 program, 256 pendaftaran (68 diterima, 114 ditolak, 5 dibatalkan, 69 diproses),
dana dijanjikan Rp 429.500.000.
