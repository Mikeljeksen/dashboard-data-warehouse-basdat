/* =====================================================================
   EduFund · Dashboard eksekutif
   Database dw_edufund.sqlite dimuat di browser (sql.js). Semua angka,
   grafik, dan tabel dihitung dengan query ke data warehouse; filter global
   (slice/dice) dan klik grafik (drill-down/roll-up) mengubah query itu.
   ===================================================================== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
let db = null;

/* ---------- format ---------- */
const nf0 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ok = v => v != null && isFinite(v);
const F = {
  rp: v => (ok(v) ? "Rp " + nf0.format(v) : "–"),
  rpShort: v => {
    if (!ok(v)) return "–";
    if (Math.abs(v) >= 1e9) return "Rp " + nf1.format(v / 1e9) + " M";
    if (Math.abs(v) >= 1e6) return "Rp " + nf1.format(v / 1e6) + " jt";
    return "Rp " + nf0.format(v);
  },
  int: v => (ok(v) ? nf0.format(v) : "–"),
  dec1: v => (ok(v) ? nf1.format(v) : "–"),
  pct: v => (ok(v) ? nf1.format(v) + "%" : "–"),
};
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const lit = v => (typeof v === "number" ? v : `'${String(v).replace(/'/g, "''")}'`);
const FAK_SHORT = { "Fakultas Ekonomi dan Bisnis": "FEB", "Fakultas Ilmu Komputer": "FIK", "Fakultas Kedokteran": "FK", "Fakultas Teknik": "FT" };
const fak = v => FAK_SHORT[v] || v;

/* ---------- query ---------- */
function q(sql) {
  const res = db.exec(sql);
  if (!res.length) return [];
  const { columns, values } = res[0];
  return values.map(r => Object.fromEntries(columns.map((c, i) => [c, r[i]])));
}
const one = sql => q(sql)[0] || {};
const J = {
  cair: "fact_pencairan f JOIN dim_waktu w ON w.waktu_key = f.waktu_key JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key JOIN dim_program p ON p.program_key = f.program_key",
  daftar: "fact_pendaftaran f JOIN dim_waktu w ON w.waktu_key = f.waktu_key JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key JOIN dim_program p ON p.program_key = f.program_key JOIN dim_status s ON s.status_key = f.status_key",
  nilai: "fact_penilaian f JOIN dim_waktu w ON w.waktu_key = f.waktu_key JOIN dim_reviewer r ON r.reviewer_key = f.reviewer_key JOIN dim_mahasiswa m ON m.mahasiswa_key = f.mahasiswa_key JOIN dim_program p ON p.program_key = f.program_key JOIN dim_status s ON s.status_key = f.status_key",
};

