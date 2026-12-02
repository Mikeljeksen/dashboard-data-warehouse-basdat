-- =====================================================================
-- DDL DATA WAREHOUSE EduFund (MySQL / MariaDB XAMPP)
-- Bagian DW 2: Pendaftaran Beasiswa + dimensi bersama.
-- Jalankan SEKALI di phpMyAdmin (tab SQL) sebelum menjalankan Pentaho.
-- Aman dijalankan ulang (IF NOT EXISTS), tidak menghapus tabel DW 1 / DW 3.
-- =====================================================================
CREATE DATABASE IF NOT EXISTS dw_edufund CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE dw_edufund;

-- ---------- Dimensi bersama ----------

-- Dimensi waktu: tanggal -> bulan -> kuartal -> tahun; tanggal -> semester
CREATE TABLE IF NOT EXISTS dim_waktu (
    waktu_key          INT          NOT NULL PRIMARY KEY,   -- yyyymmdd, mis. 20260918
    tanggal            DATE         NOT NULL UNIQUE,
    hari               VARCHAR(10)  NOT NULL,
    bulan              TINYINT      NOT NULL,
    nama_bulan         VARCHAR(12)  NOT NULL,
    kuartal            CHAR(2)      NOT NULL,               -- 'Q1'..'Q4'
    semester_akademik  VARCHAR(20)  NOT NULL,               -- mis. 'Genap 2025/2026'
    tahun              SMALLINT     NOT NULL
) ENGINE=InnoDB;

-- Dimensi mahasiswa: fakultas -> program studi -> mahasiswa
CREATE TABLE IF NOT EXISTS dim_mahasiswa (
    mahasiswa_key         INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,  -- surrogate key
    nim                   VARCHAR(20)  NOT NULL UNIQUE,                      -- natural key OLTP
    nama                  VARCHAR(100) NOT NULL,
    fakultas              VARCHAR(50)  NOT NULL,
    program_studi         VARCHAR(50),
    angkatan              SMALLINT,
    kelompok_ipk          VARCHAR(20),     -- '< 3,00' | '3,00 - 3,49' | '>= 3,50'
    kelompok_penghasilan  VARCHAR(20)      -- '< Rp 5 jt' | 'Rp 5 - 10 jt' | '> Rp 10 jt'
) ENGINE=InnoDB;

-- Dimensi program: sumber dana -> jenis -> program
CREATE TABLE IF NOT EXISTS dim_program (
    program_key        INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    program_id_sumber  INT           NOT NULL UNIQUE,      -- programs.id di OLTP
    nama_program       VARCHAR(100)  NOT NULL,
    jenis              VARCHAR(30)   NOT NULL,             -- 'Berbasis kebutuhan' | 'Berbasis prestasi'
    sumber_dana        VARCHAR(50)   NOT NULL,
    koordinator        VARCHAR(100),
    anggaran           DECIMAL(14,2),
    kuota              INT,
    dana_per_penerima  DECIMAL(14,2)
) ENGINE=InnoDB;

-- Dimensi status akhir pendaftaran (dipakai DW 2 dan DW 3)
CREATE TABLE IF NOT EXISTS dim_status (
    status_key   INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
    kode         VARCHAR(20)  NOT NULL UNIQUE,     -- approved, rejected, ...
    nama_status  VARCHAR(30)  NOT NULL,            -- 'Diterima', 'Ditolak', ...
    kategori     VARCHAR(30)  NOT NULL             -- 'Sudah diputuskan' | 'Masih diproses' | 'Dibatalkan'
) ENGINE=InnoDB;

-- ---------- DW 2: fakta pendaftaran beasiswa ----------
-- Grain: satu baris = satu pendaftaran seorang mahasiswa ke satu program (tanggal daftar).
CREATE TABLE IF NOT EXISTS fact_pendaftaran (
    pendaftaran_key     INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    waktu_key           INT           NOT NULL,
    mahasiswa_key       INT           NOT NULL,
    program_key         INT           NOT NULL,
    status_key          INT           NOT NULL,
    sumber_data         VARCHAR(30)   NOT NULL,          -- 'EduFund (OLTP)'
    no_referensi        VARCHAR(20)   NOT NULL,          -- degenerate dimension: APP-..
    semester_studi      TINYINT,                         -- semester mahasiswa saat mendaftar
    jumlah_pendaftaran  INT           NOT NULL DEFAULT 1,
    jumlah_diterima     INT           NOT NULL,          -- 1/0
    jumlah_ditolak      INT           NOT NULL,          -- 1/0
    jumlah_dibatalkan   INT           NOT NULL,          -- 1/0
    dana_dijanjikan     DECIMAL(14,2) NOT NULL,          -- 0 jika tidak diterima
    INDEX ix_daftar_waktu (waktu_key),
    INDEX ix_daftar_mahasiswa (mahasiswa_key),
    INDEX ix_daftar_program (program_key),
    INDEX ix_daftar_status (status_key),
    CONSTRAINT fk_daftar_waktu     FOREIGN KEY (waktu_key)     REFERENCES dim_waktu(waktu_key),
    CONSTRAINT fk_daftar_mahasiswa FOREIGN KEY (mahasiswa_key) REFERENCES dim_mahasiswa(mahasiswa_key),
    CONSTRAINT fk_daftar_program   FOREIGN KEY (program_key)   REFERENCES dim_program(program_key),
    CONSTRAINT fk_daftar_status    FOREIGN KEY (status_key)    REFERENCES dim_status(status_key)
) ENGINE=InnoDB;
