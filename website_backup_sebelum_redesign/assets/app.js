/* =====================================================================
   EduFund DW — aplikasi utama
   Database dw_edufund.sqlite dimuat di browser (sql.js); setiap tabel
   dan grafik di website dihitung dari query SQL ke data warehouse.
   ===================================================================== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
let db = null;

/* ---------- format angka (id-ID) ---------- */
const nf0 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const F = {
  rp: v => (v == null ? "-" : "Rp " + nf0.format(v)),
  rpShort: v => {
    if (v == null) return "-";
    if (Math.abs(v) >= 1e9) return "Rp " + nf1.format(v / 1e9) + " M";
    if (Math.abs(v) >= 1e6) return "Rp " + nf1.format(v / 1e6) + " jt";
    return "Rp " + nf0.format(v);
  },
  int: v => (v == null ? "-" : nf0.format(v)),
  dec1: v => (v == null || isNaN(v) ? "-" : nf1.format(v)),
  pct: v => (v == null || isNaN(v) ? "-" : nf1.format(v) + "%"),
};
const FAK_SHORT = {
  "Fakultas Ekonomi dan Bisnis": "FEB", "Fakultas Ilmu Komputer": "FIK",
  "Fakultas Kedokteran": "FK", "Fakultas Teknik": "FT",
};
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* ---------- query ---------- */
function q(sql) {
  const res = db.exec(sql);
  if (!res.length) return [];
  const { columns, values } = res[0];
  return values.map(r => Object.fromEntries(columns.map((c, i) => [c, r[i]])));
}
const one = sql => q(sql)[0] || {};

/* ---------- highlight SQL ---------- */
const KW = "SELECT|FROM|WHERE|JOIN|LEFT|INNER|ON|USING|GROUP|BY|ORDER|HAVING|AS|AND|OR|NOT|IN|IS|NULL|CASE|WHEN|THEN|ELSE|END|WITH|DISTINCT|LIMIT|ASC|DESC|UNION|ALL|CREATE|TABLE|INDEX|PRIMARY|KEY|REFERENCES|INTEGER|TEXT|NUMERIC|DATE|DEFAULT|UNIQUE";
const FN = "SUM|COUNT|AVG|MIN|MAX|ROUND|COALESCE|CAST|NULLIF|IFNULL|SUBSTR";
function hl(sql) {
  return esc(sql).replace(
    new RegExp(`(--[^\\n]*)|('(?:[^']|'')*')|\\b(${KW})\\b|\\b(${FN})\\b(?=\\s*\\()|\\b(\\d+(?:\\.\\d+)?)\\b`, "gi"),
    (m, c, s, k, f, n) => c ? `<span class="c">${c}</span>` : s ? `<span class="s">${s}</span>` :
      k ? `<span class="k">${k}</span>` : f ? `<span class="f">${f}</span>` : `<span class="n">${n}</span>`);
}
const sqlBlock = (sql, label = "Lihat query SQL") =>
  `<details class="sql"><summary>${label}</summary><pre class="code">${hl(sql.trim())}</pre></details>`;
const dedent = s => {
  const lines = s.replace(/^\n/, "").split("\n");
  const ind = Math.min(...lines.filter(l => l.trim()).map(l => l.match(/^ */)[0].length));
  return lines.map(l => l.slice(ind)).join("\n").trim();
};