/* ---------- filter global (slice & dice) ---------- */
const FILTER = { periode: "", fakultas: "", sumber: "", jenis: "" };
function where(extra = []) {
  const c = [...extra];
  if (FILTER.periode) c.push(FILTER.periode.startsWith("Q") ? `w.kuartal = ${lit(FILTER.periode)}` : `w.semester_akademik = ${lit(FILTER.periode.slice(4))}`);
  if (FILTER.fakultas) c.push(`m.fakultas = ${lit(FILTER.fakultas)}`);
  if (FILTER.sumber) c.push(`p.sumber_dana = ${lit(FILTER.sumber)}`);
  if (FILTER.jenis) c.push(`p.jenis = ${lit(FILTER.jenis)}`);
  return c.length ? "WHERE " + c.join(" AND ") : "";
}
function initFilters() {
  const vals = sql => q(sql).map(r => r.v);
  const opt = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`;
  $("#fPeriode").innerHTML = opt("", "Periode: Semua") +
    `<optgroup label="Kuartal 2026">${vals("SELECT DISTINCT kuartal v FROM dim_waktu ORDER BY 1").map(v => opt(v, v)).join("")}</optgroup>` +
    `<optgroup label="Semester akademik">${vals("SELECT semester_akademik v FROM dim_waktu GROUP BY 1 ORDER BY MIN(tanggal)").map(v => opt("sem:" + v, v)).join("")}</optgroup>`;
  $("#fFakultas").innerHTML = opt("", "Fakultas: Semua") + vals("SELECT DISTINCT fakultas v FROM dim_mahasiswa ORDER BY 1").map(v => opt(v, v)).join("");
  $("#fSumber").innerHTML = opt("", "Sumber: Semua") + vals("SELECT DISTINCT sumber_dana v FROM dim_program ORDER BY 1").map(v => opt(v, v)).join("");
  $("#fJenis").innerHTML = opt("", "Jenis: Semua") + vals("SELECT DISTINCT jenis v FROM dim_program ORDER BY 1").map(v => opt(v, v)).join("");
  const map = { fPeriode: "periode", fFakultas: "fakultas", fSumber: "sumber", fJenis: "jenis" };
  Object.entries(map).forEach(([id, k]) => $("#" + id).addEventListener("change", e => { FILTER[k] = e.target.value; filtersChanged(); }));
  $("#fReset").onclick = () => { Object.keys(FILTER).forEach(k => (FILTER[k] = "")); Object.keys(map).forEach(id => ($("#" + id).value = "")); filtersChanged(); };
}
function filtersChanged() {
  const map = { fPeriode: "periode", fFakultas: "fakultas", fSumber: "sumber", fJenis: "jenis" };
  Object.entries(map).forEach(([id, k]) => $("#" + id).classList.toggle("on", !!FILTER[k]));
  $("#fReset").hidden = !Object.values(FILTER).some(Boolean);
  rendered.clear();
  render(currentPage());
}

/* ---------- warna (palet repo: indigo, sky, amber, emerald, slate) ---------- */
const C = {
  indigo: "#223e9c", indigoLight: "#94b3fb", sky: "#0ea5e9", amber: "#f59e0b", emerald: "#059669",
  rose: "#f43f5e", slate: "#94a3b8", slateLight: "#cbd5e1", violet: "#7c5cf0",
};
const SERIES = [C.indigo, C.sky, C.amber, C.emerald, C.violet, C.slate];
const STATUS = ["Diterima", "Ditolak", "Sedang direview", "Diajukan", "Dibatalkan"];
const STATUS_COLOR = { Diterima: C.emerald, Ditolak: C.rose, "Sedang direview": C.sky, Diajukan: C.indigoLight, Dibatalkan: C.slateLight };

/* ---------- chart ---------- */
const charts = {};
function chart(id, config) {
  charts[id]?.destroy();
  const el = document.getElementById(id);
  if (!el || !window.Chart) return;
  const box = el.parentElement;
  const hasData = config.data.datasets.some(d => d.data.some(v => (Array.isArray(v) ? v.length : v)));
  box.querySelector(".empty")?.remove();
  el.style.display = hasData ? "" : "none";
  if (!hasData) { box.insertAdjacentHTML("beforeend", `<div class="empty">Tidak ada data untuk filter ini.</div>`); return; }
  Object.assign(Chart.defaults, { color: "#64748b", borderColor: "#e2e8f0" });
  Chart.defaults.font.family = '"Inter", system-ui, sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.elements.bar.borderRadius = 4;
  Chart.defaults.elements.bar.maxBarThickness = 48;
  Chart.defaults.plugins.tooltip.backgroundColor = "#0f172a";
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.animation.duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 500;
  config.options = Object.assign({ responsive: true, maintainAspectRatio: false, plugins: {} }, config.options);
  config.options.plugins.legend ??= { position: "bottom", align: "start", labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: "rectRounded", padding: 16 } };
  charts[id] = new Chart(el, config);
}
const rpAxis = { ticks: { callback: v => F.rpShort(v) }, grid: { color: "#f1f5f9" } };
const gridY = { grid: { color: "#f1f5f9" } };
const noGrid = { grid: { display: false } };
const rpTip = { callbacks: { label: x => `${x.dataset.label ? x.dataset.label + ": " : ""}${F.rp(x.raw)}` } };

/* ---------- komponen ---------- */
const stat = (icon, tone, label, value, pill = "") =>
  `<div class="stat"><span class="tile ${tone}"><svg class="ic"><use href="#i-${icon}"/></svg></span><div class="body"><p class="label">${label}</p><p class="value">${value}${pill ? `<span class="pill">${pill}</span>` : ""}</p></div></div>`;
function table(rows, cols) {
  if (!rows.length) return `<div class="empty">Tidak ada data untuk filter ini.</div>`;
  const th = cols.map(c => `<th class="${c.num ? "num" : ""}">${c.label}</th>`).join("");
  const tr = rows.map(r => `<tr>${cols.map(c => `<td class="${c.num ? "num" : ""} ${c.cls || ""}">${c.html ? c.html(r) : esc(c.fmt ? c.fmt(r[c.k], r) : r[c.k])}</td>`).join("")}</tr>`).join("");
  return `<div class="table-wrap"><table class="data-table"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
}

