/* =====================================================================
   OLAP Explorer: roll-up, drill-down, slice, dice, pivot, drill-across.
   Semua hasil adalah query SQL yang dibangun dari state di bawah ini.
   ===================================================================== */
(function () {
  const DIMS = {
    waktu: { t: "dim_waktu", a: "w", k: "waktu_key", label: "Waktu" },
    mahasiswa: { t: "dim_mahasiswa", a: "m", k: "mahasiswa_key", label: "Mahasiswa" },
    program: { t: "dim_program", a: "p", k: "program_key", label: "Program" },
    status: { t: "dim_status", a: "s", k: "status_key", label: "Status" },
    reviewer: { t: "dim_reviewer", a: "r", k: "reviewer_key", label: "Reviewer" },
  };
  const ATTR = {
    tahun: ["waktu", "Tahun"], semester_akademik: ["waktu", "Semester akademik", "MIN(w.tanggal)"],
    kuartal: ["waktu", "Kuartal"], nama_bulan: ["waktu", "Bulan", "MIN(w.bulan)"], tanggal: ["waktu", "Tanggal"],
    fakultas: ["mahasiswa", "Fakultas"], program_studi: ["mahasiswa", "Program studi"], "m.nama": ["mahasiswa", "Mahasiswa"],
    kelompok_ipk: ["mahasiswa", "Kelompok IPK", "CASE m.kelompok_ipk WHEN '< 3,00' THEN 1 WHEN '3,00 - 3,49' THEN 2 ELSE 3 END"],
    kelompok_penghasilan: ["mahasiswa", "Kelompok penghasilan", "CASE m.kelompok_penghasilan WHEN '< Rp 5 jt' THEN 1 WHEN 'Rp 5 - 10 jt' THEN 2 ELSE 3 END"],
    angkatan: ["mahasiswa", "Angkatan"],
    sumber_dana: ["program", "Sumber dana"], jenis: ["program", "Jenis beasiswa"], nama_program: ["program", "Program"],
    kategori: ["status", "Kategori status"], nama_status: ["status", "Status"],
    peran: ["reviewer", "Peran reviewer"], "r.nama": ["reviewer", "Reviewer"],
  };
  const HIER = [
    { id: "wq", label: "Waktu (kalender)", levels: ["tahun", "kuartal", "nama_bulan", "tanggal"] },
    { id: "ws", label: "Waktu (akademik)", levels: ["tahun", "semester_akademik", "nama_bulan", "tanggal"] },
    { id: "mf", label: "Mahasiswa", levels: ["fakultas", "program_studi", "m.nama"] },
    { id: "mi", label: "IPK", levels: ["kelompok_ipk"] },
    { id: "mp", label: "Penghasilan keluarga", levels: ["kelompok_penghasilan"] },
    { id: "ma", label: "Angkatan", levels: ["angkatan"] },
    { id: "pg", label: "Program", levels: ["sumber_dana", "jenis", "nama_program"] },
    { id: "st", label: "Status", levels: ["kategori", "nama_status"] },
    { id: "rv", label: "Reviewer", levels: ["peran", "r.nama"] },
  ];
  const FILTERABLE = ["kuartal", "semester_akademik", "nama_bulan", "fakultas", "program_studi", "kelompok_ipk", "kelompok_penghasilan", "angkatan", "sumber_dana", "jenis", "nama_status", "kategori", "peran", "r.nama"];
  const FACTS = {
    pencairan: {
      t: "fact_pencairan", label: "DW 1 · Pencairan dana", dims: ["waktu", "mahasiswa", "program"],
      measures: [
        { id: "dana", label: "Total dana (Rp)", sql: "SUM(f.jumlah_dana)", fmt: "rp" },
        { id: "trx", label: "Jumlah transaksi", sql: "SUM(f.jumlah_transaksi)", fmt: "int" },
        { id: "pen", label: "Jumlah penerima (distinct)", sql: "COUNT(DISTINCT f.mahasiswa_key)", fmt: "int" },
      ],
    },
    pendaftaran: {
      t: "fact_pendaftaran", label: "DW 2 · Pendaftaran", dims: ["waktu", "mahasiswa", "program", "status"],
      measures: [
        { id: "n", label: "Jumlah pendaftar", sql: "SUM(f.jumlah_pendaftaran)", fmt: "int" },
        { id: "acc", label: "Jumlah diterima", sql: "SUM(f.jumlah_diterima)", fmt: "int" },
        { id: "rej", label: "Jumlah ditolak", sql: "SUM(f.jumlah_ditolak)", fmt: "int" },
        { id: "pct", label: "% diterima", sql: "ROUND(100.0 * SUM(f.jumlah_diterima) / SUM(f.jumlah_pendaftaran), 1)", fmt: "pct" },
        { id: "dana", label: "Dana dijanjikan (Rp)", sql: "SUM(f.dana_dijanjikan)", fmt: "rp" },
      ],
    },
    penilaian: {
      t: "fact_penilaian", label: "DW 3 · Penilaian reviewer", dims: ["waktu", "reviewer", "mahasiswa", "program", "status"],
      measures: [
        { id: "avg", label: "Rata-rata skor", sql: "ROUND(SUM(f.skor) * 1.0 / SUM(f.jumlah_penilaian), 1)", fmt: "dec1" },
        { id: "n", label: "Jumlah penilaian", sql: "SUM(f.jumlah_penilaian)", fmt: "int" },
        { id: "min", label: "Skor terendah", sql: "MIN(f.skor)", fmt: "int" },
        { id: "max", label: "Skor tertinggi", sql: "MAX(f.skor)", fmt: "int" },
      ],
    },
  };

  // state: baris & kolom = {h: id hierarki, l: index level}
  const S = { fact: "pencairan", measure: "dana", row: { h: "wq", l: 1 }, col: { h: "pg", l: 0 }, filters: {} };
  let log = "Pilih operasi atau contoh di atas.";

  const H = id => HIER.find(h => h.id === id);
  const attrOf = ax => ax && H(ax.h).levels[ax.l];
  const dimOf = attr => ATTR[attr][0];
  const expr = attr => (attr.includes(".") ? attr : `${DIMS[dimOf(attr)].a}.${attr}`);
  const label = attr => ATTR[attr][1];
  const sortExpr = attr => ATTR[attr][2] || `MIN(${expr(attr)})`;
  const avail = () => FACTS[S.fact].dims;
  const hierOk = h => avail().includes(dimOf(h.levels[0]));
  const lit = v => (typeof v === "number" ? v : `'${String(v).replace(/'/g, "''")}'`);

  function buildSql(groupAttrs) {
    const fa = FACTS[S.fact], m = fa.measures.find(x => x.id === S.measure);
    const used = new Set([...groupAttrs.map(dimOf), ...Object.keys(S.filters).filter(k => S.filters[k].size).map(dimOf)]);
    const joins = [...used].map(d => `JOIN ${DIMS[d].t} ${DIMS[d].a} ON ${DIMS[d].a}.${DIMS[d].k} = f.${DIMS[d].k}`);
    const where = Object.entries(S.filters).filter(([, v]) => v.size).map(([k, v]) => `${expr(k)} IN (${[...v].map(lit).join(", ")})`);
    const sel = groupAttrs.map((a, i) => `${expr(a)} AS ${i ? "c" : "r"}`);
    let sql = `SELECT ${[...sel, `${m.sql} AS v`].join(",\n       ")}\nFROM ${fa.t} f`;
    if (joins.length) sql += "\n" + joins.join("\n");
    if (where.length) sql += "\nWHERE " + where.join("\n  AND ");
    if (groupAttrs.length) {
      sql += "\nGROUP BY " + groupAttrs.map(expr).join(", ");
      sql += "\nORDER BY " + groupAttrs.map(sortExpr).join(", ");
    }
    return sql;
  }

  function render() {
    const fa = FACTS[S.fact];
    const m = fa.measures.find(x => x.id === S.measure) || fa.measures[0];
    S.measure = m.id;
    // kontrol
    $("#oFact").innerHTML = Object.entries(FACTS).map(([k, f]) => `<option value="${k}" ${k === S.fact ? "selected" : ""}>${f.label}</option>`).join("");
    $("#oMeasure").innerHTML = fa.measures.map(x => `<option value="${x.id}" ${x.id === S.measure ? "selected" : ""}>${x.label}</option>`).join("");
    const axisOpts = (ax, allowNone) => (allowNone ? `<option value="">(tanpa kolom)</option>` : "") +
      HIER.filter(hierOk).map(h => `<optgroup label="${h.label}">${h.levels.map((lv, i) => `<option value="${h.id}:${i}" ${ax && ax.h === h.id && ax.l === i ? "selected" : ""}>${label(lv)}</option>`).join("")}</optgroup>`).join("");
    $("#oRow").innerHTML = axisOpts(S.row, false);
    $("#oCol").innerHTML = axisOpts(S.col, true);
    const rh = H(S.row.h);
    $("#oHier").textContent = "Hierarki baris: " + rh.levels.map((l, i) => (i === S.row.l ? `[${label(l)}]` : label(l))).join(" → ");
    $("#opRollup").disabled = S.row.l === 0;
    $("#opDrill").disabled = S.row.l >= rh.levels.length - 1;
    $("#oLog").innerHTML = log;

    // filter (slice & dice)
    $("#oFilters").innerHTML = FILTERABLE.filter(a => avail().includes(dimOf(a))).map(a => {
      const d = DIMS[dimOf(a)];
      const col = a.includes(".") ? a.split(".")[1] : a;
      const vals = q(`SELECT DISTINCT ${col} v FROM ${d.t} ${d.a} ORDER BY ${sortExpr(a).replace(/^MIN\((.*)\)$/, "$1")}`).map(r => r.v);
      const sel = S.filters[a] || new Set();
      return `<div><div class="fg-title"><span>${label(a)}</span>${sel.size ? `<a href="#" data-clear="${a}">hapus</a>` : ""}</div>
        <div class="chips">${vals.map(v => `<button class="chip ${sel.has(v) ? "on" : ""}" data-a="${a}" data-v="${esc(v)}">${esc(v)}</button>`).join("")}</div></div>`;
    }).join("");
    $$("#oFilters .chip").forEach(b => b.onclick = () => {
      const a = b.dataset.a; let v = b.dataset.v;
      if (a === "angkatan") v = Number(v);
      const set = (S.filters[a] ??= new Set());
      set.has(v) ? set.delete(v) : set.add(v);
      describeFilter(); render();
    });
    $$("#oFilters [data-clear]").forEach(x => x.onclick = e => { e.preventDefault(); delete S.filters[x.dataset.clear]; describeFilter(); render(); });

    // hasil
    const ra = attrOf(S.row), ca = attrOf(S.col);
    const fmt = F[m.fmt];
    const sql = buildSql(ca ? [ra, ca] : [ra]);
    let rows;
    try { rows = q(sql); } catch (e) { $("#oResult").innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    const rowTot = q(buildSql([ra]));
    const grand = q(buildSql([]))[0]?.v;
    $("#oSql").innerHTML = hl(sql) + `\n\n<span class="c">-- Total baris, total kolom, dan grand total dihitung dengan query yang sama\n-- tanpa GROUP BY kolom / baris (setara GROUP BY ROLLUP).</span>`;
    $("#oTitle").textContent = `${m.label} per ${label(ra)}${ca ? " × " + label(ca) : ""}`;
    $("#oInfo").textContent = `${fa.t} · ${rowTot.length} baris${ca ? "" : ""}`;

    const rKeys = rowTot.map(r => r.r);
    const max = Math.max(...rows.map(r => +r.v || 0), 1);
    const shade = v => (v == null || m.fmt === "dec1" || m.fmt === "pct" ? "" : `style="background:color-mix(in srgb, var(--primary) ${Math.round(4 + 26 * (v / max))}%, transparent)"`);
    let html;
    if (ca) {
      const colTot = q(buildSql([ca]));
      const cKeys = colTot.map(c => c.r);
      const cell = {}; rows.forEach(r => (cell[r.r + "\u0001" + r.c] = r.v));
      html = `<div class="table-wrap"><table><thead><tr><th>${label(ra)} \\ ${label(ca)}</th>${cKeys.map(c => `<th class="num">${esc(c)}</th>`).join("")}<th class="num">Total</th></tr></thead><tbody>` +
        rowTot.map(rt => `<tr><td><b>${esc(rt.r)}</b></td>${cKeys.map(c => { const v = cell[rt.r + "\u0001" + c]; return `<td class="num ${v == null ? "empty" : ""}" ${shade(v)}>${v == null ? "-" : esc(fmt(v))}</td>`; }).join("")}<td class="num"><b>${esc(fmt(rt.v))}</b></td></tr>`).join("") +
        `<tr class="grand"><td>Total</td>${colTot.map(c => `<td class="num">${esc(fmt(c.v))}</td>`).join("")}<td class="num">${esc(fmt(grand))}</td></tr></tbody></table></div>`;
      // grafik: kelompok per baris, dataset per kolom
      const ds = cKeys.slice(0, 10).map((c, i) => ({ label: String(c), data: rKeys.map(r => cell[r + "\u0001" + c] ?? 0), backgroundColor: PAL()[i % 8] }));
      const additive = !["dec1", "pct"].includes(m.fmt) && m.id !== "pen" && m.id !== "min" && m.id !== "max";
      chart("chOlap", { type: "bar", data: { labels: rKeys.map(String), datasets: ds },
        options: { scales: { x: { stacked: additive }, y: { stacked: additive, ...(m.fmt === "rp" ? rpAxis : {}) } } } });
    } else {
      html = `<div class="table-wrap"><table><thead><tr><th>${label(ra)}</th><th class="num">${m.label}</th></tr></thead><tbody>` +
        rows.map(r => `<tr><td>${esc(r.r)}</td><td class="num" ${shade(r.v)}>${esc(fmt(r.v))}</td></tr>`).join("") +
        `<tr class="grand"><td>Total</td><td class="num">${esc(fmt(grand))}</td></tr></tbody></table></div>`;
      chart("chOlap", { type: "bar", data: { labels: rows.map(r => String(r.r)), datasets: [{ label: m.label, data: rows.map(r => r.v), backgroundColor: css("--primary") }] },
        options: { plugins: { legend: { display: false } }, scales: { y: m.fmt === "rp" ? rpAxis : {} } } });
    }
    $("#oResult").innerHTML = html;
  }

  function describeFilter() {
    const act = Object.entries(S.filters).filter(([, v]) => v.size);
    if (!act.length) { log = "Filter dihapus: kubus kembali utuh."; return; }
    const parts = act.map(([k, v]) => `${label(k)} = ${[...v].join(" / ")}`).join("; ");
    const isSlice = act.length === 1 && act[0][1].size === 1;
    log = isSlice ? `<b>Slice</b>: memotong kubus pada satu nilai dimensi → ${esc(parts)}.`
      : `<b>Dice</b>: memilih sub-kubus dengan beberapa nilai / dimensi → ${esc(parts)}.`;
  }

  function rollup() {
    const h = H(S.row.h); if (S.row.l === 0) return;
    const from = label(h.levels[S.row.l]); S.row.l--;
    log = `<b>Roll-up</b>: naik hierarki ${h.label} dari <i>${from}</i> ke <i>${label(h.levels[S.row.l])}</i>; detail diringkas.`;
  }
  function drill() {
    const h = H(S.row.h); if (S.row.l >= h.levels.length - 1) return;
    const from = label(h.levels[S.row.l]); S.row.l++;
    log = `<b>Drill-down</b>: turun hierarki ${h.label} dari <i>${from}</i> ke <i>${label(h.levels[S.row.l])}</i>; detail dirinci.`;
  }
  function pivotAxes() {
    if (!S.col) { log = "Pilih dimensi kolom dulu untuk melakukan pivot."; return; }
    [S.row, S.col] = [S.col, S.row];
    log = `<b>Pivot</b>: sumbu diputar, ${label(attrOf(S.row))} sekarang menjadi baris dan ${label(attrOf(S.col))} menjadi kolom.`;
  }

  const PRESETS = [
    { t: "Roll-up (DW 1)", d: "Bulan → semester akademik", run() { set("pencairan", "dana", { h: "ws", l: 2 }, null); rollup(); } },
    { t: "Drill-down (DW 1)", d: "Fakultas Teknik → program studi", run() { set("pencairan", "dana", { h: "mf", l: 0 }, null, { fakultas: ["Fakultas Teknik"] }); drill(); } },
    { t: "Drill-down (DW 3)", d: "Peran → tiap reviewer", run() { set("penilaian", "avg", { h: "rv", l: 0 }, null); drill(); } },
    { t: "Slice (DW 1)", d: "Sumber dana = Hibah Pemerintah", run() { set("pencairan", "dana", { h: "wq", l: 1 }, null, { sumber_dana: ["Hibah Pemerintah"] }); describeFilter(); } },
    { t: "Dice (DW 2)", d: "Q1–Q2 · kebutuhan · FEB & FT", run() { set("pendaftaran", "n", { h: "mf", l: 0 }, { h: "st", l: 1 }, { kuartal: ["Q1", "Q2"], jenis: ["Berbasis kebutuhan"], fakultas: ["Fakultas Ekonomi dan Bisnis", "Fakultas Teknik"] }); describeFilter(); } },
    { t: "Pivot (DW 2)", d: "Kuartal × fakultas → fakultas × kuartal", run() { set("pendaftaran", "n", { h: "wq", l: 1 }, { h: "mf", l: 0 }); pivotAxes(); } },
    { t: "Kubus DW 3", d: "Rata-rata skor kuartal × jenis", run() { set("penilaian", "avg", { h: "wq", l: 1 }, { h: "pg", l: 1 }); log = "Rata-rata dihitung SUM(skor)/SUM(jumlah_penilaian) di setiap sel dan total."; } },
    { t: "Drill-across", d: "Dana dijanjikan vs dicairkan", run() { $("#across").scrollIntoView({ behavior: "smooth", block: "center" }); return "skip"; } },
  ];
  function set(fact, measure, row, col, filters = {}) {
    S.fact = fact; S.measure = measure; S.row = row; S.col = col;
    S.filters = Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, new Set(v)]));
  }

  let inited = false;
  window.initOlap = function () {
    if (inited) { render(); return; }
    inited = true;
    $("#presets").innerHTML = PRESETS.map((p, i) => `<button class="btn preset" data-i="${i}"><b>${p.t}</b><span>${p.d}</span></button>`).join("");
    $$("#presets .preset").forEach(b => b.onclick = () => { if (PRESETS[b.dataset.i].run() !== "skip") { render(); $("#oLog").scrollIntoView({ behavior: "smooth", block: "center" }); } });
    $("#oFact").onchange = e => {
      S.fact = e.target.value; S.measure = FACTS[S.fact].measures[0].id;
      if (!hierOk(H(S.row.h))) S.row = { h: "wq", l: 1 };
      if (S.col && !hierOk(H(S.col.h))) S.col = null;
      Object.keys(S.filters).forEach(k => { if (!avail().includes(dimOf(k))) delete S.filters[k]; });
      log = `Fakta diganti ke <b>${FACTS[S.fact].t}</b>.`; render();
    };
    $("#oMeasure").onchange = e => { S.measure = e.target.value; render(); };
    const parse = v => (v ? { h: v.split(":")[0], l: +v.split(":")[1] } : null);
    $("#oRow").onchange = e => { S.row = parse(e.target.value); if (S.col && S.col.h === S.row.h) S.col = null; render(); };
    $("#oCol").onchange = e => { S.col = parse(e.target.value); if (S.col && S.col.h === S.row.h) { S.col = null; log = "Kolom tidak boleh dari hierarki yang sama dengan baris."; } render(); };
    $("#opRollup").onclick = () => { rollup(); render(); };
    $("#opDrill").onclick = () => { drill(); render(); };
    $("#opPivot").onclick = () => { pivotAxes(); render(); };
    $("#opReset").onclick = () => { S.filters = {}; log = "Filter dihapus: kubus kembali utuh."; render(); };

    // drill-across
    const rows = q(ACROSS_SQL);
    const tot = rows.reduce((a, r) => ({ dj: a.dj + r.dijanjikan, dc: a.dc + r.dicairkan }), { dj: 0, dc: 0 });
    rows.push({ sumber_dana: "Total", dijanjikan: tot.dj, dicairkan: tot.dc, persen_cair: Math.round(1000 * tot.dc / tot.dj) / 10, __cls: "grand" });
    $("#across").innerHTML = simpleTable(rows, [
      { k: "sumber_dana", label: "Sumber dana" },
      { k: "dijanjikan", label: "Dana dijanjikan (DW 2)", num: 1, fmt: F.rp },
      { k: "dicairkan", label: "Sudah dicairkan (DW 1)", num: 1, fmt: F.rp },
      { k: "persen_cair", label: "% tersalurkan", num: 1, fmt: F.pct },
    ]);
    $("#acrossSql").innerHTML = hl(ACROSS_SQL);
    render();
  };
})();
