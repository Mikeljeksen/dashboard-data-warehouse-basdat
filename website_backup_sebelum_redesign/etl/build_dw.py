"""
Bangun Data Warehouse EduFund untuk website.

Alur (meniru job Pentaho kelompok):
  1. Extract : baca edufund_oltp_dump.sql (MySQL, database bursary_db) -> oltp.sqlite
  2. Transform + Load : dim_status, dim_waktu, dim_mahasiswa, dim_program, dim_reviewer,
                        lalu fact_pencairan (DW 1), fact_pendaftaran (DW 2), fact_penilaian (DW 3)
  3. Summary & metadata : agg_pencairan_kuartal dan meta_etl
  4. Ekspor : dw_edufund.sqlite + data/dw_edufund.js (base64) supaya website bisa
              dibuka langsung tanpa server.

Jalankan:  python etl/build_dw.py   (dari folder website)
"""
import base64
import datetime as dt
import os
import re
import sqlite3

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.dirname(HERE)
DUMP = os.path.join(os.path.dirname(WEB), "edufund_oltp_dump.sql")
OLTP_DB = os.path.join(HERE, "oltp.sqlite")
DW_DB = os.path.join(WEB, "dw_edufund.sqlite")
DW_JS = os.path.join(WEB, "data", "dw_edufund.js")

NOW = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


# ---------------------------------------------------------------- 1. EXTRACT
def parse_values(s):
    """Pecah 'VALUES (..),(..);' MySQL menjadi list of tuple Python."""
    rows, row, i, n = [], None, 0, len(s)
    while i < n:
        c = s[i]
        if c == "(" and row is None:
            row = []
            i += 1
        elif row is not None and c == "'":
            i += 1
            buf = []
            while True:
                ch = s[i]
                if ch == "\\":
                    nxt = s[i + 1]
                    buf.append({"n": "\n", "r": "\r", "t": "\t", "0": "\0"}.get(nxt, nxt))
                    i += 2
                elif ch == "'" and s[i + 1] == "'":
                    buf.append("'")
                    i += 2
                elif ch == "'":
                    i += 1
                    break
                else:
                    buf.append(ch)
                    i += 1
            row.append("".join(buf))
        elif row is not None and c == ")":
            rows.append(tuple(row))
            row = None
            i += 1
        elif row is not None and c not in ", \n":
            j = i
            while s[j] not in ",)":
                j += 1
            tok = s[i:j].strip()
            if tok == "NULL":
                row.append(None)
            else:
                row.append(float(tok) if "." in tok else int(tok))
            i = j
        else:
            i += 1
    return rows


def extract_dump():
    sql = open(DUMP, encoding="utf-8").read()
    if os.path.exists(OLTP_DB):
        os.remove(OLTP_DB)
    con = sqlite3.connect(OLTP_DB)
    tables = {}
    for m in re.finditer(r"CREATE TABLE `(\w+)` \((.*?)\n\) ENGINE", sql, re.S):
        cols = re.findall(r"^\s+`(\w+)`", m.group(2), re.M)
        tables[m.group(1)] = cols
        con.execute(f'CREATE TABLE "{m.group(1)}" ({", ".join(chr(34)+c+chr(34) for c in cols)})')
    for m in re.finditer(r"^INSERT INTO `(\w+)` VALUES (.*);$", sql, re.M):
        t = m.group(1)
        rows = parse_values(m.group(2))
        ph = ",".join("?" * len(tables[t]))
        con.executemany(f'INSERT INTO "{t}" VALUES ({ph})', rows)
    con.commit()
    return con