/* ---------- drill-down / roll-up ---------- */
const DIMS = {
  waktu: { label: "Waktu", levels: [{ e: "w.kuartal", n: "kuartal", o: "MIN(w.bulan)" }, { e: "w.nama_bulan", n: "bulan", o: "MIN(w.bulan)" }] },
  fakultas: { label: "Fakultas", levels: [{ e: "m.fakultas", n: "fakultas", short: true }, { e: "m.program_studi", n: "program studi" }] },
  sumber: { label: "Sumber dana", levels: [{ e: "p.sumber_dana", n: "sumber dana" }, { e: "p.nama_program", n: "program" }] },
  jenis: { label: "Jenis beasiswa", levels: [{ e: "p.jenis", n: "jenis beasiswa" }, { e: "p.nama_program", n: "program" }] },
};
const DRILL = {
  pencairan: { el: "#p1Drill", join: J.cair, dims: ["waktu", "fakultas", "sumber"], title: "Dana dicairkan", m: "SUM(f.jumlah_dana)", fmt: F.rp, axis: rpAxis, color: C.indigo },
  pendaftaran: { el: "#p2Drill", join: J.daftar, dims: ["waktu", "fakultas", "jenis"], title: "Pendaftaran", m: "SUM(f.jumlah_pendaftaran)", fmt: F.int, series: "s.nama_status" },
  penilaian: { el: "#p3Drill", join: J.nilai, dims: ["waktu", "fakultas", "jenis"], title: "Rata-rata skor", m: "SUM(f.skor) * 1.0 / SUM(f.jumlah_penilaian)", fmt: F.dec1, color: C.indigo, max: 100 },
};
const DS = { pencairan: { dim: "waktu", path: [] }, pendaftaran: { dim: "waktu", path: [] }, penilaian: { dim: "waktu", path: [] } };

