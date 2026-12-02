-- ---------- Dimensi bersama ----------
-- Dimensi waktu: hierarki tanggal -> bulan -> kuartal -> semester -> tahun
CREATE TABLE dim_waktu (
    waktu_key          INTEGER PRIMARY KEY,      -- yyyymmdd, mis. 20260918
    tanggal            DATE    NOT NULL UNIQUE,
    hari               TEXT    NOT NULL,
    bulan              INTEGER NOT NULL,
    nama_bulan         TEXT    NOT NULL,
    kuartal            TEXT    NOT NULL,         -- 'Q1'..'Q4'
    semester_akademik  TEXT    NOT NULL,         -- mis. 'Genap 2025/2026'
    tahun              INTEGER NOT NULL
);
-- Dimensi mahasiswa: hierarki fakultas -> program studi -> mahasiswa
CREATE TABLE dim_mahasiswa (
    mahasiswa_key         INTEGER PRIMARY KEY,   -- surrogate key
    nim                   TEXT    NOT NULL UNIQUE, -- natural key dari OLTP
    nama                  TEXT    NOT NULL,
    fakultas              TEXT    NOT NULL,
    program_studi         TEXT,
    angkatan              INTEGER,
    kelompok_ipk          TEXT,                  -- '< 3,00' | '3,00 - 3,49' | '>= 3,50'
    kelompok_penghasilan  TEXT                   -- '< Rp 5 jt' | 'Rp 5 - 10 jt' | '> Rp 10 jt'
);
-- Dimensi program: hierarki sumber dana -> jenis -> program
CREATE TABLE dim_program (
    program_key        INTEGER PRIMARY KEY,
    program_id_sumber  INTEGER NOT NULL UNIQUE,  -- programs.id di OLTP
    nama_program       TEXT    NOT NULL,
    jenis              TEXT    NOT NULL,         -- 'Berbasis kebutuhan' | 'Berbasis prestasi'
    sumber_dana        TEXT    NOT NULL,
    koordinator        TEXT,
    anggaran           NUMERIC,
    kuota              INTEGER,
    dana_per_penerima  NUMERIC
);
-- Dimensi status akhir pendaftaran (dipakai DW 2 dan DW 3)
CREATE TABLE dim_status (
    status_key   INTEGER PRIMARY KEY,
    kode         TEXT NOT NULL UNIQUE,           -- kode di OLTP: approved, rejected, ...
    nama_status  TEXT NOT NULL,                  -- 'Diterima', 'Ditolak', ...
    kategori     TEXT NOT NULL                   -- 'Sudah diputuskan' | 'Masih diproses' | 'Dibatalkan'
);
-- Dimensi reviewer (dipakai DW 3)
CREATE TABLE dim_reviewer (
    reviewer_key  INTEGER PRIMARY KEY,
    user_id       INTEGER NOT NULL UNIQUE,       -- users.id di OLTP
    nama          TEXT    NOT NULL,
    peran         TEXT    NOT NULL               -- 'Reviewer' | 'Koordinator' | 'Reviewer & Koordinator'
);
-- ---------- DW 1: pencairan dana ----------
CREATE TABLE fact_pencairan (
    pencairan_key     INTEGER PRIMARY KEY,
    waktu_key         INTEGER NOT NULL REFERENCES dim_waktu(waktu_key),
    mahasiswa_key     INTEGER NOT NULL REFERENCES dim_mahasiswa(mahasiswa_key),
    program_key       INTEGER NOT NULL REFERENCES dim_program(program_key),
    sumber_data       TEXT    NOT NULL,          -- asal baris
    no_referensi      TEXT    NOT NULL,          -- degenerate dimension
    jumlah_dana       NUMERIC NOT NULL,          -- measure (aditif)
    jumlah_transaksi  INTEGER NOT NULL DEFAULT 1 -- measure (aditif)
);
CREATE INDEX ix_cair_waktu     ON fact_pencairan(waktu_key);
CREATE INDEX ix_cair_mahasiswa ON fact_pencairan(mahasiswa_key);
CREATE INDEX ix_cair_program   ON fact_pencairan(program_key);
-- ---------- DW 2: pendaftaran beasiswa ----------
CREATE TABLE fact_pendaftaran (
    pendaftaran_key     INTEGER PRIMARY KEY,
    waktu_key           INTEGER NOT NULL REFERENCES dim_waktu(waktu_key),  -- tanggal daftar
    mahasiswa_key       INTEGER NOT NULL REFERENCES dim_mahasiswa(mahasiswa_key),
    program_key         INTEGER NOT NULL REFERENCES dim_program(program_key),
    status_key          INTEGER NOT NULL REFERENCES dim_status(status_key),
    sumber_data         TEXT    NOT NULL,
    no_referensi        TEXT    NOT NULL,        -- degenerate dimension
    semester_studi      INTEGER,                 -- semester mahasiswa saat mendaftar
    jumlah_pendaftaran  INTEGER NOT NULL DEFAULT 1,  -- measure (aditif)
    jumlah_diterima     INTEGER NOT NULL,        -- 1/0, measure (aditif)
    jumlah_ditolak      INTEGER NOT NULL,        -- 1/0, measure (aditif)
    jumlah_dibatalkan   INTEGER NOT NULL,        -- 1/0, measure (aditif)
    dana_dijanjikan     NUMERIC NOT NULL         -- measure (aditif), 0 jika tidak diterima
);
CREATE INDEX ix_daftar_waktu     ON fact_pendaftaran(waktu_key);
CREATE INDEX ix_daftar_mahasiswa ON fact_pendaftaran(mahasiswa_key);
CREATE INDEX ix_daftar_program   ON fact_pendaftaran(program_key);
CREATE INDEX ix_daftar_status    ON fact_pendaftaran(status_key);
-- ---------- DW 3: penilaian reviewer ----------
CREATE TABLE fact_penilaian (
    penilaian_key     INTEGER PRIMARY KEY,
    waktu_key         INTEGER NOT NULL REFERENCES dim_waktu(waktu_key),   -- tanggal menilai
    reviewer_key      INTEGER NOT NULL REFERENCES dim_reviewer(reviewer_key),
    mahasiswa_key     INTEGER NOT NULL REFERENCES dim_mahasiswa(mahasiswa_key),
    program_key       INTEGER NOT NULL REFERENCES dim_program(program_key),
    status_key        INTEGER NOT NULL REFERENCES dim_status(status_key), -- keputusan akhir
    sumber_data       TEXT    NOT NULL,
    no_referensi      TEXT    NOT NULL,
    skor              INTEGER NOT NULL,          -- measure (0-100)
    jumlah_penilaian  INTEGER NOT NULL DEFAULT 1 -- measure (aditif)
    -- rata-rata skor TIDAK disimpan: rata-rata tidak bisa dijumlahkan antar baris,
    -- jadi selalu dihitung SUM(skor) / SUM(jumlah_penilaian) pada saat query.
);
CREATE INDEX ix_nilai_waktu    ON fact_penilaian(waktu_key);
CREATE INDEX ix_nilai_reviewer ON fact_penilaian(reviewer_key);
CREATE INDEX ix_nilai_program  ON fact_penilaian(program_key);
CREATE INDEX ix_nilai_status   ON fact_penilaian(status_key);
-- ---------- Summary data & metadata ----------
CREATE TABLE agg_pencairan_kuartal (
    tahun            INTEGER NOT NULL,
    kuartal          TEXT    NOT NULL,
    sumber_dana      TEXT    NOT NULL,
    fakultas         TEXT    NOT NULL,
    total_dana       NUMERIC NOT NULL,
    jumlah_transaksi INTEGER NOT NULL,
    jumlah_penerima  INTEGER NOT NULL,
    PRIMARY KEY (tahun, kuartal, sumber_dana, fakultas)
);
CREATE TABLE meta_etl (
    id            INTEGER PRIMARY KEY,
    waktu_proses  TEXT NOT NULL,
    sumber        TEXT NOT NULL,
    tabel_tujuan  TEXT NOT NULL,
    baris_dibaca  INTEGER NOT NULL,
    baris_dimuat  INTEGER NOT NULL,
    baris_ditolak INTEGER NOT NULL,
    catatan       TEXT
);