# -------------------------------------------------------------- 2. TRANSFORM
FAKULTAS = {
    "Fakultas Ekonomi dan Bisnis": "Fakultas Ekonomi dan Bisnis", "Ekonomi & Bisnis": "Fakultas Ekonomi dan Bisnis",
    "Ekonomi dan Bisnis": "Fakultas Ekonomi dan Bisnis", "FEB": "Fakultas Ekonomi dan Bisnis",
    "Fakultas Ilmu Komputer": "Fakultas Ilmu Komputer", "Ilmu Komputer": "Fakultas Ilmu Komputer", "FIK": "Fakultas Ilmu Komputer",
    "Fakultas Kedokteran": "Fakultas Kedokteran", "Kedokteran": "Fakultas Kedokteran", "FK": "Fakultas Kedokteran",
    "Fakultas Teknik": "Fakultas Teknik", "Teknik": "Fakultas Teknik", "FT": "Fakultas Teknik",
}
JENIS = {"need_based": "Berbasis kebutuhan", "merit_based": "Berbasis prestasi"}
STATUS = [
    ("submitted", "Diajukan", "Masih diproses"),
    ("under_review", "Sedang direview", "Masih diproses"),
    ("approved", "Diterima", "Sudah diputuskan"),
    ("rejected", "Ditolak", "Sudah diputuskan"),
    ("cancelled", "Dibatalkan", "Dibatalkan"),
]
HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli",
         "Agustus", "September", "Oktober", "November", "Desember"]


def kelompok_ipk(v):
    if v is None:
        return "Tidak diketahui"
    return "< 3,00" if v < 3.0 else ("3,00 - 3,49" if v < 3.5 else ">= 3,50")


def kelompok_penghasilan(v):
    if v is None:
        return "Tidak diketahui"
    return "< Rp 5 jt" if v < 5_000_000 else ("Rp 5 - 10 jt" if v <= 10_000_000 else "> Rp 10 jt")


def semester_akademik(d):
    if d.month >= 8:
        return f"Ganjil {d.year}/{d.year + 1}"
    if d.month == 1:
        return f"Ganjil {d.year - 1}/{d.year}"
    return f"Genap {d.year - 1}/{d.year}"