function renderDrill(page) {
  const cfg = DRILL[page], st = DS[page], dim = DIMS[st.dim];
  const lvl = dim.levels[st.path.length];
  const canDrill = st.path.length < dim.levels.length - 1;
  const conds = st.path.map((v, i) => `${dim.levels[i].e} = ${lit(v)}`);
  const order = lvl.o || "c";
  const id = "ch" + page;
  const box = $(cfg.el);
  charts[id]?.destroy(); delete charts[id]; // lepaskan grafik lama sebelum kanvasnya diganti
  box.innerHTML = `
    <div class="card-head"><h2>${cfg.title} per ${lvl.n}</h2>
      <div class="seg" role="group" aria-label="Pilih dimensi">${cfg.dims.map(d => `<button type="button" data-d="${d}" class="${d === st.dim ? "on" : ""}">${DIMS[d].label}</button>`).join("")}</div></div>
    <nav class="crumbs" aria-label="Tingkat rincian">${
      [`Semua ${dim.label.toLowerCase()}`, ...st.path].map((t, i, a) => i === a.length - 1
        ? `<span class="cur">${esc(lvl.short && i ? fak(t) : t)}</span>`
        : `<button type="button" data-up="${i}">${esc(t)}</button><svg class="ic ic-4"><use href="#i-right"/></svg>`).join("")
    }<span class="hint">${canDrill ? `Klik batang untuk rincian per ${dim.levels[st.path.length + 1].n}` : "Tingkat paling rinci"}</span></nav>
    <div class="chart-box tall"><canvas id="${id}"></canvas></div>`;
  $$(".seg button", box).forEach(b => b.onclick = () => { DS[page] = { dim: b.dataset.d, path: [] }; renderDrill(page); });
  $$("[data-up]", box).forEach(b => b.onclick = () => { st.path = st.path.slice(0, +b.dataset.up); renderDrill(page); });

  const rows = q(`SELECT ${lvl.e} c${cfg.series ? `, ${cfg.series} s` : ""}, ${cfg.m} v FROM ${cfg.join} ${where(conds)}
                  GROUP BY ${lvl.e}${cfg.series ? ", s" : ""} ORDER BY ${order}`);
  const labels = [...new Set(rows.map(r => r.c))];
  const show = c => (lvl.short ? fak(c) : c);
  const datasets = cfg.series
    ? STATUS.filter(s => rows.some(r => r.s === s)).map(s => ({ label: s, data: labels.map(c => rows.find(r => r.c === c && r.s === s)?.v || 0), backgroundColor: STATUS_COLOR[s] }))
    : [{ label: cfg.title, data: labels.map(c => rows.find(r => r.c === c)?.v ?? 0), backgroundColor: cfg.color }];
  const y = cfg.series ? { stacked: true, ...gridY } : { ...(cfg.axis || gridY), ...(cfg.max ? { min: 0, max: cfg.max } : {}) };
  chart(id, {
    type: "bar",
    data: { labels: labels.map(show), datasets },
    options: {
      scales: { x: { stacked: !!cfg.series, ...noGrid }, y },
      plugins: { legend: cfg.series ? undefined : { display: false }, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${cfg.fmt(x.raw)}` } } },
      onHover: (e, els) => (e.native.target.style.cursor = canDrill && els.length ? "pointer" : "default"),
      onClick: (e, els) => { if (!canDrill || !els.length) return; st.path.push(labels[els[0].index]); setTimeout(() => renderDrill(page)); },
    },
  });
}

/* =====================================================================
   HALAMAN
   ===================================================================== */
const PAGES = { ringkasan: "Ringkasan", pencairan: "Pencairan Dana", pendaftaran: "Pendaftaran Beasiswa", penilaian: "Penilaian Reviewer" };
const pages = {
  ringkasan() {
    const c = one(`SELECT SUM(f.jumlah_dana) dana, COUNT(DISTINCT f.mahasiswa_key) pen FROM ${J.cair} ${where()}`);
    const d = one(`SELECT SUM(f.jumlah_pendaftaran) n, SUM(f.jumlah_diterima) acc, SUM(f.dana_dijanjikan) janji,
                   SUM(f.jumlah_pendaftaran) - SUM(f.jumlah_diterima) - SUM(f.jumlah_ditolak) - SUM(f.jumlah_dibatalkan) proc FROM ${J.daftar} ${where()}`);
    const r = one(`SELECT SUM(f.skor) * 1.0 / SUM(f.jumlah_penilaian) avg, SUM(f.jumlah_penilaian) n FROM ${J.nilai} ${where()}`);
    $("#sumStats").innerHTML =
      stat("cash", "indigo", "Dana dicairkan", F.rp(c.dana), d.janji ? `${F.pct(100 * c.dana / d.janji)} terserap` : "") +
      stat("check", "emerald", "Tingkat penerimaan", F.pct(100 * d.acc / d.n)) +
      stat("star", "amber", "Rata-rata skor reviewer", F.dec1(r.avg));

    // serapan dana per sumber (drill-across DW 2 ↔ DW 1 lewat dim_program)
    const janji = q(`SELECT p.sumber_dana s, SUM(f.dana_dijanjikan) v FROM ${J.daftar} ${where()} GROUP BY 1`);
    const cair = Object.fromEntries(q(`SELECT p.sumber_dana s, SUM(f.jumlah_dana) v FROM ${J.cair} ${where()} GROUP BY 1`).map(x => [x.s, x.v]));
    const ab = janji.filter(x => x.v > 0).map(x => ({ s: x.s, j: x.v, c: cair[x.s] || 0 })).sort((a, b) => b.j - a.j);
    $("#sumSerapan").innerHTML = ab.length ? `<ul class="absorb">${ab.map(x => {
      const p = 100 * x.c / x.j;
      return `<li><div class="row"><span class="name">${esc(x.s)}</span><span class="pct">${F.pct(p)}</span></div>
        <div class="amt">${F.rp(x.c)} dari ${F.rp(x.j)}</div>
        <div class="bar ${p < 50 ? "low" : ""}" role="progressbar" aria-valuenow="${Math.round(p)}" aria-valuemin="0" aria-valuemax="100" aria-label="Serapan ${esc(x.s)}"><i style="width:${Math.min(100, p)}%"></i></div></li>`;
    }).join("")}</ul>` : `<div class="empty">Tidak ada dana yang dijanjikan untuk filter ini.</div>`;

    // antrean seleksi
    const qs = q(`SELECT DISTINCT kuartal v FROM dim_waktu ORDER BY 1`).map(x => x.v);
    const qr = q(`SELECT w.kuartal k, s.nama_status s, SUM(f.jumlah_pendaftaran) v FROM ${J.daftar} ${where()} GROUP BY 1, 2`);
    chart("chSumQueue", {
      type: "bar",
      data: { labels: qs, datasets: STATUS.map(s => ({ label: s, data: qs.map(k => qr.find(x => x.k === k && x.s === s)?.v || 0), backgroundColor: STATUS_COLOR[s] })) },
      options: { scales: { x: { stacked: true, ...noGrid }, y: { stacked: true, ...gridY } } },
    });

    // pemerataan per fakultas
    const fc = Object.fromEntries(q(`SELECT m.fakultas k, SUM(f.jumlah_dana) dana, COUNT(DISTINCT f.mahasiswa_key) pen FROM ${J.cair} ${where()} GROUP BY 1`).map(x => [x.k, x]));
    const fd = q(`SELECT m.fakultas k, SUM(f.jumlah_pendaftaran) n, SUM(f.jumlah_diterima) acc FROM ${J.daftar} ${where()} GROUP BY 1 ORDER BY 1`);
    const fr = fd.map(x => ({ ...x, dana: fc[x.k]?.dana || 0, pen: fc[x.k]?.pen || 0 })).sort((a, b) => b.dana - a.dana);
    $("#sumFak").innerHTML = table(fr, [
      { label: "Fakultas", html: x => `<span class="strong" title="${esc(x.k)}">${esc(fak(x.k))}</span>` },
      { k: "dana", label: "Dana dicairkan", num: 1, fmt: F.rp },
      { k: "pen", label: "Penerima", num: 1, fmt: F.int },
      { k: "n", label: "Pendaftar", num: 1, fmt: F.int },
      { label: "Diterima", num: 1, html: x => F.pct(100 * x.acc / x.n) },
    ]);

    // reviewer terlalu longgar/ketat
    const rv = q(`SELECT r.nama, r.peran, SUM(f.jumlah_penilaian) n, SUM(f.skor) * 1.0 / SUM(f.jumlah_penilaian) avg FROM ${J.nilai} ${where()} GROUP BY r.reviewer_key`)
      .map(x => ({ ...x, d: x.avg - r.avg })).filter(x => Math.abs(x.d) >= 5).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 5);
    $("#sumRev").innerHTML = rv.length ? `<ul class="revs">${rv.map(x => `<li>
        <div class="who"><b>${esc(x.nama)}</b><span>${esc(x.peran)} · ${F.int(x.n)} penilaian</span></div>
        <div class="score"><span>${F.dec1(x.avg)}</span><span class="badge ${x.d > 0 ? "up" : "down"}">${x.d > 0 ? "+" : ""}${F.dec1(x.d)}</span></div></li>`).join("")}</ul>`
      : `<div class="empty">Semua reviewer dalam rentang ±5 poin dari rata-rata.</div>`;
  },

  pencairan() {
    const k = one(`SELECT SUM(f.jumlah_dana) dana, SUM(f.jumlah_transaksi) trx, COUNT(DISTINCT f.mahasiswa_key) pen, COUNT(DISTINCT f.program_key) prog FROM ${J.cair} ${where()}`);
    $("#p1Stats").innerHTML =
      stat("cash", "indigo", "Total dana dicairkan", F.rp(k.dana)) +
      stat("swap", "sky", "Transaksi pencairan", F.int(k.trx)) +
      stat("users", "emerald", "Mahasiswa penerima", F.int(k.pen)) +
      stat("trend", "amber", "Rata-rata per penerima", F.rp(k.dana / k.pen));
    renderDrill("pencairan");

    const qs = q(`SELECT DISTINCT kuartal v FROM dim_waktu ORDER BY 1`).map(x => x.v);
    const src = q(`SELECT DISTINCT sumber_dana v FROM dim_program ORDER BY 1`).map(x => x.v);
    const rows = q(`SELECT w.kuartal k, p.sumber_dana s, SUM(f.jumlah_dana) v FROM ${J.cair} ${where()} GROUP BY 1, 2`);
    chart("chP1Src", {
      type: "bar",
      data: { labels: qs, datasets: src.map((s, i) => ({ label: s, data: qs.map(x => rows.find(r => r.k === x && r.s === s)?.v || 0), backgroundColor: SERIES[i % SERIES.length] })) },
      options: { scales: { x: { stacked: true, ...noGrid }, y: { stacked: true, ...rpAxis } }, plugins: { tooltip: rpTip } },
    });
    const avg = q(`SELECT m.fakultas k, SUM(f.jumlah_dana) * 1.0 / COUNT(DISTINCT f.mahasiswa_key) v, COUNT(DISTINCT f.mahasiswa_key) n FROM ${J.cair} ${where()} GROUP BY 1 ORDER BY 2 DESC`);
    chart("chP1Avg", {
      type: "bar",
      data: { labels: avg.map(r => fak(r.k)), datasets: [{ label: "Rata-rata per penerima", data: avg.map(r => r.v), backgroundColor: C.sky }] },
      options: { indexAxis: "y", scales: { x: rpAxis, y: noGrid }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: x => `${F.rp(x.raw)} · ${avg[x.dataIndex].n} penerima` } } } },
    });

    const prog = q(`SELECT p.nama_program, p.sumber_dana, p.jenis, p.anggaran, SUM(f.jumlah_transaksi) trx, COUNT(DISTINCT f.mahasiswa_key) pen, SUM(f.jumlah_dana) dana
                    FROM ${J.cair} ${where()} GROUP BY p.program_key ORDER BY dana DESC`);
    $("#p1Table").innerHTML = table(prog, [
      { label: "Program", html: r => `<span class="strong">${esc(r.nama_program)}</span><span class="sub">${esc(r.sumber_dana)} · ${esc(r.jenis)}</span>` },
      { k: "trx", label: "Transaksi", num: 1, fmt: F.int },
      { k: "pen", label: "Penerima", num: 1, fmt: F.int },
      { k: "dana", label: "Dicairkan", num: 1, fmt: F.rp },
      { k: "anggaran", label: "Anggaran", num: 1, fmt: F.rp },
      { label: "Terpakai", num: 1, html: r => { const p = 100 * r.dana / r.anggaran; return `<span class="badge ${p >= 90 ? "warn" : ""}">${F.pct(p)}</span>`; } },
    ]);
  },

  pendaftaran() {
    const k = one(`SELECT SUM(f.jumlah_pendaftaran) n, SUM(f.jumlah_diterima) acc, SUM(f.jumlah_ditolak) rej, SUM(f.jumlah_dibatalkan) can, SUM(f.dana_dijanjikan) dana FROM ${J.daftar} ${where()}`);
    const proc = k.n - k.acc - k.rej - k.can;
    $("#p2Stats").innerHTML =
      stat("doc", "indigo", "Total pendaftaran", F.int(k.n)) +
      stat("check", "emerald", "Diterima", F.int(k.acc)) +
      stat("clock", "amber", "Masih diproses", F.int(proc)) +
      stat("cash", "sky", "Dana dijanjikan", F.rp(k.dana));
    renderDrill("pendaftaran");

    const inc = q(`SELECT m.kelompok_penghasilan k, p.jenis j, 100.0 * SUM(f.jumlah_diterima) / SUM(f.jumlah_pendaftaran) v, SUM(f.jumlah_pendaftaran) n
                   FROM ${J.daftar} ${where()} GROUP BY 1, 2
                   ORDER BY CASE m.kelompok_penghasilan WHEN '< Rp 5 jt' THEN 1 WHEN 'Rp 5 - 10 jt' THEN 2 WHEN '> Rp 10 jt' THEN 3 ELSE 4 END`);
    const ks = [...new Set(inc.map(r => r.k))], js = [...new Set(inc.map(r => r.j))].sort();
    chart("chP2Inc", {
      type: "bar",
      data: { labels: ks, datasets: js.map((j, i) => ({ label: j, data: ks.map(x => inc.find(r => r.k === x && r.j === j)?.v ?? null), backgroundColor: [C.indigo, C.amber][i % 2] })) },
      options: { scales: { x: noGrid, y: { min: 0, max: 100, ticks: { callback: v => v + "%" }, ...gridY } },
        plugins: { tooltip: { callbacks: { label: x => `${x.dataset.label}: ${F.pct(x.raw)} dari ${inc.find(r => r.k === ks[x.dataIndex] && r.j === x.dataset.label)?.n ?? 0} pendaftar` } } } },
    });
    const src = q(`SELECT p.sumber_dana k, SUM(f.dana_dijanjikan) v FROM ${J.daftar} ${where()} GROUP BY 1 ORDER BY 2 DESC`);
    chart("chP2Src", {
      type: "bar",
      data: { labels: src.map(r => r.k), datasets: [{ label: "Dana dijanjikan", data: src.map(r => r.v), backgroundColor: C.indigo }] },
      options: { indexAxis: "y", scales: { x: rpAxis, y: noGrid }, plugins: { legend: { display: false }, tooltip: rpTip } },
    });

    const prog = q(`SELECT p.nama_program, p.sumber_dana, p.jenis, SUM(f.jumlah_pendaftaran) n, SUM(f.jumlah_diterima) acc, SUM(f.jumlah_ditolak) rej,
                           SUM(f.jumlah_pendaftaran) - SUM(f.jumlah_diterima) - SUM(f.jumlah_ditolak) - SUM(f.jumlah_dibatalkan) proc, SUM(f.dana_dijanjikan) dana
                    FROM ${J.daftar} ${where()} GROUP BY p.program_key ORDER BY n DESC`);
    $("#p2Table").innerHTML = table(prog, [
      { label: "Program", html: r => `<span class="strong">${esc(r.nama_program)}</span><span class="sub">${esc(r.sumber_dana)} · ${esc(r.jenis)}</span>` },
      { k: "n", label: "Pendaftar", num: 1, fmt: F.int },
      { k: "acc", label: "Diterima", num: 1, fmt: F.int },
      { k: "rej", label: "Ditolak", num: 1, fmt: F.int },
      { label: "Diproses", num: 1, html: r => (r.proc ? `<span class="badge warn">${F.int(r.proc)}</span>` : "0") },
      { label: "% diterima", num: 1, html: r => F.pct(100 * r.acc / r.n) },
      { k: "dana", label: "Dana dijanjikan", num: 1, fmt: F.rp },
    ]);
  },

  penilaian() {
    const k = one(`SELECT SUM(f.skor) * 1.0 / SUM(f.jumlah_penilaian) avg, SUM(f.jumlah_penilaian) n, COUNT(DISTINCT f.reviewer_key) rv,
                          SUM(CASE WHEN s.nama_status = 'Diterima' THEN f.skor END) * 1.0 / SUM(CASE WHEN s.nama_status = 'Diterima' THEN f.jumlah_penilaian END) acc,
                          SUM(CASE WHEN s.nama_status = 'Ditolak' THEN f.skor END) * 1.0 / SUM(CASE WHEN s.nama_status = 'Ditolak' THEN f.jumlah_penilaian END) rej
                   FROM ${J.nilai} ${where()}`);
    const gap = k.acc - k.rej;
    $("#p3Stats").innerHTML =
      stat("doc", "indigo", "Jumlah penilaian", F.int(k.n)) +
      stat("star", "amber", "Rata-rata skor", F.dec1(k.avg)) +
      stat("swap", "sky", "Selisih skor diterima vs ditolak", ok(gap) ? F.dec1(gap) + " poin" : "–") +
      stat("users", "emerald", "Reviewer aktif", F.int(k.rv));
    renderDrill("penilaian");

    const bySt = q(`SELECT s.nama_status st, SUM(f.skor) * 1.0 / SUM(f.jumlah_penilaian) avg, SUM(f.jumlah_penilaian) n FROM ${J.nilai} ${where()} GROUP BY 1`)
      .sort((a, b) => STATUS.indexOf(a.st) - STATUS.indexOf(b.st));
    chart("chP3Status", {
      type: "bar",
      data: { labels: bySt.map(r => r.st), datasets: [{ label: "Rata-rata skor", data: bySt.map(r => r.avg), backgroundColor: bySt.map(r => STATUS_COLOR[r.st]) }] },
      options: { scales: { x: noGrid, y: { min: 0, max: 100, ...gridY } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: x => `Rata-rata ${F.dec1(x.raw)} · ${bySt[x.dataIndex].n} penilaian` } } } },
    });

    const rev = q(`SELECT r.nama, r.peran, SUM(f.jumlah_penilaian) n, SUM(f.skor) * 1.0 / SUM(f.jumlah_penilaian) avg, MIN(f.skor) mn, MAX(f.skor) mx
                   FROM ${J.nilai} ${where()} GROUP BY r.reviewer_key ORDER BY avg DESC`);
    chart("chP3Range", {
      type: "bar",
      data: {
        labels: rev.map(r => r.nama),
        datasets: [
          { type: "line", label: "Rata-rata", data: rev.map(r => r.avg), showLine: false, pointRadius: 4, pointBackgroundColor: C.indigo, pointBorderColor: "#fff", pointBorderWidth: 1.5 },
          { label: "Rentang", data: rev.map(r => [r.mn, r.mx]), backgroundColor: "#c2d5ff", borderSkipped: false },
        ],
      },
      options: { indexAxis: "y", scales: { x: { min: 0, max: 100, ...gridY }, y: noGrid },
        plugins: { tooltip: { callbacks: { label: x => (Array.isArray(x.raw) ? `Rentang ${x.raw[0]}–${x.raw[1]}` : `Rata-rata ${F.dec1(x.raw)}`) } } } },
    });

    $("#p3Table").innerHTML = table(rev.sort((a, b) => b.n - a.n), [
      { k: "nama", label: "Reviewer", cls: "strong" },
      { k: "peran", label: "Peran" },
      { k: "n", label: "Penilaian", num: 1, fmt: F.int },
      { k: "avg", label: "Rata-rata", num: 1, fmt: F.dec1 },
      { label: "Selisih", num: 1, html: r => { const d = r.avg - k.avg; return `<span class="badge ${d >= 5 ? "up" : d <= -5 ? "down" : ""}">${d > 0 ? "+" : ""}${F.dec1(d)}</span>`; } },
      { label: "Rentang", num: 1, html: r => `${r.mn}–${r.mx}` },
    ]);
  },
};

/* =====================================================================
   ROUTER & INISIALISASI
   ===================================================================== */
const rendered = new Set();
const currentPage = () => { const id = (location.hash || "#ringkasan").slice(1); return PAGES[id] ? id : "ringkasan"; };
function render(page) {
  if (rendered.has(page)) return;
  rendered.add(page);
  try { pages[page](); } catch (e) { console.error(e); }
}
function route() {
  const page = currentPage();
  $$(".page").forEach(p => p.classList.toggle("active", p.id === `page-${page}`));
  $$("#nav a").forEach(a => {
    const on = a.getAttribute("href") === `#${page}`;
    a.classList.toggle("active", on);
    on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  $("#pageTitle").textContent = PAGES[page];
  document.title = `${PAGES[page]} · EduFund`;
  setMenu(false);
  render(page);
  window.scrollTo(0, 0);
}

function setMenu(open) {
  $("#sidebar").classList.toggle("open", open);
  $("#overlay").hidden = !open;
  $("#menuBtn").setAttribute("aria-expanded", String(open));
}
$("#menuBtn").onclick = () => setMenu(true);
$("#closeBtn").onclick = () => setMenu(false);
$("#overlay").onclick = () => setMenu(false);
document.addEventListener("keydown", e => { if (e.key === "Escape") setMenu(false); });

(async function boot() {
  try {
    const SQL = await initSqlJs({ locateFile: f => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${f}` });
    db = new SQL.Database(Uint8Array.from(atob(window.DW_BASE64), c => c.charCodeAt(0)));
    $("#builtAt").innerHTML = `Data per ETL <b>${esc(String(window.DW_BUILT_AT).slice(0, 16))}</b>`;
    initFilters();
    $("#loading").remove();
    window.addEventListener("hashchange", route);
    route();
  } catch (e) {
    $("#loading").innerHTML = `<div class="error">Data warehouse tidak bisa dimuat: ${esc(e.message)}. Periksa koneksi internet lalu muat ulang halaman.</div>`;
  }
})();
