/* FlowScale UI: samples, density / dot / histogram plots, gate drawing, population tree and statistics. */
(function () {
  'use strict';
  const { $, esc, f } = Kit;
  const st = { samples: [], cur: 0, pops: [{ id: 'all', name: 'All events', parent: null }], pop: 'all', x: '', y: '', tf: {}, kind: 'density', tool: null, draft: null, comp: true, ranges: {} };
  let nextId = 1;
  const hist = [];
  const snap = () => { hist.push(JSON.stringify(st.pops)); if (hist.length > 50) hist.shift(); };
  function undo() { if (!hist.length) return Kit.toast('Nothing to undo'); st.pops = JSON.parse(hist.pop()); if (!popById(st.pop)) st.pop = 'all'; invalidate(); render(); }
  addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !Kit.typing(e)) { e.preventDefault(); undo(); } });
  const W = 540, H = 520, M = { l: 62, r: 14, t: 12, b: 46 };

  Kit.init({
    app: 'FlowScale', key: 'fs', accept: '.fcs,.lmd', dropText: 'Drop FCS files', onFiles, onTheme: render,
    report: pdfReport, keys: [['R / P / Q / G', 'Rectangle, polygon, quadrant or range gate'], ['Double-click a gate', 'Open that population'], ['⌘Z / Ctrl+Z', 'Undo the last gate change']],
    menus: {
      File: () => [{ l: 'Open…', h: '⌘O', f: Kit.openFiles }, { l: 'Load demo samples', f: demo }, '-', { l: 'PDF report', h: '⌘P', f: () => Kit.safe(pdfReport) }, { l: 'Export statistics (CSV)', f: exportStats }, { l: 'Export population events (CSV)', f: exportEventsCsv }, { l: 'Export population as FCS', f: exportFcs }, '-', { l: 'Save gating template (.json)', f: saveGates }, { l: 'Load gating template (.json)…', f: loadGates }],
      Edit: () => [{ l: 'Undo', h: '⌘Z', f: undo }, '-', { l: 'Rename population…', f: renamePop }, { l: 'Delete population', f: deletePop }],
      Gate: () => [{ l: 'Rectangle', h: 'R', f: () => tool('rect') }, { l: 'Polygon', h: 'P', f: () => tool('poly') }, { l: 'Quadrants', h: 'Q', f: () => tool('quad') }, { l: 'Range (histogram)', h: 'G', f: () => tool('range') }],
      Sample: () => [{ l: 'Keywords…', f: keywords }, { l: 'Compensation matrix…', f: compDlg }, { l: 'Remove sample', f: () => { st.samples.splice(st.cur, 1); st.cur = 0; render(); } }],
      Help: () => [{ l: 'How FlowScale works', f: helpDlg }],
    },
  });
  addEventListener('keydown', (e) => { if (Kit.typing(e) || e.metaKey || e.ctrlKey) return; const k = { r: 'rect', p: 'poly', q: 'quad', g: 'range' }[e.key.toLowerCase()]; if (k) tool(k); if (e.key === 'Escape') { st.tool = null; st.draft = null; render(); } });

  async function onFiles(files) {
    for (const file of files) {
      try { const s = FS.readFcs(await file.arrayBuffer(), file.name); addSample(s); Kit.toast(`${file.name}: ${s.n.toLocaleString('en-US')} events, ${s.ch.length} channels`); }
      catch (e) { Kit.toast(file.name + ': ' + e.message, 5000); }
    }
    render();
  }
  function addSample(s) {
    s.useComp = st.comp; if (s.spill) FS.compensate(s);
    st.samples.push(s); st.cur = st.samples.length - 1;
    if (!st.x || !s.ch.some((c) => c.name === st.x)) { const fsc = s.ch.find((c) => /fsc-?a|fsc/i.test(c.name)), ssc = s.ch.find((c) => /ssc-?a|ssc/i.test(c.name)); st.x = (fsc || s.ch[0]).name; st.y = (ssc || s.ch[1] || s.ch[0]).name; }
    s.ch.forEach((c) => { if (!st.tf[c.name]) st.tf[c.name] = { t: FS.guessTf(c), c: 150 }; });
  }
  function demo() {
    st.samples = []; st.pops = [{ id: 'all', name: 'All events', parent: null }]; st.pop = 'all'; st.ranges = {};
    addSample(FS.demo(21, false)); addSample(FS.demo(33, true)); st.cur = 0;
    /* a ready-made gating tree so the demo shows the full workflow */
    const g = (name, parent, gate) => { const id = 'p' + nextId++; st.pops.push({ id, name, parent, gate }); return id; };
    const cells = g('Cells', 'all', { type: 'poly', xc: 'FSC-A', yc: 'SSC-A', xt: 'lin', yt: 'lin', pts: [[45000, 8000], [150000, 8000], [150000, 95000], [70000, 90000], [45000, 40000]] });
    const sing = g('Single cells', cells, { type: 'poly', xc: 'FSC-A', yc: 'FSC-H', xt: 'lin', yt: 'lin', pts: [[40000, 28000], [160000, 115000], [160000, 145000], [40000, 42000]] });
    const lym = g('Lymphocytes', sing, { type: 'rect', xc: 'FSC-A', yc: 'SSC-A', xt: 'lin', yt: 'lin', x0: 60000, x1: 100000, y0: 8000, y1: 40000 });
    const t = g('T cells (CD3+)', lym, { type: 'range', xc: 'FITC-A', xt: 'asinh', xcf: 150, x0: Math.asinh(2500 / 150), x1: Math.asinh(200000 / 150) });
    ['CD4− CD8+', 'CD4+ CD8+', 'CD4− CD8−', 'CD4+ CD8−'].forEach((n, q) => g(n, t, { type: 'quad', q, xc: 'PE-A', yc: 'PerCP-A', xt: 'asinh', yt: 'asinh', xcf: 150, ycf: 150, x: Math.asinh(2500 / 150), y: Math.asinh(2500 / 150) }));
    st.pop = lym; st.x = 'FSC-A'; st.y = 'SSC-A'; render();
    Kit.toast('Demo: two synthetic blood samples with a gating tree (cells → singlets → lymphocytes → T cells → CD4/CD8)');
  }

  /* ---------- helpers ---------- */
  const S = () => st.samples[st.cur];
  const chIx = (s, n) => s.ch.findIndex((c) => c.name === n);
  const chLabel = (s, n) => { const c = s.ch[chIx(s, n)]; return c ? c.name + (c.label ? ' · ' + c.label : '') : n; };
  const tfOf = (n) => st.tf[n] || { t: 'lin', c: 150 };
  function range(s, n) {
    const tf = tfOf(n), key = s.name + '|' + n + '|' + tf.t + '|' + tf.c + '|' + s.useComp; if (st.ranges[key]) return st.ranges[key];
    const X = FS.col(s, chIx(s, n)), T = FS.TF[tf.t], step = Math.max(1, Math.floor(s.n / 20000)), a = [];
    for (let i = 0; i < s.n; i += step) { const v = T.f(X[i], tf.c); if (Number.isFinite(v)) a.push(v); }
    a.sort((p, q) => p - q); let lo = Kit.quantile(a, 0.002), hi = Kit.quantile(a, 0.998); const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    if (tf.t === 'lin' && lo > 0 && /fsc|ssc/i.test(n)) lo = 0;
    return (st.ranges[key] = [lo, hi]);
  }
  const pw = W - M.l - M.r, ph = H - M.t - M.b;
  const toPx = (v, r) => M.l + ((v - r[0]) / (r[1] - r[0])) * pw, toPy = (v, r) => M.t + (1 - (v - r[0]) / (r[1] - r[0])) * ph;
  const fromPx = (p, r) => r[0] + ((p - M.l) / pw) * (r[1] - r[0]), fromPy = (p, r) => r[0] + (1 - (p - M.t) / ph) * (r[1] - r[0]);
  function tool(t) { st.tool = st.tool === t ? null : t; st.draft = null; if (t === 'range') st.kind = 'hist'; else if (st.kind === 'hist' && t) st.kind = 'density'; render(); }
  const invalidate = () => st.samples.forEach((s) => (s.cache = {}));
  const children = (id) => st.pops.filter((p) => p.parent === id);
  const popById = (id) => st.pops.find((p) => p.id === id);

  /* ---------- render ---------- */
  function render() {
    renderSide(); renderRight();
    const s = S();
    if (!s) { $('#main').innerHTML = `<div class="card empty" style="max-width:none"><img src="favicon.svg" alt=""><h1>Events in, populations out.</h1><p>Open FCS files from any cytometer. FlowScale compensates with the spillover matrix stored in the file, shows density plots and histograms, lets you draw hierarchical gates and applies the same gates to every sample for a side-by-side table.</p><div class="row"><button class="btn primary" id="go-demo">Try the demo</button><button class="btn" id="go-open">Open FCS files…</button></div><p class="note">FCS 2.0, 3.0 and 3.1 list-mode files (float, double and 8/16/32-bit integer data). Files are read in the browser and never uploaded.</p></div>`; $('#go-demo').onclick = demo; $('#go-open').onclick = Kit.openFiles; Kit.status(''); return; }
    const pop = popById(st.pop) || st.pops[0];
    const path = []; for (let p = pop; p; p = popById(p.parent)) path.unshift(p);
    $('#main').innerHTML = `<div class="card"><h2>${esc(s.name)} <span class="row" style="gap:2px">${path.map((p, i) => `${i ? '<span class="muted">›</span>' : ''}<button class="btn sm ${p.id === st.pop ? 'on' : 'ghost'}" data-crumb="${p.id}">${esc(p.name)}</button>`).join('')}</span><span class="spacer"></span>
      <span class="seg"><button data-k="density" class="${st.kind === 'density' ? 'on' : ''}">Density</button><button data-k="dot" class="${st.kind === 'dot' ? 'on' : ''}">Dots</button><button data-k="hist" class="${st.kind === 'hist' ? 'on' : ''}">Histogram</button></span>
      <span class="seg"><button data-t="rect" class="${st.tool === 'rect' ? 'on' : ''}" title="Rectangle gate (R)">▭</button><button data-t="poly" class="${st.tool === 'poly' ? 'on' : ''}" title="Polygon gate (P)">⬠</button><button data-t="quad" class="${st.tool === 'quad' ? 'on' : ''}" title="Quadrant gate (Q)">✚</button><button data-t="range" class="${st.tool === 'range' ? 'on' : ''}" title="Range gate on a histogram (G)">↔</button></span>
      ${Kit.figButtons('plotwrap', 'flow-plot', true).replace('<span class="spacer"></span>', '')}</h2>
      <div class="row" style="gap:16px;align-items:flex-start"><div id="plotwrap"><canvas id="pc" width="${W}" height="${H}"></canvas></div>
      <div style="min-width:220px;flex:1"><div class="axes"><span></span><b>X</b><b>${st.kind === 'hist' ? '' : 'Y'}</b>
        <span>Channel</span><select id="ax-x">${s.ch.map((c) => `<option value="${esc(c.name)}" ${c.name === st.x ? 'selected' : ''}>${esc(chLabel(s, c.name))}</option>`).join('')}</select>${st.kind === 'hist' ? '<span></span>' : `<select id="ax-y">${s.ch.map((c) => `<option value="${esc(c.name)}" ${c.name === st.y ? 'selected' : ''}>${esc(chLabel(s, c.name))}</option>`).join('')}</select>`}
        <span>Scale</span>${['x', 'y'].map((a) => (a === 'y' && st.kind === 'hist' ? '<span></span>' : `<select data-tf="${a}">${Object.keys(FS.TF).map((k) => `<option value="${k}" ${tfOf(st[a]).t === k ? 'selected' : ''}>${FS.TF[k].name}</option>`).join('')}</select>`)).join('')}
        <span>Cofactor</span>${['x', 'y'].map((a) => (a === 'y' && st.kind === 'hist') || tfOf(st[a]).t !== 'asinh' ? '<span></span>' : `<input type="number" data-cf="${a}" value="${tfOf(st[a]).c}" min="1">`).join('')}
      </div>
      <p class="note" style="margin-top:12px">${st.tool ? { rect: 'Drag a rectangle on the plot.', poly: 'Click to add corners; click the first corner or double-click to close.', quad: 'Click where the quadrant lines should cross.', range: 'Drag across the histogram.' }[st.tool] + ' Esc cancels.' : 'Pick a gate tool to add a sub-population of <b>' + esc(pop.name) + '</b>. Double-click inside a gate to open that population.'}</p>
      </div></div></div>
      <div class="card"><h2>Populations across samples<span class="spacer"></span><button class="btn sm" id="xcsv">Export CSV</button></h2><div class="scroll" id="multi"></div></div>`;
    const main = $('#main');
    main.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { st.kind = b.dataset.k; if (st.kind === 'hist' && st.tool && st.tool !== 'range') st.tool = null; if (st.kind !== 'hist' && st.tool === 'range') st.tool = null; render(); }));
    main.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => tool(b.dataset.t)));
    $('#ax-x').onchange = (e) => { st.x = e.target.value; render(); };
    if ($('#ax-y')) $('#ax-y').onchange = (e) => { st.y = e.target.value; render(); };
    main.querySelectorAll('[data-tf]').forEach((el) => (el.onchange = () => { const n = st[el.dataset.tf]; st.tf[n] = { ...tfOf(n), t: el.value }; render(); }));
    main.querySelectorAll('[data-cf]').forEach((el) => (el.onchange = () => { const n = st[el.dataset.cf]; st.tf[n] = { ...tfOf(n), c: Math.max(1, +el.value) }; render(); }));
    main.querySelectorAll('[data-crumb]').forEach((b) => (b.onclick = () => { st.pop = b.dataset.crumb; render(); }));
    $('#xcsv').onclick = exportStats;
    drawPlot(); bindPlot(); multiTable();
  }

  function drawPlot(target) {
    const s = S(), cv = target || $('#pc'), x = cv.getContext('2d'), css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    const C = { bg: css('--panel'), text: css('--text'), muted: css('--muted'), line: css('--line'), acc: css('--accent') };
    x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
    const ev = FS.events(s, st.pops, st.pop), cx = chIx(s, st.x), cy = chIx(s, st.y);
    const tx = tfOf(st.x), ty = tfOf(st.y), TX = FS.TF[tx.t], TY = FS.TF[ty.t], rx = range(s, st.x), X = FS.col(s, cx);
    const hist = st.kind === 'hist';
    let ry = hist ? null : range(s, st.y), Y = hist ? null : FS.col(s, cy);
    if (hist) {
      const B = 200, h = new Float64Array(B); for (let k = 0; k < ev.length; k++) { const b = Math.floor(((TX.f(X[ev[k]], tx.c) - rx[0]) / (rx[1] - rx[0])) * B); if (b >= 0 && b < B) h[b]++; }
      const sm = h.map((_, i) => (h[Math.max(0, i - 1)] + 2 * h[i] + h[Math.min(B - 1, i + 1)]) / 4), mx = Math.max(...sm, 1); ry = [0, mx * 1.08];
      x.beginPath(); x.moveTo(M.l, M.t + ph); sm.forEach((v, i) => x.lineTo(M.l + ((i + 0.5) / B) * pw, toPy(v, ry))); x.lineTo(M.l + pw, M.t + ph); x.closePath();
      x.fillStyle = C.acc + '55'; x.fill(); x.strokeStyle = C.acc; x.lineWidth = 1.5; x.stroke();
    } else if (st.kind === 'density') {
      const B = 160, g = new Float32Array(B * B); let mx = 0;
      for (let k = 0; k < ev.length; k++) { const e = ev[k], i = Math.floor(((TX.f(X[e], tx.c) - rx[0]) / (rx[1] - rx[0])) * B), j = Math.floor(((TY.f(Y[e], ty.c) - ry[0]) / (ry[1] - ry[0])) * B); if (i >= 0 && i < B && j >= 0 && j < B) { const v = ++g[j * B + i]; if (v > mx) mx = v; } }
      const cw = pw / B, chh = ph / B, lm = Math.log(mx + 1);
      for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const v = g[j * B + i]; if (!v) continue; x.fillStyle = cmap(Math.log(v + 1) / lm); x.fillRect(M.l + i * cw, M.t + ph - (j + 1) * chh, cw + 0.6, chh + 0.6); }
    } else {
      x.fillStyle = C.acc; x.globalAlpha = ev.length > 20000 ? 0.25 : 0.5; const step = Math.max(1, Math.floor(ev.length / 40000));
      for (let k = 0; k < ev.length; k += step) { const e = ev[k], px = toPx(TX.f(X[e], tx.c), rx), py = toPy(TY.f(Y[e], ty.c), ry); if (px >= M.l && px <= M.l + pw && py >= M.t && py <= M.t + ph) x.fillRect(px, py, 1.4, 1.4); }
      x.globalAlpha = 1;
    }
    /* axes */
    x.strokeStyle = C.muted; x.lineWidth = 1; x.strokeRect(M.l + 0.5, M.t + 0.5, pw, ph); x.fillStyle = C.muted; x.font = '11px -apple-system, Segoe UI, sans-serif';
    const ticks = (r, T, c, axis) => {
      if (T === FS.TF.lin) return Kit.ticks(r[0], r[1], 6).map((v) => [v, Math.abs(v) >= 1000 ? (v / 1000) + 'k' : String(v)]);
      const out = []; [-1e5, -1e4, -1e3, -1e2, 0, 1e2, 1e3, 1e4, 1e5, 1e6].forEach((v) => { const d = T.f(v, c); if (d >= r[0] && d <= r[1] && (T !== FS.TF.log || v > 0)) out.push([d, v === 0 ? '0' : (v < 0 ? '−' : '') + '10' + sup(Math.round(Math.log10(Math.abs(v))))]); }); return out;
    };
    x.textAlign = 'center'; ticks(rx, TX, tx.c).forEach(([v, l]) => { const p = toPx(v, rx); x.fillRect(p, M.t + ph, 1, 4); x.fillText(l, p, M.t + ph + 16); });
    x.textAlign = 'right'; if (!hist) ticks(ry, TY, ty.c).forEach(([v, l]) => { const p = toPy(v, ry); x.fillRect(M.l - 4, p, 4, 1); x.fillText(l, M.l - 6, p + 4); });
    else Kit.ticks(ry[0], ry[1], 5).forEach((v) => { const p = toPy(v, ry); x.fillRect(M.l - 4, p, 4, 1); x.fillText(String(v), M.l - 6, p + 4); });
    x.fillStyle = C.text; x.font = '12px -apple-system, Segoe UI, sans-serif'; x.textAlign = 'center'; x.fillText(chLabel(s, st.x), M.l + pw / 2, H - 8);
    x.save(); x.translate(14, M.t + ph / 2); x.rotate(-Math.PI / 2); x.fillText(hist ? 'Count' : chLabel(s, st.y), 0, 0); x.restore();
    /* gates of child populations drawn on these axes */
    const parN = ev.length;
    x.save(); x.beginPath(); x.rect(M.l, M.t, pw, ph); x.clip();
    const drawn = [];
    children(st.pop).forEach((p) => {
      const g = p.gate; if (g.xc !== st.x || (g.yc && g.yc !== st.y) || (!g.yc) !== hist || g.xt !== tx.t || (g.yt && g.yt !== ty.t)) return;
      const n = FS.events(s, st.pops, p.id).length, pct = (100 * n) / (parN || 1);
      x.strokeStyle = C.text; x.lineWidth = 1.6; x.fillStyle = C.text; x.font = '600 11.5px -apple-system, Segoe UI, sans-serif'; x.textAlign = 'left';
      let lx, ly;
      if (g.type === 'rect') { const a = toPx(g.x0, rx), b = toPx(g.x1, rx), c = toPy(g.y1, ry), d = toPy(g.y0, ry); x.strokeRect(a, c, b - a, d - c); lx = a + 3; ly = c + 13; }
      else if (g.type === 'poly') { x.beginPath(); g.pts.forEach(([u, v], i) => (i ? x.lineTo(toPx(u, rx), toPy(v, ry)) : x.moveTo(toPx(u, rx), toPy(v, ry)))); x.closePath(); x.stroke(); lx = Math.min(...g.pts.map((q) => toPx(q[0], rx))); ly = Math.min(...g.pts.map((q) => toPy(q[1], ry))) - 4; }
      else if (g.type === 'range') { const a = toPx(g.x0, rx), b = toPx(g.x1, rx), yy = M.t + 26; x.beginPath(); x.moveTo(a, yy - 6); x.lineTo(a, yy + 6); x.moveTo(a, yy); x.lineTo(b, yy); x.moveTo(b, yy - 6); x.lineTo(b, yy + 6); x.stroke(); lx = a + 3; ly = yy - 8; }
      else if (g.type === 'quad') { const px = toPx(g.x, rx), py = toPy(g.y, ry); x.beginPath(); x.moveTo(px, M.t); x.lineTo(px, M.t + ph); x.moveTo(M.l, py); x.lineTo(M.l + pw, py); x.stroke(); const pos = [[M.l + 6, M.t + 16], [M.l + pw - 6, M.t + 16], [M.l + 6, M.t + ph - 8], [M.l + pw - 6, M.t + ph - 8]][g.q]; x.textAlign = g.q % 2 ? 'right' : 'left'; lx = pos[0]; ly = pos[1]; }
      x.fillText(`${p.name} ${f(pct, 1)} %`, lx, Math.max(M.t + 12, ly));
      drawn.push(p);
    });
    if (st.draft) { x.strokeStyle = C.acc; x.lineWidth = 1.8; x.setLineDash([5, 4]); x.beginPath(); st.draft.forEach(([u, v], i) => (i ? x.lineTo(u, v) : x.moveTo(u, v))); x.stroke(); x.setLineDash([]); }
    x.restore();
    if (target) return;
    st.view = { rx, ry, tx, ty, hist }; st.drawn = drawn;
    Kit.status(`${s.n.toLocaleString('en-US')} events · ${s.ch.length} channels · ${esc(popById(st.pop).name)}: ${ev.length.toLocaleString('en-US')} events${s.spill ? ' · compensation ' + (s.useComp ? 'on' : 'off') : ''}`);
  }
  const sup = (n) => String(n).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c] || c).join('');
  function cmap(t) { /* perceptual blue → teal → yellow → red */
    const st_ = [[0, [49, 54, 149]], [0.25, [69, 117, 180]], [0.5, [116, 196, 160]], [0.75, [254, 224, 100]], [1, [215, 48, 39]]];
    for (let i = 1; i < st_.length; i++) if (t <= st_[i][0]) { const [a, ca] = st_[i - 1], [b, cb] = st_[i], u = (t - a) / (b - a); return `rgb(${ca.map((v, k) => Math.round(v + (cb[k] - v) * u)).join(',')})`; }
    return 'rgb(215,48,39)';
  }
  function bindPlot() {
    const cv = $('#pc'); let start = null;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
    const data = ([px, py]) => [fromPx(px, st.view.rx), st.view.hist ? 0 : fromPy(py, st.view.ry)];
    cv.onpointerdown = (e) => {
      const p = pos(e);
      if (st.tool === 'rect' || st.tool === 'range') { start = p; cv.setPointerCapture(e.pointerId); }
      else if (st.tool === 'poly') {
        st.draft = st.draft || [];
        if (st.draft.length > 2 && Math.hypot(p[0] - st.draft[0][0], p[1] - st.draft[0][1]) < 9) return finishPoly();
        st.draft.push(p); drawPlot();
      } else if (st.tool === 'quad') { const [u, v] = data(p); makeQuad(u, v); }
    };
    cv.onpointermove = (e) => { if (!start) return; const p = pos(e); st.draft = st.tool === 'range' ? [[start[0], M.t + 26], [p[0], M.t + 26]] : [start, [p[0], start[1]], p, [start[0], p[1]], start]; drawPlot(); };
    cv.onpointerup = (e) => {
      if (!start) return; const p = pos(e), a = data(start), b = data(p); start = null; st.draft = null;
      if (st.tool === 'rect' && Math.abs(a[0] - b[0]) > 0 && Math.abs(a[1] - b[1]) > 0) addGate({ type: 'rect', x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) });
      else if (st.tool === 'range' && Math.abs(a[0] - b[0]) > 0) addGate({ type: 'range', x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]) });
      else drawPlot();
    };
    cv.ondblclick = (e) => {
      if (st.tool === 'poly' && st.draft && st.draft.length > 2) return finishPoly();
      if (st.tool) return;
      const [u, v] = data(pos(e)); const hit = (st.drawn || []).find((p) => FS.inGate(p.gate, u, v)); if (hit) { st.pop = hit.id; render(); }
    };
  }
  function finishPoly() { const pts = st.draft.map((p) => [fromPx(p[0], st.view.rx), fromPy(p[1], st.view.ry)]); st.draft = null; addGate({ type: 'poly', pts }); }
  function axesInfo() { const v = st.view; return { xc: st.x, xt: v.tx.t, xcf: v.tx.c, ...(v.hist ? {} : { yc: st.y, yt: v.ty.t, ycf: v.ty.c }) }; }
  function addGate(g) {
    const s = S(), def = g.type === 'range' ? (s.ch[chIx(s, st.x)].label || st.x) + '+' : 'Gate ' + nextId;
    Kit.ask('New population', 'Name', def).then((name) => { if (name === null) { render(); return; }
    snap(); st.pops.push({ id: 'p' + nextId++, name: name || def, parent: st.pop, gate: { ...g, ...axesInfo() } }); invalidate(); st.tool = null; render(); });
  }
  function makeQuad(u, v) {
    const s = S(), lx = s.ch[chIx(s, st.x)].label || st.x, ly = s.ch[chIx(s, st.y)].label || st.y;
    const names = [`${lx}− ${ly}+`, `${lx}+ ${ly}+`, `${lx}− ${ly}−`, `${lx}+ ${ly}−`];
    snap(); names.forEach((n, q) => st.pops.push({ id: 'p' + nextId++, name: n, parent: st.pop, gate: { type: 'quad', q, x: u, y: v, ...axesInfo() } }));
    invalidate(); st.tool = null; render();
  }
  function renamePop() { const p = popById(st.pop); if (!p.parent) return; Kit.ask('Rename population', 'Name', p.name).then((n) => { if (n) { snap(); p.name = n; render(); } }); }
  function deletePop() { const p = popById(st.pop); if (!p.parent) return Kit.toast('“All events” cannot be deleted.'); const kill = new Set([p.id]); let grew = true; snap(); while (grew) { grew = false; st.pops.forEach((q) => { if (q.parent && kill.has(q.parent) && !kill.has(q.id)) { kill.add(q.id); grew = true; } }); } st.pops = st.pops.filter((q) => !kill.has(q.id)); st.pop = p.parent; invalidate(); render(); }

  function renderSide() {
    const s = S(), el = $('#side');
    let h = `<div class="row"><button class="btn sm" id="s-open">Open FCS…</button><button class="btn sm" id="s-demo">Demo</button></div>`;
    if (s) {
      h += `<h3>Samples</h3><div class="list">${st.samples.map((x, i) => `<div class="it ${i === st.cur ? 'on' : ''}" data-s="${i}"><span class="sw" style="background:${Kit.PAL[i % 10]}"></span>${esc(x.name)}<span class="muted" style="margin-left:auto">${(x.n / 1000).toFixed(1)}k</span></div>`).join('')}</div>`;
      if (s.spill) h += `<label class="f inline"><input type="checkbox" id="s-comp" ${s.useComp ? 'checked' : ''}> Apply compensation (${s.spill.names.length} × ${s.spill.names.length})</label>`;
      else h += `<p class="note">No spillover matrix in this file. Sample ▸ Compensation matrix… lets you enter one.</p>`;
      const tree = (id, d) => { const p = popById(id), n = FS.events(s, st.pops, id).length, par = p.parent ? FS.events(s, st.pops, p.parent).length : n; return `<div class="it ${id === st.pop ? 'on' : ''}" data-p="${id}" style="--d:${d}">${esc(p.name)}<span class="c">${p.parent ? f((100 * n) / (par || 1), 1) + ' %' : n.toLocaleString('en-US')}</span></div>` + children(id).map((c) => tree(c.id, d + 1)).join(''); };
      h += `<h3>Populations</h3><div class="list tree">${tree('all', 0)}</div><div class="row"><button class="btn sm" id="s-ren">Rename</button><button class="btn sm" id="s-del">Delete</button></div>`;
    }
    el.innerHTML = h;
    $('#s-open', el).onclick = Kit.openFiles; $('#s-demo', el).onclick = demo;
    if (!s) return;
    el.querySelectorAll('[data-s]').forEach((d) => (d.onclick = () => { st.cur = +d.dataset.s; render(); }));
    el.querySelectorAll('[data-p]').forEach((d) => (d.onclick = () => { st.pop = d.dataset.p; render(); }));
    if ($('#s-comp', el)) $('#s-comp', el).onchange = (e) => { st.comp = e.target.checked; st.samples.forEach((x) => (x.useComp = st.comp)); invalidate(); render(); };
    $('#s-ren', el).onclick = renamePop; $('#s-del', el).onclick = deletePop;
  }
  function renderRight() {
    const s = S(), el = $('#right');
    if (!s) { el.innerHTML = '<p class="note">Statistics appear here once a sample is open.</p>'; return; }
    const ev = FS.events(s, st.pops, st.pop), fl = s.ch.map((c, i) => i).filter((i) => !/time/i.test(s.ch[i].name));
    el.innerHTML = `<h3>${esc(popById(st.pop).name)}</h3><div class="kv"><b>Events</b><span>${ev.length.toLocaleString('en-US')}</span><b>% of total</b><span>${f((100 * ev.length) / s.n, 2)} %</span></div>
      <h3>Channels (median, mean, CV)</h3><table class="t"><tr><th>Channel</th><th class="n">Median</th><th class="n">Mean</th><th class="n">CV %</th></tr>${fl.map((i) => { const q = FS.stats(s, ev, i); return `<tr><td title="${esc(chLabel(s, s.ch[i].name))}">${esc(s.ch[i].label || s.ch[i].name)}</td><td class="n">${f(q.median)}</td><td class="n">${f(q.mean)}</td><td class="n">${f(q.cv, 1)}</td></tr>`; }).join('')}</table>
      <h3>Keywords</h3><div class="kv"><b>Version</b><span>${esc(s.version)}</span><b>Cytometer</b><span>${esc(s.kw.$CYT || '–')}</span><b>Date</b><span>${esc(s.kw.$DATE || '–')}</span><b>Data type</b><span>${esc(s.kw.$DATATYPE || '')}</span></div><button class="btn sm" id="r-kw" style="align-self:flex-start">All keywords…</button>`;
    $('#r-kw', el).onclick = keywords;
  }
  function multiTable() {
    const pops = st.pops.filter((p) => p.parent);
    $('#multi').innerHTML = `<table class="t"><tr><th>Population</th><th>Parent</th>${st.samples.map((s) => `<th class="n">${esc(s.name)}<br><span class="muted">% parent · count</span></th>`).join('')}</tr>${pops.map((p) => `<tr><td>${esc(p.name)}</td><td class="muted">${esc(popById(p.parent).name)}</td>${st.samples.map((s) => { const n = FS.events(s, st.pops, p.id).length, par = FS.events(s, st.pops, p.parent).length; return `<td class="n">${f((100 * n) / (par || 1), 1)} % · ${n.toLocaleString('en-US')}</td>`; }).join('')}</tr>`).join('')}</table>${pops.length ? '' : '<p class="note">No gates yet.</p>'}`;
  }

  /* ---------- dialogs & export ---------- */
  function keywords() { const s = S(); if (!s) return; Kit.dlg({ title: 'Keywords · ' + s.name, width: 640, body: `<table class="t">${Object.keys(s.kw).sort().map((k) => `<tr><td class="mono">${esc(k)}</td><td class="mono" style="white-space:normal;word-break:break-all">${esc(String(s.kw[k]).slice(0, 400))}</td></tr>`).join('')}</table>` }); }
  function compDlg() {
    const s = S(); if (!s) return;
    const fl = s.spill ? s.spill.names : s.ch.filter((c) => !/fsc|ssc|time/i.test(c.name)).map((c) => c.name), m = s.spill ? s.spill.m : fl.map((_, i) => fl.map((_, j) => (i === j ? 1 : 0)));
    Kit.dlg({ title: 'Compensation matrix', width: 140 + fl.length * 92, okLabel: 'Apply to all samples', body: `<p class="note">Row = fluorochrome, column = detector; values are the fraction of signal spilling into each detector (diagonal = 1).</p><table class="t"><tr><th></th>${fl.map((n) => `<th>${esc(n)}</th>`).join('')}</tr>${fl.map((n, i) => `<tr><th>${esc(n)}</th>${fl.map((_, j) => `<td><input type="number" step="0.001" data-m="${i},${j}" value="${m[i][j]}" style="width:78px"></td>`).join('')}</tr>`).join('')}</table>`,
      ok: (d) => { const nm = fl.map((_, i) => fl.map((_, j) => +$(`[data-m="${i},${j}"]`, d).value)); st.samples.forEach((x) => { if (fl.every((n) => chIx(x, n) >= 0)) { x.spill = { names: fl, m: nm }; FS.compensate(x); x.useComp = true; } }); st.comp = true; st.ranges = {}; invalidate(); render(); } });
  }
  function exportStats() {
    if (!st.samples.length) return;
    const pops = st.pops.filter((p) => p.parent), rows = [['Sample', 'Population', 'Parent', 'Count', '% parent', '% total']];
    st.samples.forEach((s) => pops.forEach((p) => { const n = FS.events(s, st.pops, p.id).length, par = FS.events(s, st.pops, p.parent).length; rows.push([s.name, p.name, popById(p.parent).name, n, (100 * n) / (par || 1), (100 * n) / s.n]); }));
    Kit.download('flowscale-statistics.csv', Kit.csv(rows), 'text/csv');
  }
  function exportEventsCsv() { const s = S(); if (!s) return; const ev = FS.events(s, st.pops, st.pop), rows = [s.ch.map((c) => c.name + (c.label ? ' ' + c.label : ''))]; for (let k = 0; k < ev.length; k++) rows.push(s.ch.map((_, p) => FS.col(s, p)[ev[k]])); Kit.download(s.name.replace(/\.fcs$/i, '') + '-' + popById(st.pop).name.replace(/[^\w]+/g, '_') + '.csv', Kit.csv(rows), 'text/csv'); }
  function exportFcs() { const s = S(); if (!s) return; const ev = Array.from(FS.events(s, st.pops, st.pop)); Kit.download(s.name.replace(/\.fcs$/i, '') + '-' + popById(st.pop).name.replace(/[^\w]+/g, '_') + '.fcs', new Blob([FS.writeFcs(s, ev)]), 'application/octet-stream'); }
  function saveGates() { Kit.download('flowscale-gates.json', JSON.stringify({ app: 'FlowScale', pops: st.pops, tf: st.tf }, null, 1), 'application/json'); }
  function loadGates() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
    inp.onchange = async () => { try { const j = JSON.parse(await inp.files[0].text()); if (j.app !== 'FlowScale') throw new Error('Not a FlowScale gating template'); st.pops = j.pops; st.tf = { ...st.tf, ...j.tf }; st.pop = 'all'; nextId = st.pops.length + 100; invalidate(); render(); } catch (e) { Kit.toast(e.message); } };
    inp.click();
  }
  /* a plot of one population on given axes, drawn off-screen in the light theme */
  function snapshotPlot(popId, x, y, kind, tfx, tfy) {
    const keep = { pop: st.pop, x: st.x, y: st.y, kind: st.kind, draft: st.draft, tfx: st.tf[x], tfy: st.tf[y] };
    Object.assign(st, { pop: popId, x, y: y || x, kind, draft: null }); if (tfx) st.tf[x] = tfx; if (tfy && y) st.tf[y] = tfy;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    try { Kit.inLight(() => drawPlot(c)); } finally { st.tf[x] = keep.tfx; if (y) st.tf[y] = keep.tfy; Object.assign(st, { pop: keep.pop, x: keep.x, y: keep.y, kind: keep.kind, draft: keep.draft }); }
    return c;
  }
  function pdfReport() {
    const s = S(); if (!s) return Kit.toast('Open FCS files first.');
    const blocks = [{ kv: [['Samples', st.samples.map((x) => `${x.name} (${x.n.toLocaleString('en-US')} events)`).join(', ')], ['Compensation', s.spill ? (s.useComp ? `applied (${s.spill.names.join(', ')})` : 'available, not applied') : 'none in file'], ['Cytometer', s.kw.$CYT || '–'], ['Populations', String(st.pops.length - 1)]] }];
    /* gating plots of the active sample: one per parent population and axis pair */
    blocks.push({ h: `Gating · ${s.name}` });
    const figs = [];
    st.pops.forEach((p) => {
      const groups = {}; children(p.id).forEach((c) => { const g = c.gate, k = [g.xc, g.yc || '', g.xt, g.yt || ''].join('|'); (groups[k] = groups[k] || g); });
      Object.values(groups).forEach((g) => figs.push({ p, c: snapshotPlot(p.id, g.xc, g.yc, g.yc ? 'density' : 'hist', { t: g.xt, c: g.xcf || 150 }, g.yc ? { t: g.yt, c: g.ycf || 150 } : null) }));
    });
    figs.forEach((q) => blocks.push({ fig: q.c, w: 0.5, caption: `Parent: ${q.p.name} (${FS.events(s, st.pops, q.p.id).length.toLocaleString('en-US')} events)` }));
    if (!figs.length) blocks.push({ p: 'No gates yet.', muted: true });
    const pops = st.pops.filter((p) => p.parent);
    if (pops.length) {
      blocks.push({ pagebreak: true }, { h: 'Populations across samples' });
      blocks.push({ table: { head: ['Population', 'Parent', ...st.samples.map((x) => x.name + ' % parent'), ...st.samples.map((x) => x.name + ' count')], rows: pops.map((p) => [p.name, popById(p.parent).name, ...st.samples.map((x) => f((100 * FS.events(x, st.pops, p.id).length) / (FS.events(x, st.pops, p.parent).length || 1), 1)), ...st.samples.map((x) => FS.events(x, st.pops, p.id).length.toLocaleString('en-US'))]) } });
    }
    const ev = FS.events(s, st.pops, st.pop), fl = s.ch.map((_, i) => i).filter((i) => !/time/i.test(s.ch[i].name));
    blocks.push({ h: `Channel statistics · ${popById(st.pop).name} · ${s.name}` }, { table: { head: ['Channel', 'Marker', 'Median', 'Mean', 'CV %'], rows: fl.map((i) => { const q = FS.stats(s, ev, i); return [s.ch[i].name, s.ch[i].label || '', f(q.median), f(q.mean), f(q.cv, 1)]; }) } });
    blocks.push({ h: 'Gate definitions' }, { table: { head: ['Population', 'Parent', 'Type', 'X', 'Y'], rows: pops.map((p) => [p.name, popById(p.parent).name, p.gate.type, `${p.gate.xc} (${FS.TF[p.gate.xt].name})`, p.gate.yc ? `${p.gate.yc} (${FS.TF[p.gate.yt].name})` : '']) } });
    Kit.PDF.report({ title: 'Flow cytometry report', subtitle: `${st.samples.length} sample(s) · ${new Date().toLocaleString('en-GB')}`, file: 'flowscale-report', blocks });
  }
  function helpDlg() {
    Kit.dlg({ title: 'How FlowScale works', width: 640, body: `<div class="legal"><h4>Reading files</h4><p>FCS 2.0/3.0/3.1 list-mode data are read in the browser. Integer data honour $PnR bit masks and $PnE log amplification. The spillover matrix ($SPILLOVER or SPILL) is applied as observed × S⁻¹.</p>
      <h4>Scales</h4><p>Linear, log10, and arcsinh(x / cofactor), a biexponential-style scale that shows negative and positive events together; cofactor 150 suits most modern instruments.</p>
      <h4>Gates</h4><p>Rectangles, polygons, quadrants and histogram ranges are stored in the plotted scale together with their channels, so a gating template applies identically to every sample. Each population is a subset of its parent.</p>
      <h4>Statistics</h4><p>Count, % of parent and % of total for every population and sample; median, mean and CV per channel for the selected population.</p></div>` });
  }

  render();
  if (/[?&]demo/.test(location.search)) demo();
})();