/* ---------- tabel sederhana ---------- */
function simpleTable(rows, cols) {
  // cols: [{k, label, fmt, num, cls}]
  if (!rows.length) return `<p class="muted">Tidak ada data.</p>`;
  cols = cols || Object.keys(rows[0]).map(k => ({ k, label: k, num: typeof rows[0][k] === "number" }));
  const th = cols.map(c => `<th class="${c.num ? "num" : ""}">${esc(c.label)}</th>`).join("");
  const tr = rows.map(r => `<tr class="${r.__cls || ""}">${cols.map(c => {
    const v = r[c.k];
    const out = c.html ? c.html(v, r) : esc(c.fmt ? c.fmt(v, r) : v ?? "");
    return `<td class="${c.num ? "num" : ""}">${out}</td>`;
  }).join("")}</tr>`).join("");
  return `<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
}

/* ---------- pivot dua level (kelompok → sub) × kolom ----------
   SQL mengembalikan g1, g2, c, dan measure aditif. Setiap sel, subtotal,
   dan total dihitung dari JUMLAH measure, lalu cell(agg) — jadi rata-rata
   pun benar (SUM(skor)/SUM(jumlah)), bukan rata-rata dari rata-rata.     */
function pivot2(cfg) {
  const rows = q(cfg.sql);
  const meas = Object.keys(rows[0] || {}).filter(k => !["g1", "g2", "c"].includes(k));
  const add = (a, r) => { meas.forEach(m => a[m] = (a[m] || 0) + (r[m] || 0)); a.__n = (a.__n || 0) + 1; return a; };
  const cols = cfg.cols || [...new Set(rows.map(r => r.c))].sort();
  const g1s = [...new Set(rows.map(r => r.g1))];
  const T = {}, tot = { all: {}, c: {} };
  rows.forEach(r => {
    const a = (T[r.g1] ??= { subs: {}, all: {}, c: {} });
    const s = (a.subs[r.g2] ??= { all: {}, c: {} });
    add(s.c[r.c] ??= {}, r); add(s.all, r);
    add(a.c[r.c] ??= {}, r); add(a.all, r);
    add(tot.c[r.c] ??= {}, r); add(tot.all, r);
  });
  const val = a => (a && a.__n ? cfg.cell(a) : null);
  const cellsHtml = (node, rowCls) => {
    const cs = cols.map(c => {
      const v = val(node.c[c]);
      return `<td class="num ${v == null ? "empty" : ""}">${v == null ? "-" : esc(cfg.fmt(v))}</td>`;
    }).join("");
    const t = `<td class="num"><b>${esc(cfg.fmt(val(node.all)))}</b></td>`;
    const ex = (cfg.extras || []).map(e => `<td class="num">${esc(e.fmt(e.cell(node.all)))}</td>`).join("");
    return cs + t + ex;
  };
  let body = "";
  g1s.forEach(g => {
    const subs = Object.keys(T[g].subs);
    subs.forEach((s, i) => {
      body += `<tr>${i === 0 ? `<td class="group" rowspan="${subs.length + 1}">${esc(g)}</td>` : ""}<td>${esc(s)}</td>${cellsHtml(T[g].subs[s])}</tr>`;
    });
    body += `<tr class="subtotal"><td>Total ${esc(g)}</td>${cellsHtml(T[g])}</tr>`;
  });
  body += `<tr class="grand"><td colspan="2">Total</td>${cellsHtml(tot)}</tr>`;
  const head = `<tr><th>${cfg.labels[0]}</th><th>${cfg.labels[1]}</th>${cols.map(c => `<th class="num">${esc(cfg.colLabel ? cfg.colLabel(c) : c)}</th>`).join("")}<th class="num">${cfg.totalLabel || "Total"}</th>${(cfg.extras || []).map(e => `<th class="num">${e.label}</th>`).join("")}</tr>`;
  return `<div class="table-wrap"><table class="pv"><thead>${head}</thead><tbody>${body}</tbody></table></div>${sqlBlock(cfg.sql)}`;
}

/* ---------- warna & chart ---------- */
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const PAL = () => [css("--primary"), css("--dw1"), css("--dw2"), css("--dw3"), "#d14d72", "#5b8c2a", "#8a6d3b", "#3b8ea5"];
const charts = {};
function chart(id, config) {
  charts[id]?.destroy();
  const el = document.getElementById(id);
  if (!el || !window.Chart) return;
  Chart.defaults.color = css("--muted");
  Chart.defaults.borderColor = css("--border");
  Chart.defaults.font.family = '"Plus Jakarta Sans", system-ui, sans-serif';
  config.options = Object.assign({ responsive: true, maintainAspectRatio: false, plugins: {} }, config.options);
  config.options.plugins.legend ??= { position: "bottom", labels: { boxWidth: 12, boxHeight: 12 } };
  charts[id] = new Chart(el, config);
}
const rpAxis = { ticks: { callback: v => F.rpShort(v) } };

/* ---------- KPI ---------- */
const kpi = (label, value, sub = "", cls = "") =>
  `<div class="kpi ${cls}"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;

/* =====================================================================
   HALAMAN
   ===================================================================== */
const J = {
  cair: "fact_pencairan f JOIN dim_waktu w ON w.waktu_key = f.waktu_key JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key JOIN dim_program p ON p.program_key = f.program_key",
  daftar: "fact_pendaftaran f JOIN dim_waktu w ON w.waktu_key = f.waktu_key JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key JOIN dim_program p ON p.program_key = f.program_key JOIN dim_status s ON s.status_key = f.status_key",
  nilai: "fact_penilaian f JOIN dim_waktu w ON w.waktu_key = f.waktu_key JOIN dim_reviewer r ON r.reviewer_key = f.reviewer_key JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key JOIN dim_program p ON p.program_key = f.program_key JOIN dim_status s ON s.status_key = f.status_key",
};
const FAKS = Object.keys(FAK_SHORT);

const pages = {
  beranda() {
    const c = one("SELECT SUM(jumlah_dana) dana, SUM(jumlah_transaksi) trx, COUNT(DISTINCT mahasiswa_key) pen FROM fact_pencairan");
    const d = one("SELECT SUM(jumlah_pendaftaran) n, SUM(jumlah_diterima) acc FROM fact_pendaftaran");
    const r = one("SELECT SUM(skor)*1.0/SUM(jumlah_penilaian) avg, SUM(jumlah_penilaian) n FROM fact_penilaian");
    const dm = one("SELECT (SELECT COUNT(*) FROM dim_mahasiswa) m, (SELECT COUNT(*) FROM dim_program) p");
    $("#homeKpi").innerHTML =
      kpi("Dana dicairkan", F.rpShort(c.dana), `${F.int(c.trx)} transaksi · ${F.int(c.pen)} penerima`, "dw1") +
      kpi("Pendaftaran", F.int(d.n), `${F.int(d.acc)} diterima (${F.pct(100 * d.acc / d.n)})`, "dw2") +
      kpi("Rata-rata skor reviewer", F.dec1(r.avg), `${F.int(r.n)} penilaian`, "dw3") +
      kpi("Dimensi bersama", "5", `${dm.m} mahasiswa · ${dm.p} program`);

    const months = q("SELECT bulan, nama_bulan FROM dim_waktu GROUP BY bulan ORDER BY bulan");
    const series = (tbl) => {
      const m = Object.fromEntries(q(`SELECT w.bulan b, COUNT(*) n FROM ${tbl} f JOIN dim_waktu w ON w.waktu_key = f.waktu_key GROUP BY 1`).map(x => [x.b, x.n]));
      return months.map(x => m[x.bulan] || 0);
    };
    chart("chHomeMonthly", {
      type: "line",
      data: {
        labels: months.map(m => m.nama_bulan.slice(0, 3)),
        datasets: [
          { label: "Pencairan", data: series("fact_pencairan"), borderColor: css("--dw1"), backgroundColor: css("--dw1"), tension: .3 },
          { label: "Pendaftaran", data: series("fact_pendaftaran"), borderColor: css("--dw2"), backgroundColor: css("--dw2"), tension: .3 },
          { label: "Penilaian", data: series("fact_penilaian"), borderColor: css("--dw3"), backgroundColor: css("--dw3"), tension: .3 },
        ],
      },
    });
    const ac = q(ACROSS_SQL);
    chart("chHomeAcross", {
      type: "bar",
      data: {
        labels: ac.map(a => a.sumber_dana),
        datasets: [
          { label: "Dijanjikan (DW 2)", data: ac.map(a => a.dijanjikan), backgroundColor: css("--dw2") },
          { label: "Dicairkan (DW 1)", data: ac.map(a => a.dicairkan), backgroundColor: css("--dw1") },
        ],
      },
      options: { scales: { y: rpAxis }, plugins: { tooltip: { callbacks: { label: x => `${x.dataset.label}: ${F.rp(x.raw)}` } } } },
    });
  },

  konsep() {
    const n = one(`SELECT (SELECT COUNT(*) FROM fact_pencairan) a, (SELECT COUNT(*) FROM fact_pendaftaran) b, (SELECT COUNT(*) FROM fact_penilaian) c`);
    $("#oltpVsDw").innerHTML = [
      ["Isi data", "Transaksi saat ini (bisa direvisi/dihapus)", `Riwayat 2026: ${n.a} pencairan, ${n.b} pendaftaran, ${n.c} penilaian`],
      ["Pembaruan", "Real time, setiap aksi pengguna", "Terjadwal (akhir kuartal), lewat ETL Pentaho"],
      ["Operasi", "SELECT, INSERT, UPDATE, DELETE", "Hanya SELECT (baca)"],
      ["Desain", "Ternormalisasi: 23 tabel di bursary_db (11 tabel aplikasi)", "Denormalisasi: 3 fakta, 5 dimensi bersama"],
      ["Pengguna", "Mahasiswa, reviewer, koordinator", "Pimpinan, pemberi dana, analis data"],
      ["Contoh pertanyaan", "Status pendaftaran saya apa?", "Berapa dana Hibah Pemerintah per fakultas tiap kuartal?"],
    ].map(r => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join("");
  },

  skema() {
    renderErd();
    const cnt = t => one(`SELECT COUNT(*) n FROM ${t}`).n;
    const dims = [
      ["dim_waktu", "waktu_key (yyyymmdd), tanggal, hari, bulan, nama_bulan, kuartal, semester_akademik, tahun", "tanggal → bulan → kuartal → tahun; tanggal → semester", "DW 1, 2, 3"],
      ["dim_mahasiswa", "mahasiswa_key, nim, nama, fakultas, program_studi, angkatan, kelompok_ipk, kelompok_penghasilan", "fakultas → prodi → mahasiswa", "DW 1, 2, 3"],
      ["dim_program", "program_key, program_id_sumber, nama_program, jenis, sumber_dana, koordinator, anggaran, kuota, dana_per_penerima", "sumber dana → jenis → program", "DW 1, 2, 3"],
      ["dim_status", "status_key, kode, nama_status, kategori", "kategori → status", "DW 2, 3"],
      ["dim_reviewer", "reviewer_key, user_id, nama, peran", "peran → reviewer", "DW 3"],
    ];
    $("#dimTable").innerHTML = dims.map(d => `<tr><td class="mono"><b>${d[0]}</b></td><td class="small">${d[1]}</td><td class="small">${d[2]}</td><td>${d[3]}</td><td class="num">${F.int(cnt(d[0]))}</td></tr>`).join("");

    const facts = [
      ["dw1", "fact_pencairan", "Satu kali transfer dana ke satu mahasiswa, untuk satu program, pada satu tanggal.", [
        ["pencairan_key", "PK"], ["waktu_key, mahasiswa_key, program_key", "FK"], ["sumber_data", "atribut"],
        ["no_referensi (DSB-..)", "DD"], ["jumlah_dana", "M"], ["jumlah_transaksi", "M"]]],
      ["dw2", "fact_pendaftaran", "Satu pendaftaran seorang mahasiswa ke satu program beasiswa (tanggal daftar).", [
        ["pendaftaran_key", "PK"], ["waktu_key, mahasiswa_key, program_key, status_key", "FK"], ["sumber_data, semester_studi", "atribut"],
        ["no_referensi (APP-..)", "DD"], ["jumlah_pendaftaran", "M"], ["jumlah_diterima / ditolak / dibatalkan", "M"], ["dana_dijanjikan", "M"]]],
      ["dw3", "fact_penilaian", "Satu penilaian oleh satu reviewer terhadap satu pendaftaran (tanggal menilai).", [
        ["penilaian_key", "PK"], ["waktu_key, reviewer_key, mahasiswa_key, program_key, status_key", "FK"], ["sumber_data", "atribut"],
        ["no_referensi (REV-..)", "DD"], ["skor (0–100)", "M"], ["jumlah_penilaian", "M"]]],
    ];
    const pill = t => ({ PK: `<span class="pill pk">PK</span>`, FK: `<span class="pill fk">FK</span>`, M: `<span class="pill m">measure</span>`, DD: `<span class="pill dd">degenerate</span>` }[t] || `<span class="pill">${t}</span>`);
    $("#factDesign").innerHTML = facts.map(([cls, name, grain, cols]) => `
      <div class="card dwcard ${cls}"><span class="tag">${name}</span>
        <p class="small"><b>Grain:</b> ${grain}</p>
        <div class="table-wrap"><table><tbody>${cols.map(c => `<tr><td class="mono small">${c[0]}</td><td>${pill(c[1])}</td></tr>`).join("")}</tbody></table></div>
        <p class="muted small" style="margin:8px 0 0">${F.int(cnt(name))} baris</p>
      </div>`).join("");
    $("#ddl").innerHTML = hl(window.DW_DDL || "");
  },

  etl() {
    const meta = q("SELECT * FROM meta_etl ORDER BY id");
    $("#metaEtl").innerHTML = meta.map(m => `<tr><td>${esc(m.sumber)}</td><td class="mono">${m.tabel_tujuan}</td><td class="num">${F.int(m.baris_dibaca)}</td><td class="num">${F.int(m.baris_dimuat)}</td><td class="num">${m.baris_ditolak ? `<span class="pill bad">${m.baris_ditolak}</span>` : "0"}</td><td class="small">${esc(m.catatan)}</td></tr>`).join("");
    const byT = Object.fromEntries(meta.map(m => [m.tabel_tujuan, m]));
    const steps = [
      ["02", "dim_status.ktr", "Data Grid (5 status) → Insert/Update", "dim_status", ""],
      ["03", "dim_waktu.ktr", "Generate Rows → Add Sequence → Calculator → JavaScript (hari, bulan, kuartal, semester) → Insert/Update", "dim_waktu", ""],
      ["04", "dim_mahasiswa.ktr", "Table Input → Value Mapper (fakultas) → Filter Rows (buang QA) → JavaScript (kelompok IPK & penghasilan) → Insert/Update", "dim_mahasiswa", ""],
      ["05", "dim_program.ktr", "Table Input → Filter Rows (buang QA) → Value Mapper (jenis) → Insert/Update", "dim_program", ""],
      ["08", "dim_reviewer.ktr", "Table Input (users + roles) → gabung peran → Insert/Update", "dim_reviewer", ""],
      ["DW1", "fact_pencairan.ktr", "Table Input (disbursements) → Database Lookup ×3 → Filter Rows → Insert/Update", "fact_pencairan", "dw1"],
      ["06", "fact_pendaftaran.ktr", "Table Input (applications) → Database Lookup ×4 → JavaScript (measure 1/0) → Filter Rows → Table Output", "fact_pendaftaran", "dw2"],
      ["09", "fact_penilaian.ktr", "Table Input (reviews) → Database Lookup ×5 → Filter Rows → Table Output", "fact_penilaian", "dw3"],
      ["SQL", "summary", "INSERT … SELECT … GROUP BY kuartal, sumber dana, fakultas", "agg_pencairan_kuartal", ""],
    ];
    $("#etlSteps").innerHTML = steps.map(([n, f, flow, t, cls]) => {
      const m = byT[t] || {};
      return `<div class="step ${cls}"><div class="n">${n}</div><div><b class="mono">${f}</b> → <span class="mono">${t}</span><div class="flow">${flow}</div></div>
        <div class="rows">${F.int(m.baris_dimuat)} dimuat${m.baris_ditolak ? `<br><span class="muted">${m.baris_ditolak} dibuang</span>` : ""}</div></div>`;
    }).join("");
  },

  dw1() {
    const k = one(`SELECT SUM(jumlah_dana) dana, SUM(jumlah_transaksi) trx, COUNT(DISTINCT mahasiswa_key) pen, MAX(w.tanggal) last
                   FROM fact_pencairan f JOIN dim_waktu w ON w.waktu_key = f.waktu_key`);
    const avg = k.dana / k.pen;
    $("#dw1Kpi").innerHTML =
      kpi("Total dana dicairkan", F.rpShort(k.dana), F.rp(k.dana), "dw1") +
      kpi("Jumlah transaksi", F.int(k.trx), "transfer bertahap", "dw1") +
      kpi("Mahasiswa penerima", F.int(k.pen), `rata-rata ${F.rpShort(avg)} / orang`, "dw1") +
      kpi("Data terakhir", k.last, "tanggal transfer terakhir", "dw1");

    const sql = dedent(`
      SELECT w.kuartal AS g1, p.sumber_dana AS g2, m.fakultas AS c,
             SUM(f.jumlah_dana) AS dana
      FROM fact_pencairan f
      JOIN dim_waktu w     ON w.waktu_key     = f.waktu_key
      JOIN dim_program p   ON p.program_key   = f.program_key
      JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key
      WHERE w.tahun = 2026
      GROUP BY w.kuartal, p.sumber_dana, m.fakultas
      ORDER BY w.kuartal, p.sumber_dana`);
    $("#dw1Table").innerHTML = pivot2({
      sql, cols: FAKS, colLabel: c => FAK_SHORT[c],
      labels: ["Kuartal", "Sumber Dana"], cell: a => a.dana, fmt: F.rp,
    });

    const src = q("SELECT DISTINCT sumber_dana s FROM dim_program ORDER BY 1").map(r => r.s);
    const qs = ["Q1", "Q2", "Q3", "Q4"];
    const rows = q(`SELECT w.kuartal k, p.sumber_dana s, SUM(f.jumlah_dana) v FROM ${J.cair} GROUP BY 1,2`);
    const get = (kk, s) => rows.find(r => r.k === kk && r.s === s)?.v || 0;
    chart("chDw1Q", {
      type: "bar",
      data: { labels: qs, datasets: src.map((s, i) => ({ label: s, data: qs.map(x => get(x, s)), backgroundColor: PAL()[i] })) },
      options: { scales: { x: { stacked: true }, y: { stacked: true, ...rpAxis } }, plugins: { tooltip: { callbacks: { label: x => `${x.dataset.label}: ${F.rp(x.raw)}` } } } },
    });
    const fk = q(`SELECT m.fakultas f, SUM(f.jumlah_dana) v, COUNT(DISTINCT f.mahasiswa_key) n FROM ${J.cair} GROUP BY 1 ORDER BY 2 DESC`);
    chart("chDw1F", {
      type: "bar",
      data: { labels: fk.map(r => FAK_SHORT[r.f] || r.f), datasets: [{ label: "Total dana", data: fk.map(r => r.v), backgroundColor: css("--dw1") }] },
      options: { indexAxis: "y", plugins: { legend: { display: false }, tooltip: { callbacks: { label: x => `${F.rp(x.raw)} · ${fk[x.dataIndex].n} penerima` } } }, scales: { x: rpAxis } },
    });

    // temuan otomatis
    const byQ = q(`SELECT w.kuartal k, SUM(f.jumlah_dana) v FROM ${J.cair} GROUP BY 1 ORDER BY 2 DESC`);
    const bySrc = q(`SELECT p.sumber_dana s, SUM(f.jumlah_dana) v FROM ${J.cair} GROUP BY 1 ORDER BY 2 DESC`);
    const combos = q(`SELECT fk.fakultas f, sd.sumber_dana s, COALESCE(SUM(f.jumlah_dana),0) v
                      FROM (SELECT DISTINCT fakultas FROM dim_mahasiswa) fk CROSS JOIN (SELECT DISTINCT sumber_dana FROM dim_program) sd
                      LEFT JOIN (${"SELECT m.fakultas, p.sumber_dana, f.jumlah_dana FROM " + J.cair}) f ON f.fakultas = fk.fakultas AND f.sumber_dana = sd.sumber_dana
                      GROUP BY 1,2 ORDER BY 3 ASC LIMIT 1`)[0];
    const sem = q(`SELECT w.semester_akademik s, SUM(f.jumlah_dana) v FROM ${J.cair} GROUP BY 1 ORDER BY MIN(w.tanggal)`);
    $("#dw1Ins").innerHTML = [
      `Sepanjang 2026 tercatat <b>${F.int(k.trx)} transaksi</b> pencairan senilai <b>${F.rp(k.dana)}</b> untuk <b>${F.int(k.pen)} mahasiswa</b>.`,
      `Pencairan terbesar terjadi di <b>${byQ[0].k}</b> (${F.rp(byQ[0].v)}), terkecil di <b>${byQ.at(-1).k}</b> (${F.rp(byQ.at(-1).v)}).`,
      `<b>${fk[0].f}</b> menerima dana paling besar (${F.rp(fk[0].v)}), sedangkan <b>${fk.at(-1).f}</b> paling kecil (${F.rp(fk.at(-1).v)}).`,
      `Sumber dana terbesar adalah <b>${bySrc[0].s}</b> (${F.rp(bySrc[0].v)}). ${combos.v === 0 ? `<b>${combos.f}</b> tidak pernah menerima dana dari <b>${combos.s}</b> sepanjang 2026, jadi program dari sumber ini perlu lebih disosialisasikan di sana.` : `Kombinasi terkecil: <b>${combos.f}</b> dari <b>${combos.s}</b> hanya ${F.rp(combos.v)}, perlu dicek pemerataannya.`}`,
      `Roll-up ke semester akademik: ${sem.map(s => `${s.s} <b>${F.rp(s.v)}</b>`).join("; ")}.`,
    ].map(t => `<li>${t}</li>`).join("");
  },

  dw2() {
    const k = one(`SELECT SUM(jumlah_pendaftaran) n, SUM(jumlah_diterima) acc, SUM(jumlah_ditolak) rej, SUM(jumlah_dibatalkan) can, SUM(dana_dijanjikan) dana FROM fact_pendaftaran`);
    const proc = k.n - k.acc - k.rej - k.can;
    $("#dw2Kpi").innerHTML =
      kpi("Total pendaftaran", F.int(k.n), "2026", "dw2") +
      kpi("Diterima", F.int(k.acc), `${F.pct(100 * k.acc / k.n)} dari pendaftar`, "dw2") +
      kpi("Ditolak / dibatalkan / diproses", `${k.rej} / ${k.can} / ${proc}`, "status akhir", "dw2") +
      kpi("Dana dijanjikan", F.rpShort(k.dana), F.rp(k.dana), "dw2");

    const sql = dedent(`
      SELECT w.kuartal AS g1, p.jenis AS g2, m.fakultas AS c,
             SUM(f.jumlah_pendaftaran) AS n,
             SUM(f.jumlah_diterima)    AS acc
      FROM fact_pendaftaran f
      JOIN dim_waktu w     ON w.waktu_key     = f.waktu_key
      JOIN dim_program p   ON p.program_key   = f.program_key
      JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key
      WHERE w.tahun = 2026
      GROUP BY w.kuartal, p.jenis, m.fakultas
      ORDER BY w.kuartal, p.jenis`);
    $("#dw2Table").innerHTML = pivot2({
      sql, cols: FAKS, colLabel: c => FAK_SHORT[c], labels: ["Kuartal", "Jenis Beasiswa"],
      cell: a => a.n, fmt: F.int,
      extras: [{ label: "Diterima", cell: a => a.acc, fmt: F.int }, { label: "% Diterima", cell: a => 100 * a.acc / a.n, fmt: F.pct }],
    });

    const st = q("SELECT nama_status s FROM dim_status ORDER BY status_key").map(r => r.s);
    const colors = { Diajukan: css("--primary"), "Sedang direview": css("--dw3"), Diterima: css("--good"), Ditolak: css("--bad"), Dibatalkan: css("--muted") };
    const rows = q(`SELECT w.kuartal k, s.nama_status s, SUM(f.jumlah_pendaftaran) v FROM ${J.daftar} GROUP BY 1,2`);
    const qs = ["Q1", "Q2", "Q3", "Q4"];
    chart("chDw2Q", {
      type: "bar",
      data: { labels: qs, datasets: st.map(s => ({ label: s, data: qs.map(x => rows.find(r => r.k === x && r.s === s)?.v || 0), backgroundColor: colors[s] })) },
      options: { scales: { x: { stacked: true }, y: { stacked: true } } },
    });

    const incSql = dedent(`
      SELECT m.kelompok_penghasilan AS kelompok, p.jenis,
             SUM(f.jumlah_pendaftaran) AS pendaftar,
             SUM(f.jumlah_diterima)    AS diterima,
             ROUND(100.0 * SUM(f.jumlah_diterima) / SUM(f.jumlah_pendaftaran), 1) AS persen
      FROM fact_pendaftaran f
      JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key
      JOIN dim_program p   ON p.program_key   = f.program_key
      GROUP BY m.kelompok_penghasilan, p.jenis
      ORDER BY CASE m.kelompok_penghasilan WHEN '< Rp 5 jt' THEN 1 WHEN 'Rp 5 - 10 jt' THEN 2 ELSE 3 END, p.jenis`);
    const inc = q(incSql);
    const need = inc.filter(r => r.jenis === "Berbasis kebutuhan");
    $("#dw2Income").innerHTML = `<p class="muted small">Apakah beasiswa berbasis kebutuhan benar-benar sampai ke keluarga berpenghasilan rendah?</p>` +
      simpleTable(inc, [
        { k: "kelompok", label: "Penghasilan keluarga" }, { k: "jenis", label: "Jenis" },
        { k: "pendaftar", label: "Pendaftar", num: 1, fmt: F.int },
        { k: "diterima", label: "Diterima", num: 1, fmt: F.int },
        { k: "persen", label: "% Diterima", num: 1, fmt: F.pct },
      ]) + sqlBlock(incSql);

    const byQ = q(`SELECT w.kuartal k, SUM(f.jumlah_pendaftaran) n, SUM(f.jumlah_diterima) a FROM ${J.daftar} GROUP BY 1 ORDER BY 1`);
    const byJ = q(`SELECT p.jenis j, SUM(f.jumlah_pendaftaran) n, SUM(f.jumlah_diterima) a FROM ${J.daftar} GROUP BY 1`);
    const byF = q(`SELECT m.fakultas fk, SUM(f.jumlah_pendaftaran) n, SUM(f.jumlah_diterima) a FROM ${J.daftar} GROUP BY 1 ORDER BY 1.0*a/n DESC`);
    const peak = [...byQ].sort((a, b) => b.n - a.n)[0];
    const lowAll = inc.filter(r => r.kelompok === "< Rp 5 jt").reduce((a, r) => ({ n: a.n + r.pendaftar, acc: a.acc + r.diterima }), { n: 0, acc: 0 });
    $("#dw2Ins").innerHTML = [
      `Sepanjang 2026 ada <b>${F.int(k.n)} pendaftaran</b>: ${k.acc} diterima, ${k.rej} ditolak, ${k.can} dibatalkan, dan ${proc} masih diproses. Total dana yang dijanjikan kepada penerima <b>${F.rp(k.dana)}</b>.`,
      `Tingkat penerimaan per kuartal: ${byQ.map(r => `${r.k} <b>${F.pct(100 * r.a / r.n)}</b>`).join(", ")}. Pendaftar terbanyak di <b>${peak.k}</b> (${peak.n} orang); sebagian pendaftaran kuartal akhir belum diputuskan.`,
      `Tingkat penerimaan per jenis: ${byJ.map(r => `${r.j.toLowerCase()} <b>${F.pct(100 * r.a / r.n)}</b> (${r.a} dari ${r.n})`).join(", ")}.`,
      `Fakultas dengan tingkat penerimaan tertinggi <b>${byF[0].fk}</b> (${F.pct(100 * byF[0].a / byF[0].n)}), terendah <b>${byF.at(-1).fk}</b> (${F.pct(100 * byF.at(-1).a / byF.at(-1).n)}).`,
      need.length === 1
        ? `Semua <b>${need[0].pendaftar}</b> pendaftar beasiswa berbasis kebutuhan berasal dari kelompok <b>${need[0].kelompok}</b>, karena program membatasi penghasilan maksimal. Sasaran sudah tepat; ${need[0].diterima} di antaranya diterima (${F.pct(need[0].persen)}). Total kelompok ini mengajukan ${lowAll.n} pendaftaran di semua jenis.`
        : `Beasiswa berbasis kebutuhan: ${need.map(r => `kelompok ${r.kelompok} <b>${F.pct(r.persen)}</b> (${r.diterima} dari ${r.pendaftar})`).join(", ")}.`,
    ].filter(Boolean).map(t => `<li>${t}</li>`).join("");
  },

  dw3() {
    const k = one(`SELECT SUM(skor)*1.0/SUM(jumlah_penilaian) avg, SUM(jumlah_penilaian) n, MIN(skor) mn, MAX(skor) mx, COUNT(DISTINCT reviewer_key) rv FROM fact_penilaian`);
    $("#dw3Kpi").innerHTML =
      kpi("Jumlah penilaian", F.int(k.n), "2026", "dw3") +
      kpi("Rata-rata skor", F.dec1(k.avg), "SUM(skor) / SUM(jumlah)", "dw3") +
      kpi("Rentang skor", `${k.mn} – ${k.mx}`, "skala 0–100", "dw3") +
      kpi("Reviewer aktif", F.int(k.rv), "yang pernah menilai", "dw3");

    const sql = dedent(`
      SELECT w.kuartal AS g1, p.jenis AS g2, m.fakultas AS c,
             SUM(f.skor)             AS skor,
             SUM(f.jumlah_penilaian) AS jml
      FROM fact_penilaian f
      JOIN dim_waktu w     ON w.waktu_key     = f.waktu_key
      JOIN dim_program p   ON p.program_key   = f.program_key
      JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key
      WHERE w.tahun = 2026
      GROUP BY w.kuartal, p.jenis, m.fakultas
      ORDER BY w.kuartal, p.jenis`);
    $("#dw3Table").innerHTML = pivot2({
      sql, cols: FAKS, colLabel: c => FAK_SHORT[c], labels: ["Kuartal", "Jenis Beasiswa"],
      cell: a => a.skor / a.jml, fmt: F.dec1, totalLabel: "Rata-rata",
      extras: [{ label: "Jumlah Penilaian", cell: a => a.jml, fmt: F.int }],
    });

    const revSql = dedent(`
      SELECT r.nama AS reviewer, r.peran,
             SUM(f.jumlah_penilaian)                          AS jumlah,
             ROUND(SUM(f.skor) * 1.0 / SUM(f.jumlah_penilaian), 1) AS rata_rata,
             MIN(f.skor) AS terendah, MAX(f.skor) AS tertinggi
      FROM fact_penilaian f
      JOIN dim_reviewer r ON r.reviewer_key = f.reviewer_key
      GROUP BY r.reviewer_key
      ORDER BY jumlah DESC, rata_rata DESC`);
    const rev = q(revSql);
    const dev = r => r.rata_rata - k.avg;
    $("#dw3Rev").innerHTML = simpleTable(rev, [
      { k: "reviewer", label: "Reviewer" }, { k: "peran", label: "Peran" },
      { k: "jumlah", label: "Jumlah Penilaian", num: 1, fmt: F.int },
      { k: "rata_rata", label: "Rata-rata", num: 1, fmt: F.dec1 },
      { k: "rata_rata", label: "Selisih vs rata-rata", num: 1, html: (v, r) => { const d = dev(r); return `<span class="pill ${Math.abs(d) >= 5 ? (d > 0 ? "good" : "bad") : ""}">${d > 0 ? "+" : ""}${F.dec1(d)}</span>`; } },
      { k: "terendah", label: "Skor Terendah", num: 1 }, { k: "tertinggi", label: "Skor Tertinggi", num: 1 },
    ]) + sqlBlock(revSql);

    chart("chDw3Rev", {
      type: "bar",
      data: {
        labels: rev.map(r => r.reviewer),
        datasets: [
          { type: "line", label: "Rata-rata", data: rev.map(r => r.rata_rata), showLine: false, pointRadius: 5, pointBackgroundColor: css("--text"), borderColor: css("--text") },
          { label: "Rentang (min–max)", data: rev.map(r => [r.terendah, r.tertinggi]), backgroundColor: css("--dw3") + "66", borderColor: css("--dw3"), borderWidth: 1, borderSkipped: false },
        ],
      },
      options: { indexAxis: "y", scales: { x: { min: 0, max: 100 } } },
    });

    const bySt = q(`SELECT s.nama_status st, SUM(f.skor)*1.0/SUM(f.jumlah_penilaian) avg, SUM(f.jumlah_penilaian) n FROM ${J.nilai} GROUP BY 1 ORDER BY 2 DESC`);
    const colors = { Diajukan: css("--primary"), "Sedang direview": css("--dw3"), Diterima: css("--good"), Ditolak: css("--bad"), Dibatalkan: css("--muted") };
    chart("chDw3Status", {
      type: "bar",
      data: { labels: bySt.map(r => r.st), datasets: [{ label: "Rata-rata skor", data: bySt.map(r => r.avg), backgroundColor: bySt.map(r => colors[r.st]) }] },
      options: { plugins: { legend: { display: false }, tooltip: { callbacks: { label: x => `Rata-rata ${F.dec1(x.raw)} · ${bySt[x.dataIndex].n} penilaian` } } }, scales: { y: { min: 0, max: 100 } } },
    });

    const byQ = q(`SELECT w.kuartal k, SUM(f.skor)*1.0/SUM(f.jumlah_penilaian) a FROM ${J.nilai} GROUP BY 1 ORDER BY 1`);
    const acc = bySt.find(r => r.st === "Diterima"), rej = bySt.find(r => r.st === "Ditolak");
    const wide = [...rev].sort((a, b) => (b.tertinggi - b.terendah) - (a.tertinggi - a.terendah))[0];
    const hi = [...rev].sort((a, b) => b.rata_rata - a.rata_rata)[0], lo = [...rev].sort((a, b) => a.rata_rata - b.rata_rata)[0];
    $("#dw3Ins").innerHTML = [
      `Ada <b>${F.int(k.n)} penilaian</b> dengan rata-rata skor <b>${F.dec1(k.avg)}</b>.`,
      acc && rej ? `Pendaftaran yang akhirnya diterima rata-rata mendapat skor <b>${F.dec1(acc.avg)}</b>, sedangkan yang ditolak <b>${F.dec1(rej.avg)}</b>. ${acc.avg > rej.avg ? "Keputusan koordinator sejalan dengan skor reviewer." : "Keputusan koordinator tidak sejalan dengan skor reviewer, perlu ditinjau."}` : "",
      `Rata-rata per kuartal: ${byQ.map(r => `${r.k} <b>${F.dec1(r.a)}</b>`).join(", ")}.`,
      `<b>${wide.reviewer}</b> memberi skor dengan rentang paling lebar (${wide.terendah} sampai ${wide.tertinggi}).`,
      `Reviewer paling "murah hati": <b>${hi.reviewer}</b> (${F.dec1(hi.rata_rata)}); paling ketat: <b>${lo.reviewer}</b> (${F.dec1(lo.rata_rata)}). Selisih ${F.dec1(hi.rata_rata - lo.rata_rata)} poin menunjukkan rubrik penilaian perlu dikalibrasi.`,
    ].filter(Boolean).map(t => `<li>${t}</li>`).join("");
  },

  sql() { initSqlConsole(); },
  olap() { window.initOlap && window.initOlap(); },
};

const ACROSS_SQL = dedent(`
  WITH janji AS (
    SELECT p.sumber_dana, SUM(f.dana_dijanjikan) AS dijanjikan
    FROM fact_pendaftaran f JOIN dim_program p ON p.program_key = f.program_key
    GROUP BY p.sumber_dana
  ), cair AS (
    SELECT p.sumber_dana, SUM(f.jumlah_dana) AS dicairkan
    FROM fact_pencairan f JOIN dim_program p ON p.program_key = f.program_key
    GROUP BY p.sumber_dana
  )
  SELECT j.sumber_dana, j.dijanjikan, COALESCE(c.dicairkan, 0) AS dicairkan,
         ROUND(100.0 * COALESCE(c.dicairkan, 0) / j.dijanjikan, 1) AS persen_cair
  FROM janji j LEFT JOIN cair c ON c.sumber_dana = j.sumber_dana
  ORDER BY j.dijanjikan DESC`);

/* ---------- ERD (fact constellation) ---------- */
const ERD = {
  boxes: {
    dim_mahasiswa: { x: 20, y: 20, cols: [["mahasiswa_key", "PK"], ["nim"], ["nama"], ["fakultas"], ["program_studi"], ["angkatan"], ["kelompok_ipk"], ["kelompok_penghasilan"]] },
    dim_waktu: { x: 350, y: 20, cols: [["waktu_key", "PK"], ["tanggal"], ["hari"], ["bulan"], ["nama_bulan"], ["kuartal"], ["semester_akademik"], ["tahun"]] },
    dim_program: { x: 680, y: 20, cols: [["program_key", "PK"], ["program_id_sumber"], ["nama_program"], ["jenis"], ["sumber_dana"], ["koordinator"], ["anggaran"], ["kuota"], ["dana_per_penerima"]] },
    fact_pencairan: { x: 20, y: 300, f: "dw1", cols: [["pencairan_key", "PK"], ["waktu_key", "FK"], ["mahasiswa_key", "FK"], ["program_key", "FK"], ["sumber_data"], ["no_referensi", "DD"], ["jumlah_dana", "M"], ["jumlah_transaksi", "M"]] },
    fact_pendaftaran: { x: 350, y: 300, f: "dw2", cols: [["pendaftaran_key", "PK"], ["waktu_key", "FK"], ["mahasiswa_key", "FK"], ["program_key", "FK"], ["status_key", "FK"], ["sumber_data"], ["no_referensi", "DD"], ["semester_studi"], ["jumlah_pendaftaran", "M"], ["jumlah_diterima", "M"], ["jumlah_ditolak", "M"], ["jumlah_dibatalkan", "M"], ["dana_dijanjikan", "M"]] },
    fact_penilaian: { x: 680, y: 300, f: "dw3", cols: [["penilaian_key", "PK"], ["waktu_key", "FK"], ["reviewer_key", "FK"], ["mahasiswa_key", "FK"], ["program_key", "FK"], ["status_key", "FK"], ["sumber_data"], ["no_referensi", "DD"], ["skor", "M"], ["jumlah_penilaian", "M"]] },
    dim_status: { x: 515, y: 640, cols: [["status_key", "PK"], ["kode"], ["nama_status"], ["kategori"]] },
    dim_reviewer: { x: 850, y: 640, cols: [["reviewer_key", "PK"], ["user_id"], ["nama"], ["peran"]] },
  },
  links: [
    ["fact_pencairan", "dim_waktu"], ["fact_pencairan", "dim_mahasiswa"], ["fact_pencairan", "dim_program"],
    ["fact_pendaftaran", "dim_waktu"], ["fact_pendaftaran", "dim_mahasiswa"], ["fact_pendaftaran", "dim_program"], ["fact_pendaftaran", "dim_status"],
    ["fact_penilaian", "dim_waktu"], ["fact_penilaian", "dim_mahasiswa"], ["fact_penilaian", "dim_program"], ["fact_penilaian", "dim_status"], ["fact_penilaian", "dim_reviewer"],
  ],
};
function renderErd() {
  const W = 230, RH = 18, HH = 28;
  const B = ERD.boxes;
  Object.values(B).forEach(b => { b.w = W; b.h = HH + b.cols.length * RH + 8; });
  const factOf = n => B[n].f;
  let links = "";
  ERD.links.forEach(([f, d]) => {
    const a = B[f], b = B[d];
    const ax = a.x + W / 2, bx = b.x + W / 2;
    let ay, by;
    if (b.y < a.y) { ay = a.y; by = b.y + b.h; } else { ay = a.y + a.h; by = b.y; }
    const my = (ay + by) / 2;
    links += `<path class="link ${factOf(f)}" data-f="${factOf(f)}" data-a="${f}" data-b="${d}" d="M${ax},${ay} C${ax},${my} ${bx},${my} ${bx},${by}"/>`;
  });
  let boxes = "";
  const tag = { PK: "PK", FK: "FK", M: "M", DD: "DD" };
  Object.entries(B).forEach(([name, b]) => {
    const fs = b.f ? [b.f] : [...new Set(ERD.links.filter(l => l[1] === name).map(l => factOf(l[0])))];
    boxes += `<g class="box ${b.f ? "fact " + b.f : "dim"}" data-name="${name}" data-fs="${fs.join(" ")}" transform="translate(${b.x},${b.y})">
      <rect class="body" width="${W}" height="${b.h}" rx="8"/>
      <rect class="head" width="${W}" height="${HH}" rx="8"/><rect class="head" y="${HH - 8}" width="${W}" height="8"/>
      <text class="title" x="12" y="19">${name}</text>
      ${b.cols.map((c, i) => `<text x="12" y="${HH + 16 + i * RH}">${c[0]}</text>${c[1] ? `<text class="key" x="${W - 12}" y="${HH + 16 + i * RH}" text-anchor="end">${tag[c[1]]}</text>` : ""}`).join("")}
    </g>`;
  });
  const H = Math.max(...Object.values(B).map(b => b.y + b.h)) + 20;
  $("#erd").innerHTML = `<svg class="erd" viewBox="0 0 1100 ${H}" role="img" aria-label="Diagram fact constellation">${links}${boxes}</svg>`;
  const svg = $("#erd svg");
  const focus = f => {
    svg.classList.toggle("focus", f !== "all");
    $$(".box", svg).forEach(g => g.classList.toggle("on", f !== "all" && g.dataset.fs.split(" ").includes(f)));
    $$(".link", svg).forEach(l => l.classList.toggle("on", l.dataset.f === f));
    $("#erdTitle").textContent = { all: "Fact constellation", dw1: "Star schema DW 1 · fact_pencairan", dw2: "Star schema DW 2 · fact_pendaftaran", dw3: "Star schema DW 3 · fact_penilaian" }[f];
    $$("#erdSeg button").forEach(b => b.classList.toggle("on", b.dataset.f === f));
  };
  $$("#erdSeg button").forEach(b => b.onclick = () => focus(b.dataset.f));
  $$(".box.fact", svg).forEach(g => {
    g.addEventListener("mouseenter", () => focus(g.classList[2]));
    g.addEventListener("mouseleave", () => focus($("#erdSeg button.on")?.dataset.f === g.classList[2] ? g.classList[2] : "all"));
  });
}

/* ---------- SQL console ---------- */
const SAMPLES = {
  "Tabel 1 (summary)": `-- Memakai summary table, tanpa join\nSELECT kuartal, sumber_dana, fakultas, total_dana, jumlah_transaksi, jumlah_penerima\nFROM agg_pencairan_kuartal\nORDER BY kuartal, sumber_dana, fakultas;`,
  "Top 10 penerima dana": `SELECT m.nim, m.nama, m.fakultas, SUM(f.jumlah_dana) AS total_dana, SUM(f.jumlah_transaksi) AS transaksi\nFROM fact_pencairan f\nJOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key\nGROUP BY m.mahasiswa_key\nORDER BY total_dana DESC\nLIMIT 10;`,
  "Penerimaan per IPK": `SELECT m.kelompok_ipk,\n       SUM(f.jumlah_pendaftaran) AS pendaftar,\n       SUM(f.jumlah_diterima) AS diterima,\n       ROUND(100.0 * SUM(f.jumlah_diterima) / SUM(f.jumlah_pendaftaran), 1) AS persen\nFROM fact_pendaftaran f\nJOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key\nGROUP BY m.kelompok_ipk;`,
  "Serapan anggaran program": `SELECT p.nama_program, p.sumber_dana, p.anggaran,\n       COALESCE(SUM(f.jumlah_dana), 0) AS dicairkan,\n       ROUND(100.0 * COALESCE(SUM(f.jumlah_dana), 0) / p.anggaran, 1) AS persen_serapan\nFROM dim_program p\nLEFT JOIN fact_pencairan f ON f.program_key = p.program_key\nGROUP BY p.program_key\nORDER BY persen_serapan DESC;`,
  "Skor per reviewer & jenis": `SELECT r.nama, p.jenis,\n       ROUND(SUM(f.skor) * 1.0 / SUM(f.jumlah_penilaian), 1) AS rata_rata,\n       SUM(f.jumlah_penilaian) AS jumlah\nFROM fact_penilaian f\nJOIN dim_reviewer r ON r.reviewer_key = f.reviewer_key\nJOIN dim_program p  ON p.program_key  = f.program_key\nGROUP BY r.nama, p.jenis\nORDER BY r.nama, p.jenis;`,
  "Metadata ETL": `SELECT * FROM meta_etl;`,
};
let sqlInit = false;
function initSqlConsole() {
  if (sqlInit) return; sqlInit = true;
  const input = $("#sqlInput");
  $("#sqlSamples").innerHTML = Object.keys(SAMPLES).map(k => `<button class="chip" data-k="${esc(k)}">${esc(k)}</button>`).join("");
  $$("#sqlSamples .chip").forEach(b => b.onclick = () => { input.value = SAMPLES[b.dataset.k]; run(); });
  input.value = SAMPLES["Top 10 penerima dana"];
  const run = () => {
    $("#sqlErr").textContent = ""; $("#sqlOut").innerHTML = "";
    const sql = input.value.trim();
    const bare = sql.replace(/--[^\n]*/g, "").replace(/'(?:[^']|'')*'/g, "''").trim();
    if (!/^(select|with)\b/i.test(bare) || /\b(insert|update|delete|drop|alter|create|replace|attach|detach|pragma|vacuum|reindex)\b/i.test(bare) || /;\s*\S/.test(bare)) {
      $("#sqlErr").textContent = "Hanya satu perintah SELECT yang diizinkan. Data warehouse bersifat non-volatile (read-only).";
      return;
    }
    try {
      const t0 = performance.now();
      const rows = q(sql);
      $("#sqlInfo").textContent = `${rows.length} baris · ${(performance.now() - t0).toFixed(1)} ms`;
      $("#sqlOut").innerHTML = simpleTable(rows.slice(0, 500), rows.length ? Object.keys(rows[0]).map(k => ({ k, label: k, num: typeof rows[0][k] === "number", fmt: v => typeof v === "number" && !Number.isInteger(v) ? F.dec1(v) : v })) : null);
    } catch (e) { $("#sqlErr").textContent = e.message; }
  };
  $("#sqlRun").onclick = run;
  input.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
  run();

  const tables = q("SELECT name FROM sqlite_master WHERE type='table' ORDER BY CASE WHEN name LIKE 'fact%' THEN 1 WHEN name LIKE 'dim%' THEN 2 ELSE 3 END, name").map(r => r.name);
  $("#tblTabs").innerHTML = tables.map(t => `<button class="chip" data-t="${t}">${t}</button>`).join("");
  const show = t => {
    $$("#tblTabs .chip").forEach(c => c.classList.toggle("on", c.dataset.t === t));
    const n = one(`SELECT COUNT(*) n FROM ${t}`).n;
    const rows = q(`SELECT * FROM ${t} LIMIT 100`);
    $("#tblOut").innerHTML = `<p class="muted small">${F.int(n)} baris${n > 100 ? " · menampilkan 100 pertama" : ""}</p>` + simpleTable(rows);
  };
  $$("#tblTabs .chip").forEach(c => c.onclick = () => show(c.dataset.t));
  show(tables[0]);
}

/* =====================================================================
   ROUTER & INISIALISASI
   ===================================================================== */
const rendered = new Set();
function route() {
  const id = (location.hash || "#beranda").slice(1);
  const page = $(`#page-${id}`) ? id : "beranda";
  $$(".page").forEach(p => p.classList.toggle("active", p.id === `page-${page}`));
  $$("#nav a").forEach(a => a.classList.toggle("active", a.getAttribute("href") === `#${page}`));
  $("#sidebar").classList.remove("open");
  if (!rendered.has(page)) { rendered.add(page); try { pages[page]?.(); } catch (e) { console.error(e); } }
  window.scrollTo(0, 0);
}
function rerenderCharts() {
  // grafik membaca warna dari CSS: render ulang halaman aktif setelah ganti tema
  rendered.clear();
  sqlInit = sqlInit; // console tidak perlu dirender ulang
  const id = (location.hash || "#beranda").slice(1);
  if (id !== "sql") { rendered.add(id); pages[id]?.(); }
}

(function theme() {
  const KEY = "edufund-theme";
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  if (saved) document.documentElement.dataset.theme = saved;
  $("#themeBtn").onclick = () => {
    const dark = document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches;
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch (e) {}
    rerenderCharts();
  };
})();
$("#menuBtn").onclick = () => $("#sidebar").classList.toggle("open");

(async function boot() {
  try {
    const SQL = await initSqlJs({ locateFile: f => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${f}` });
    const bin = Uint8Array.from(atob(window.DW_BASE64), c => c.charCodeAt(0));
    db = new SQL.Database(bin);
    $("#builtAt").innerHTML = `ETL terakhir: <b>${window.DW_BUILT_AT}</b>`;
    $("#loading").remove();
    window.addEventListener("hashchange", route);
    route();
  } catch (e) {
    $("#loading").innerHTML = `<div class="card" style="max-width:520px"><h3>Gagal memuat data warehouse</h3><p class="muted">${esc(e.message)}</p><p class="small">Website memerlukan koneksi internet untuk memuat sql.js dan Chart.js dari CDN. Pastikan <code>data/dw_edufund.js</code> sudah dibuat dengan <code>python etl/build_dw.py</code>.</p></div>`;
  }
})();