def build_dw(oltp):
    if os.path.exists(DW_DB):
        os.remove(DW_DB)
    dw = sqlite3.connect(DW_DB)
    dw.executescript(open(os.path.join(HERE, "schema.sql"), encoding="utf-8").read())
    meta = []

    def log(sumber, tabel, dibaca, dimuat, catatan=""):
        meta.append((NOW, sumber, tabel, dibaca, dimuat, dibaca - dimuat, catatan))

    # dim_status (Data Grid)
    dw.executemany("INSERT INTO dim_status(kode,nama_status,kategori) VALUES (?,?,?)", STATUS)
    log("Data Grid status OLTP", "dim_status", 5, 5, "kode diterjemahkan ke Bahasa Indonesia")

    # dim_waktu (kalender 2026, Generate Rows)
    d = dt.date(2026, 1, 1)
    rows = []
    while d.year == 2026:
        rows.append((int(d.strftime("%Y%m%d")), d.isoformat(), HARI[d.weekday()], d.month, BULAN[d.month - 1],
                     f"Q{(d.month - 1) // 3 + 1}", semester_akademik(d), d.year))
        d += dt.timedelta(days=1)
    dw.executemany("INSERT INTO dim_waktu VALUES (?,?,?,?,?,?,?,?)", rows)
    log("Generate Rows (kalender 2026)", "dim_waktu", len(rows), len(rows), "1 Jan - 31 Des 2026")

    # dim_mahasiswa
    src = oltp.execute("""SELECT s.nim, u.name, s.faculty, s.study_program, s.year_enrolled, s.gpa, s.family_income
                          FROM student_profiles s JOIN users u ON u.id = s.user_id ORDER BY s.id""").fetchall()
    ok = [(nim, nama, FAKULTAS.get(fak, fak), prodi, int(th), kelompok_ipk(gpa), kelompok_penghasilan(inc))
          for nim, nama, fak, prodi, th, gpa, inc in src if not str(nim).startswith("QA")]
    dw.executemany("""INSERT INTO dim_mahasiswa(nim,nama,fakultas,program_studi,angkatan,kelompok_ipk,kelompok_penghasilan)
                      VALUES (?,?,?,?,?,?,?)""", ok)
    log("OLTP student_profiles + users", "dim_mahasiswa", len(src), len(ok), "buang akun uji QA; fakultas dibakukan")

    # dim_program
    src = oltp.execute("""SELECT p.id, p.name, p.type, p.funding_source, u.name, p.budget, p.quota,
                                 ROUND(p.budget * 1.0 / p.quota, 2)
                          FROM programs p LEFT JOIN users u ON u.id = p.coordinator_id ORDER BY p.id""").fetchall()
    ok = [(r[0], r[1], JENIS.get(r[2], r[2]), *r[3:]) for r in src if "Uji Coba QA" not in r[1]]
    dw.executemany("""INSERT INTO dim_program(program_id_sumber,nama_program,jenis,sumber_dana,koordinator,anggaran,kuota,dana_per_penerima)
                      VALUES (?,?,?,?,?,?,?,?)""", ok)
    log("OLTP programs + users", "dim_program", len(src), len(ok), "buang program uji QA; jenis diterjemahkan")

    # dim_reviewer: staf yang pernah menilai atau berperan reviewer/koordinator
    src = oltp.execute("""SELECT u.id, u.name,
                                 MAX(r.name = 'reviewer') AS is_rev, MAX(r.name = 'coordinator') AS is_coord
                          FROM users u
                          LEFT JOIN model_has_roles m ON m.model_id = u.id
                          LEFT JOIN roles r ON r.id = m.role_id
                          WHERE u.id IN (SELECT reviewer_id FROM reviews) OR r.name IN ('reviewer','coordinator')
                          GROUP BY u.id ORDER BY u.id""").fetchall()
    ok = []
    for uid, nama, rv, co in src:
        if "QA" in nama:
            continue
        peran = "Reviewer & Koordinator" if rv and co else ("Koordinator" if co else "Reviewer")
        ok.append((uid, nama, peran))
    dw.executemany("INSERT INTO dim_reviewer(user_id,nama,peran) VALUES (?,?,?)", ok)
    log("OLTP users + roles", "dim_reviewer", len(src), len(ok), "peran digabung; buang akun uji QA")

    key = lambda sql: dict(dw.execute(sql).fetchall())
    k_mhs = key("SELECT nim, mahasiswa_key FROM dim_mahasiswa")
    k_prg = key("SELECT program_id_sumber, program_key FROM dim_program")
    k_sts = key("SELECT kode, status_key FROM dim_status")
    k_rev = key("SELECT user_id, reviewer_key FROM dim_reviewer")
    dana_pp = key("SELECT program_id_sumber, dana_per_penerima FROM dim_program")
    k_wkt = lambda tgl: int(tgl[:10].replace("-", "")) if tgl and tgl.startswith("2026") else None

    # fact_pencairan (DW 1)
    src = oltp.execute("""SELECT 'DSB-' || d.id, s.nim, a.program_id, d.disbursement_date, d.amount
                          FROM disbursements d
                          JOIN applications a ON a.id = d.application_id
                          JOIN student_profiles s ON s.user_id = a.student_id
                          ORDER BY d.id""").fetchall()
    ok = []
    for ref, nim, pid, tgl, amt in src:
        keys = (k_wkt(tgl), k_mhs.get(nim), k_prg.get(pid))
        if None not in keys:
            ok.append((*keys, "EduFund (OLTP)", ref, amt, 1))
    dw.executemany("""INSERT INTO fact_pencairan(waktu_key,mahasiswa_key,program_key,sumber_data,no_referensi,jumlah_dana,jumlah_transaksi)
                      VALUES (?,?,?,?,?,?,?)""", ok)
    log("OLTP disbursements", "fact_pencairan", len(src), len(ok), "baris yang kuncinya tidak ada di dimensi (data uji) dibuang")

    # fact_pendaftaran (DW 2)
    src = oltp.execute("""SELECT 'APP-' || a.id, s.nim, a.program_id, CAST(a.semester AS INTEGER),
                                 a.submission_date, a.status, a.awarded_amount
                          FROM applications a JOIN student_profiles s ON s.user_id = a.student_id
                          ORDER BY a.id""").fetchall()
    ok = []
    for ref, nim, pid, sem, tgl, st, awarded in src:
        keys = (k_wkt(tgl), k_mhs.get(nim), k_prg.get(pid), k_sts.get(st))
        if None in keys:
            continue
        dana = (awarded if awarded is not None else dana_pp[pid]) if st == "approved" else 0
        ok.append((*keys, "EduFund (OLTP)", ref, sem, 1, int(st == "approved"), int(st == "rejected"),
                   int(st == "cancelled"), dana))
    dw.executemany("""INSERT INTO fact_pendaftaran(waktu_key,mahasiswa_key,program_key,status_key,sumber_data,no_referensi,
                      semester_studi,jumlah_pendaftaran,jumlah_diterima,jumlah_ditolak,jumlah_dibatalkan,dana_dijanjikan)
                      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""", ok)
    log("OLTP applications", "fact_pendaftaran", len(src), len(ok), "measure 1/0 dari status; buang data uji")

    # fact_penilaian (DW 3)
    src = oltp.execute("""SELECT 'REV-' || substr('00000' || r.id, -5), date(r.created_at), r.reviewer_id, s.nim,
                                 a.program_id, a.status, r.score
                          FROM reviews r JOIN applications a ON a.id = r.application_id
                          JOIN student_profiles s ON s.user_id = a.student_id ORDER BY r.id""").fetchall()
    ok = []
    for ref, tgl, uid, nim, pid, st, skor in src:
        keys = (k_wkt(tgl), k_rev.get(uid), k_mhs.get(nim), k_prg.get(pid), k_sts.get(st))
        if None not in keys:
            ok.append((*keys, "EduFund (OLTP)", ref, skor, 1))
    dw.executemany("""INSERT INTO fact_penilaian(waktu_key,reviewer_key,mahasiswa_key,program_key,status_key,sumber_data,
                      no_referensi,skor,jumlah_penilaian) VALUES (?,?,?,?,?,?,?,?,?)""", ok)
    log("OLTP reviews", "fact_penilaian", len(src), len(ok), "buang penilaian reviewer / pendaftar uji QA")

    # summary data
    dw.execute("""INSERT INTO agg_pencairan_kuartal
                  SELECT w.tahun, w.kuartal, p.sumber_dana, m.fakultas,
                         SUM(f.jumlah_dana), SUM(f.jumlah_transaksi), COUNT(DISTINCT f.mahasiswa_key)
                  FROM fact_pencairan f
                  JOIN dim_waktu w ON w.waktu_key = f.waktu_key
                  JOIN dim_program p ON p.program_key = f.program_key
                  JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key
                  GROUP BY 1,2,3,4""")
    n_agg = dw.execute("SELECT COUNT(*) FROM agg_pencairan_kuartal").fetchone()[0]
    n_fact = dw.execute("SELECT COUNT(*) FROM fact_pencairan").fetchone()[0]
    log("fact_pencairan", "agg_pencairan_kuartal", n_agg, n_agg,
        f"{n_fact} baris fakta diringkas per kuartal x sumber dana x fakultas")

    dw.executemany("""INSERT INTO meta_etl(waktu_proses,sumber,tabel_tujuan,baris_dibaca,baris_dimuat,baris_ditolak,catatan)
                      VALUES (?,?,?,?,?,?,?)""", meta)
    dw.commit()
    dw.execute("VACUUM")
    dw.close()


# ----------------------------------------------------------------- 4. EKSPOR
def export_js():
    os.makedirs(os.path.dirname(DW_JS), exist_ok=True)
    import json
    b64 = base64.b64encode(open(DW_DB, "rb").read()).decode()
    ddl = open(os.path.join(HERE, "schema.sql"), encoding="utf-8").read()
    with open(DW_JS, "w", encoding="utf-8") as f:
        f.write(f"// Dibuat otomatis oleh etl/build_dw.py pada {NOW}. Jangan diedit manual.\n")
        f.write(f'window.DW_BASE64 = "{b64}";\nwindow.DW_BUILT_AT = "{NOW}";\n')
        f.write(f"window.DW_DDL = {json.dumps(ddl)};\n")


if __name__ == "__main__":
    oltp = extract_dump()
    build_dw(oltp)
    export_js()
    con = sqlite3.connect(DW_DB)
    for (t,) in con.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"):
        print(f"{t:24s}{con.execute(f'SELECT COUNT(*) FROM {t}').fetchone()[0]:>6}")
