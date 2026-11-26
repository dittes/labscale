/* GelScale UI: image view with editable lanes, band table, ladder sizing, normalised densitometry and an analysis log. */
(function () {
  'use strict';
  const { $, esc, f } = Kit;
  const st = { src: null, G: null, raw: null, name: '', hash: '', invert: true, nLanes: 0, lanes: [], radius: 25, prom: 0.08, tol: 8, ladderLane: 0, ladder: Object.keys(GS.LADDERS)[2], ladderOn: true, sel: 0, target: -1, control: -1, refLane: 1, log: [] };
  const hist = [];
  const snap = () => { hist.push(JSON.stringify(st.lanes)); if (hist.length > 50) hist.shift(); };
  function undo() { if (!hist.length) return Kit.toast('Nothing to undo'); st.lanes = JSON.parse(hist.pop()); log('Undo'); render(); }
  addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !Kit.typing(e)) { e.preventDefault(); undo(); } });
  const log = (s) => { st.log.push(new Date().toISOString().slice(11, 19) + '  ' + s); };

  Kit.init({
    app: 'GelScale', key: 'gs', accept: 'image/png,image/jpeg,image/webp,image/bmp,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff', dropText: 'Drop a gel or blot image', onFiles, onTheme: render,
    report: pdfReport, keys: [['⌘Z / Ctrl+Z', 'Undo the last lane change'], ['Drag inside a lane', 'Move the lane'], ['Drag a lane edge', 'Resize the lane']],
    menus: {
      File: () => [{ l: 'Open…', h: '⌘O', f: Kit.openFiles }, { l: 'Load western blot demo', f: demo }, '-', { l: 'PDF report', h: '⌘P', f: () => Kit.safe(pdfReport) }, { l: 'Export results (CSV)', f: exportCsv }, { l: 'Export annotated image (PNG)', f: exportPng }, { l: 'Export analysis log (.txt)', f: exportLog }],
      Edit: () => [{ l: 'Undo', h: '⌘Z', f: undo }],
      Image: () => [{ l: (st.invert ? '✓ ' : '   ') + 'Bands are dark on a light background', f: () => { st.invert = !st.invert; log('Invert set to ' + st.invert); prep(); } }, { l: 'Rotate 90°', f: () => rotate() }, { l: 'Flip horizontally', f: () => flip() }],
      Lanes: () => [{ l: 'Detect lanes automatically', f: () => { detect(0); } }, { l: 'Set number of lanes…', f: setLanes }, { l: 'Add a lane', f: () => { snap(); const L = st.lanes[st.lanes.length - 1] || { x0: 10, x1: 60 }; const w = L.x1 - L.x0; st.lanes.push({ x0: Math.min(st.G.w - w - 1, L.x1 + 10), x1: Math.min(st.G.w - 1, L.x1 + 10 + w), name: 'Lane ' + (st.lanes.length + 1) }); log('Lane added'); render(); } }, { l: 'Remove selected lane', f: () => { snap(); st.lanes.splice(st.sel, 1); st.sel = 0; log('Lane removed'); render(); } }],
      Help: () => [{ l: 'How GelScale measures', f: helpDlg }],
    },
  });

  async function onFiles(files) {
    const file = files[0];
    if (/\.tiff?$/i.test(file.name)) { const c = await tiffToCanvas(await file.arrayBuffer()).catch((e) => { Kit.toast(e.message, 5000); return null; }); if (c) load(c, file.name, await hash(await file.arrayBuffer())); return; }
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = async () => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); load(c, file.name, await hash(await file.arrayBuffer())); URL.revokeObjectURL(url); };
    img.onerror = () => Kit.toast('This image format cannot be read by the browser.');
    img.src = url;
  }
  async function hash(buf) { try { const h = await crypto.subtle.digest('SHA-256', buf); return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join(''); } catch (e) { return 'unavailable'; } }
  /* uncompressed 8/16-bit greyscale TIFF (common for blot imagers) */
  async function tiffToCanvas(buf) {
    const dv = new DataView(buf), le = dv.getUint16(0) === 0x4949, u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
    if (u16(2) !== 42) throw new Error('Not a TIFF file');
    const ifd = u32(4), n = u16(ifd), tag = {};
    for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12, t = u16(e), ty = u16(e + 2), cnt = u32(e + 4), v = ty === 3 && cnt === 1 ? u16(e + 8) : u32(e + 8); tag[t] = { v, cnt, ty, off: e + 8 }; }
    const W = tag[256].v, H = tag[257].v, bps = tag[258] ? (tag[258].cnt === 1 ? tag[258].v : u16(tag[258].v)) : 8, comp = tag[259] ? tag[259].v : 1, spp = tag[277] ? tag[277].v : 1;
    if (comp !== 1) throw new Error('Compressed TIFF is not supported; export the image as uncompressed TIFF or PNG.');
    const so = tag[273], strips = so.cnt === 1 ? [so.v] : Array.from({ length: so.cnt }, (_, i) => (so.ty === 3 ? u16(so.v + 2 * i) : u32(so.v + 4 * i)));
    const vals = new Float32Array(W * H); let k = 0; const step = (bps / 8) * spp;
    for (const s of strips) { let p = s; while (k < W * H && p + step <= buf.byteLength) { vals[k++] = bps === 16 ? u16(p) : dv.getUint8(p); p += step; if (k % W === 0 && strips.length > 1 && (k / W) % ((tag[278] && tag[278].v) || H) === 0) break; } }
    let mx = 0; for (const v of vals) if (v > mx) mx = v;
    const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d'), im = ctx.createImageData(W, H);
    const inv = tag[262] && tag[262].v === 0;
    for (let i = 0; i < W * H; i++) { let g = Math.round((255 * vals[i]) / (mx || 1)); if (inv) g = 255 - g; im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = g; im.data[4 * i + 3] = 255; }
    ctx.putImageData(im, 0, 0); return c;
  }
  function load(canvas, name, h) {
    st.src = canvas; st.name = name; st.hash = h; st.log = []; st.target = st.control = -1;
    log(`Image “${name}” ${canvas.width}×${canvas.height} px, SHA-256 ${h}`);
    st.invert = GS.guessInvert(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
    log('Band polarity guessed: ' + (st.invert ? 'dark bands on light background (inverted for measuring)' : 'bright bands on dark background'));
    prep(); detect(0);
  }
  function prep() { const im = st.src.getContext('2d').getImageData(0, 0, st.src.width, st.src.height); st.G = GS.toGrey(im, st.invert); st.rawMax = GS.toGrey(im, false); render(); }
  function detect(n) { if (st.lanes.length) snap(); const r = GS.detectLanes(st.G, n); st.lanes = r.lanes.map((l, i) => ({ ...l, name: st.names && st.names[i] ? st.names[i] : 'Lane ' + (i + 1) })); st.sel = 0; log(`Lanes ${n ? 'set to ' + n : 'detected automatically'}: ${st.lanes.length}`); render(); }
  function setLanes() { Kit.dlg({ title: 'Number of lanes', okLabel: 'Apply', body: `<label class="f">Lanes <input id="nl" type="number" min="1" max="60" value="${st.lanes.length || 10}"></label>`, ok: (d) => detect(+$('#nl', d).value) }); }
  function rotate() { const s = st.src, c = document.createElement('canvas'); c.width = s.height; c.height = s.width; const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(s, 0, 0); st.src = c; log('Rotated 90°'); prep(); detect(0); }
  function flip() { const s = st.src, c = document.createElement('canvas'); c.width = s.width; c.height = s.height; const x = c.getContext('2d'); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(s, 0, 0); st.src = c; log('Flipped horizontally'); prep(); detect(0); }
  function demo() { const d = GS.demo(); st.names = d.names; load(d.canvas, 'demo-western-blot.png', 'synthetic'); st.ladder = d.ladder; st.ladderLane = 0; st.refLane = 1; st.names = null; analyse(); autoRows(); render(); Kit.toast('Demo: target time course with a loading-control strip below'); }

  /* ---------- analysis ---------- */
  function analyse() {
    const G = st.G; if (!G) return null;
    const lanes = st.lanes.map((L) => { const p = GS.laneProfile(G, L, 0, G.h - 1), bg = GS.background(p, st.radius), bands = GS.findBands(p, bg, st.prom); bands.forEach((b) => (b.area = GS.integrate(p, bg, b.a, b.b))); return { L, p, bg, bands }; });
    /* group bands of different lanes into rows by migration distance */
    const all = []; lanes.forEach((l, li) => l.bands.forEach((b) => all.push({ li, b })));
    all.sort((a, b) => a.b.y - b.b.y);
    const rows = [];
    all.forEach((e) => { const r = rows.find((r) => Math.abs(r.y - e.b.y) <= st.tol && !r.cells[e.li]); if (r) { r.cells[e.li] = e.b; r.ys.push(e.b.y); r.y = Kit.mean(r.ys); } else { const cells = {}; cells[e.li] = e.b; rows.push({ y: e.b.y, ys: [e.b.y], cells }); } });
    rows.sort((a, b) => a.y - b.y);
    /* ladder */
    let cal = null; const lad = GS.LADDERS[st.ladder], ll = lanes[st.ladderLane];
    if (st.ladderOn && ll && lad) { const bs = [...ll.bands].sort((a, b) => b.h - a.h).slice(0, lad.length).sort((a, b) => a.y - b.y); if (bs.length >= 3) { const pts = bs.map((b, i) => ({ y: b.y, size: lad[i] })); cal = GS.calibrate(pts); cal.pts = pts; } }
    rows.forEach((r) => { r.size = cal && r.y >= cal.ymin - 5 && r.y <= cal.ymax + 5 ? cal.f(r.y) : NaN; });
    /* saturation: raw pixels at the extreme inside band areas */
    const sat = {}; lanes.forEach((l, li) => l.bands.forEach((b) => { let n = 0, tot = 0; for (let y = b.a; y <= b.b; y++) for (let x = l.L.x0; x <= l.L.x1; x++) { const v = st.rawMax.g[y * G.w + x]; tot++; if (st.invert ? v <= 0.004 : v >= 0.996) n++; } if (n / tot > 0.02) sat[li + ':' + b.y] = n / tot; }));
    st.A = { lanes, rows, cal, sat };
    return st.A;
  }
  function autoRows() { const A = st.A; if (!A || !A.rows.length) return; const full = A.rows.map((r, i) => ({ i, n: Object.keys(r.cells).filter((k) => +k !== st.ladderLane).length, s: Object.values(r.cells).reduce((a, b) => a + b.area, 0) })).filter((x) => x.n >= Math.max(2, st.lanes.length - 2)).sort((a, b) => b.s - a.s); if (full.length >= 2) { const two = full.slice(0, 2).sort((a, b) => A.rows[a.i].y - A.rows[b.i].y); st.target = two[0].i; st.control = two[1].i; log(`Target band row ${st.target + 1}, loading control row ${st.control + 1} (auto)`); } }

  /* ---------- rendering ---------- */
  function render() {
    renderSide();
    if (!st.G) { $('#main').innerHTML = `<div class="card empty" style="max-width:none"><img src="favicon.svg" alt=""><h1>Bands in, numbers out.</h1><p>Open a gel or western blot image. GelScale finds lanes and bands, sizes them against the ladder, measures band intensity above background and normalises to your loading control. Every step is written to an analysis log that goes with your results.</p><div class="row"><button class="btn primary" id="go-demo">Try the western blot demo</button><button class="btn" id="go-open">Open image…</button></div><p class="note">PNG, JPEG, WebP, BMP and uncompressed 8/16-bit TIFF. Use the original, unadjusted image from the imager for quantification.</p></div>`; $('#go-demo').onclick = demo; $('#go-open').onclick = Kit.openFiles; return; }
    const A = analyse();
    $('#main').innerHTML = `<div class="card"><h2>${esc(st.name)} <span class="chip">${st.G.w} × ${st.G.h}</span><span class="note" style="margin-left:10px">Drag a lane to move it, drag its edge to resize</span>${Kit.figButtons('stage', 'gelscale-annotated', true)}</h2><div id="stage"><canvas id="cv"></canvas></div></div>
      <div class="grid2"><div class="card" id="fig-prof"><h2>Lane profile: ${esc(st.lanes[st.sel] ? st.lanes[st.sel].name : '–')}${Kit.figButtons('fig-prof', 'lane-profile')}</h2><div id="prof"></div></div>
      <div class="card" id="fig-lad"><h2>Ladder${Kit.figButtons('fig-lad', 'ladder-calibration')}</h2><div id="lad"></div></div></div>
      <div class="card"><h2>Bands<span class="spacer"></span><button class="btn sm" id="csv">Export CSV</button></h2><p class="note">Click a row’s <b>T</b> to make it the target band and <b>LC</b> for the loading control. Intensities are integrated above the local background.</p><div class="scroll" id="bands"></div></div>
      <div class="card" id="normc"></div>
      <div class="card"><h2>Analysis log</h2><div class="log">${esc(st.log.join('\n'))}</div></div>`;
    draw(); profile(); ladder(); bandTable(); norm();
    $('#csv').onclick = exportCsv;
    Kit.status(`${st.lanes.length} lanes · ${A.rows.length} band rows${A.cal ? ' · ladder R² ' + f(A.cal.r2, 4) : ''}${Object.keys(A.sat).length ? ' · ⚠ saturated bands' : ''}`);
  }
  function renderSide() {
    const s = $('#side');
    s.innerHTML = `<div class="row"><button class="btn sm" id="s-open">Open image…</button><button class="btn sm" id="s-demo">Demo</button></div>` + (st.G ? `
      <h3>Image</h3><label class="f inline"><input type="checkbox" id="s-inv" ${st.invert ? 'checked' : ''}> Dark bands on light background</label>
      <h3>Lanes</h3><div class="row"><button class="btn sm" id="s-det">Auto-detect</button><button class="btn sm" id="s-n">Set number…</button></div>
      <div class="list">${st.lanes.map((L, i) => `<div class="it ${i === st.sel ? 'on' : ''}" data-l="${i}"><span class="sw" style="background:${i === st.ladderLane ? '#e8590c' : Kit.PAL[0]}"></span><input class="nm" data-nm="${i}" value="${esc(L.name)}"><span class="muted">${L.x1 - L.x0 + 1}px</span></div>`).join('')}</div>
      <h3>Bands</h3><label class="f">Background radius (px) <input type="number" id="s-r" value="${st.radius}" min="3"></label><label class="f">Minimum band height (% of lane max) <input type="number" id="s-p" value="${Math.round(st.prom * 100)}" min="1" max="90"></label><label class="f">Row tolerance (px) <input type="number" id="s-t" value="${st.tol}" min="1"></label>
      <h3>Ladder</h3><label class="f inline"><input type="checkbox" id="s-lo" ${st.ladderOn ? 'checked' : ''}> Size bands with a ladder</label><label class="f">Ladder lane <select id="s-ll">${st.lanes.map((L, i) => `<option value="${i}" ${i === st.ladderLane ? 'selected' : ''}>${esc(L.name)}</option>`).join('')}</select></label><label class="f">Ladder <select id="s-lt">${Object.keys(GS.LADDERS).map((k) => `<option ${k === st.ladder ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
      <h3>Normalisation</h3><label class="f">Reference lane (= 1.0) <select id="s-ref">${st.lanes.map((L, i) => `<option value="${i}" ${i === st.refLane ? 'selected' : ''}>${esc(L.name)}</option>`).join('')}</select></label>` : '');
    $('#s-open', s).onclick = Kit.openFiles; $('#s-demo', s).onclick = demo;
    if (!st.G) return;
    const ch = (id, fn, msg) => ($('#' + id, s).onchange = (e) => { fn(e.target); log(msg(e.target)); render(); });
    $('#s-inv', s).onchange = (e) => { st.invert = e.target.checked; log('Invert set to ' + st.invert); prep(); };
    $('#s-det', s).onclick = () => detect(0); $('#s-n', s).onclick = setLanes;
    ch('s-r', (e) => (st.radius = Math.max(3, +e.value)), (e) => 'Background radius ' + e.value + ' px');
    ch('s-p', (e) => (st.prom = +e.value / 100), (e) => 'Minimum band height ' + e.value + ' %');
    ch('s-t', (e) => (st.tol = +e.value), (e) => 'Row tolerance ' + e.value + ' px');
    ch('s-lo', (e) => (st.ladderOn = e.checked), (e) => 'Ladder sizing ' + (e.checked ? 'on' : 'off'));
    ch('s-ll', (e) => (st.ladderLane = +e.value), (e) => 'Ladder lane ' + (+e.value + 1));
    ch('s-lt', (e) => (st.ladder = e.value), (e) => 'Ladder ' + e.value);
    ch('s-ref', (e) => (st.refLane = +e.value), (e) => 'Reference lane ' + (+e.value + 1));
    s.querySelectorAll('[data-l]').forEach((el) => (el.onclick = (e) => { if (e.target.tagName === 'INPUT') return; st.sel = +el.dataset.l; render(); }));
    s.querySelectorAll('[data-nm]').forEach((el) => (el.onchange = () => { st.lanes[+el.dataset.nm].name = el.value; render(); }));
  }
  function draw() {
    const cv = $('#cv'), A = st.A; cv.width = st.G.w; cv.height = st.G.h; const x = cv.getContext('2d');
    x.drawImage(st.src, 0, 0); const lw = Math.max(1, st.G.w / 500);
    st.lanes.forEach((L, i) => {
      x.strokeStyle = i === st.ladderLane ? '#e8590c' : i === st.sel ? '#2563eb' : 'rgba(37,99,235,.55)'; x.lineWidth = (i === st.sel ? 2.5 : 1.3) * lw;
      x.strokeRect(L.x0 + 0.5, 0.5, L.x1 - L.x0, st.G.h - 1);
      x.fillStyle = 'rgba(37,99,235,.9)'; x.font = `${Math.round(11 * lw)}px sans-serif`; x.fillText(String(i + 1), L.x0 + 3, 12 * lw);
      A.lanes[i].bands.forEach((b) => { const isT = st.target >= 0 && A.rows[st.target].cells[i] === b, isC = st.control >= 0 && A.rows[st.control].cells[i] === b; x.strokeStyle = isT ? '#2563eb' : isC ? '#2f9e44' : 'rgba(232,89,12,.8)'; x.lineWidth = (isT || isC ? 2 : 1) * lw; x.strokeRect(L.x0 + 2, b.a, L.x1 - L.x0 - 4, b.b - b.a); if (A.sat[i + ':' + b.y]) { x.fillStyle = 'rgba(209,52,74,.35)'; x.fillRect(L.x0 + 2, b.a, L.x1 - L.x0 - 4, b.b - b.a); } });
    });
    let drag = null;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    cv.onpointerdown = (e) => {
      const [px] = pos(e), tol = 6 * cv.width / cv.getBoundingClientRect().width;
      for (let i = 0; i < st.lanes.length; i++) { const L = st.lanes[i]; if (Math.abs(px - L.x0) < tol) { drag = { i, m: 'l' }; break; } if (Math.abs(px - L.x1) < tol) { drag = { i, m: 'r' }; break; } if (px > L.x0 && px < L.x1) { drag = { i, m: 'move', d: px - L.x0 }; break; } }
      if (drag) { snap(); st.sel = drag.i; cv.setPointerCapture(e.pointerId); }
    };
    cv.onpointermove = (e) => { if (!drag) return; const [px] = pos(e), L = st.lanes[drag.i], w = L.x1 - L.x0; if (drag.m === 'l') L.x0 = Math.round(Math.min(px, L.x1 - 4)); else if (drag.m === 'r') L.x1 = Math.round(Math.max(px, L.x0 + 4)); else { L.x0 = Math.round(Kit.clamp(px - drag.d, 0, st.G.w - 1 - w)); L.x1 = L.x0 + w; } drag.moved = true; x.drawImage(st.src, 0, 0); st.lanes.forEach((M) => { x.strokeStyle = 'rgba(37,99,235,.8)'; x.lineWidth = 1.5 * lw; x.strokeRect(M.x0 + 0.5, 0.5, M.x1 - M.x0, st.G.h - 1); }); };
    cv.onpointerup = () => { if (drag) { if (!drag.moved) hist.pop(); if (drag.moved) log(`Lane ${drag.i + 1} adjusted to x ${st.lanes[drag.i].x0}–${st.lanes[drag.i].x1}`); drag = null; render(); } };
  }
  function profile() {
    const l = st.A.lanes[st.sel]; if (!l) return;
    const ys = l.p.map((_, i) => i);
    $('#prof').innerHTML = Kit.plot({ w: 560, h: 300, xlab: 'Migration (px from top)', ylab: 'Intensity', legend: true, series: [{ x: ys, y: l.p, type: 'line', name: 'Profile', color: Kit.PAL[0] }, { x: ys, y: l.bg, type: 'line', name: 'Background', color: Kit.PAL[9], dash: '4 3' }], bands: l.bands.map((b) => ({ x0: b.a, x1: b.b, color: Kit.PAL[1], op: 0.18 })) });
  }
  function ladder() {
    const c = st.A.cal;
    if (!c) { $('#lad').innerHTML = `<p class="note">${st.ladderOn ? 'Fewer than three ladder bands were found in the ladder lane. Check the lane choice and the minimum band height.' : 'Ladder sizing is off.'}</p>`; return; }
    const ys = []; for (let y = c.ymin; y <= c.ymax; y += (c.ymax - c.ymin) / 80) ys.push(y);
    $('#lad').innerHTML = Kit.plot({ w: 520, h: 260, logy: true, xlab: 'Migration (px)', ylab: 'Size', series: [{ x: c.pts.map((p) => p.y), y: c.pts.map((p) => p.size), type: 'scatter', color: Kit.PAL[1] }, { x: ys, y: ys.map(c.f), type: 'line', color: Kit.PAL[1] }] }) + `<p class="note">${c.deg === 3 ? 'Cubic' : 'Linear'} fit of log size vs migration, R² ${f(c.r2, 4)}. The strongest ${c.pts.length} bands of the ladder lane were matched to the ${esc(st.ladder)} sizes in order; sizes outside the ladder range are not extrapolated.</p>`;
  }
  function bandTable() {
    const A = st.A, unit = /protein/i.test(st.ladder) ? 'kDa' : 'bp';
    let h = `<table class="t"><tr><th></th><th>Row</th><th class="n">y (px)</th><th class="n">Size (${unit})</th>${st.lanes.map((L) => `<th class="n">${esc(L.name)}</th>`).join('')}</tr>`;
    A.rows.forEach((r, ri) => {
      h += `<tr class="${ri === st.target ? 'tgt' : ri === st.control ? 'lc' : ''}"><td class="pick"><button class="btn sm ${ri === st.target ? 'on' : ''}" data-t="${ri}">T</button> <button class="btn sm ${ri === st.control ? 'on' : ''}" data-c="${ri}">LC</button></td><td>${ri + 1}</td><td class="n">${Math.round(r.y)}</td><td class="n">${f(r.size)}</td>` +
        st.lanes.map((_, li) => { const b = r.cells[li]; return `<td class="n">${b ? f(b.area) + (A.sat[li + ':' + b.y] ? ' <span class="chip bad" title="Saturated pixels: the value underestimates the real amount">sat</span>' : '') : ''}</td>`; }).join('') + '</tr>';
    });
    $('#bands').innerHTML = h + '</table>';
    $('#bands').querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { st.target = +b.dataset.t; log('Target band row ' + (st.target + 1)); render(); }));
    $('#bands').querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { st.control = +b.dataset.c; log('Loading control row ' + (st.control + 1)); render(); }));
  }
  function normRows() {
    const A = st.A; if (st.target < 0 || !A.rows[st.target]) return null;
    const T = A.rows[st.target], C = st.control >= 0 ? A.rows[st.control] : null;
    const out = st.lanes.map((L, i) => { const t = T.cells[i], c = C && C.cells[i]; return { name: L.name, i, t: t ? t.area : NaN, c: c ? c.area : NaN, ratio: t && c ? t.area / c.area : t && !C ? t.area : NaN }; }).filter((r) => r.i !== st.ladderLane);
    const ref = out.find((r) => r.i === st.refLane) || out.find((r) => Number.isFinite(r.ratio));
    out.forEach((r) => (r.rel = ref ? r.ratio / ref.ratio : NaN));
    return out;
  }
  function norm() {
    const el = $('#normc'), N = normRows();
    if (!N) { el.innerHTML = '<h2>Normalised intensities</h2><p class="note">Pick a target band row (T) and, for western blots, a loading-control row (LC).</p>'; return; }
    el.innerHTML = `<h2>Normalised intensities${Kit.figButtons('fig-norm', 'normalised')}</h2><div class="grid2"><div id="fig-norm">${Kit.bars({ cats: N.map((r) => r.name), groups: [{ name: 'Relative', vals: N.map((r) => r.rel) }], ylab: 'Target / loading control (relative)', hline: 1, w: 560, h: 300 })}</div>
      <table class="t" style="align-self:start"><tr><th>Lane</th><th class="n">Target</th><th class="n">Loading control</th><th class="n">Ratio</th><th class="n">Relative</th></tr>${N.map((r) => `<tr><td>${esc(r.name)}</td><td class="n">${f(r.t)}</td><td class="n">${f(r.c)}</td><td class="n">${f(r.ratio)}</td><td class="n"><b>${f(r.rel, 3)}</b></td></tr>`).join('')}</table></div>
      <p class="note">Relative = (target / loading control) divided by the same ratio in ${esc(st.lanes[st.refLane] ? st.lanes[st.refLane].name : 'the reference lane')}. Densitometry is only linear below saturation; bands marked “sat” must not be quantified.</p>`;
  }

  /* ---------- export ---------- */
  function exportCsv() {
    if (!st.A) return Kit.toast('Open an image first.');
    const A = st.A, rows = [['Row', 'y (px)', 'Size', ...st.lanes.map((L) => L.name)]];
    A.rows.forEach((r, i) => rows.push([i + 1 + (i === st.target ? ' (target)' : i === st.control ? ' (loading control)' : ''), Math.round(r.y), r.size, ...st.lanes.map((_, li) => (r.cells[li] ? r.cells[li].area : ''))]));
    const N = normRows(); if (N) { rows.push([]); rows.push(['Lane', 'Target', 'Loading control', 'Ratio', 'Relative']); N.forEach((r) => rows.push([r.name, r.t, r.c, r.ratio, r.rel])); }
    rows.push([]); rows.push(['Analysis log']); st.log.forEach((l) => rows.push([l]));
    Kit.download('gelscale-results.csv', Kit.csv(rows), 'text/csv');
  }
  function exportPng() { const cv = $('#cv'); if (!cv) return; cv.toBlob((b) => Kit.download('gelscale-annotated.png', b)); }
  function exportLog() { Kit.download('gelscale-log.txt', st.log.join('\n') + '\n', 'text/plain'); }
  function pdfReport() {
    if (!st.A) return Kit.toast('Open an image first.');
    const A = st.A, N = normRows(), unit = /protein/i.test(st.ladder) ? 'kDa' : 'bp', sat = Object.keys(A.sat).length;
    Kit.PDF.report({ title: 'Gel / blot densitometry', subtitle: `${st.name} · ${st.G.w} × ${st.G.h} px · ${st.lanes.length} lanes · ${new Date().toLocaleString('en-GB')}`, file: 'gelscale-report', blocks: [
      { kv: [['Image', st.name], ['SHA-256', st.hash], ['Band polarity', st.invert ? 'dark bands on light background' : 'bright bands on dark background'], ['Background radius', st.radius + ' px'], ['Minimum band height', Math.round(st.prom * 100) + ' % of lane maximum'], ['Ladder', st.ladderOn ? `${st.ladder} in ${st.lanes[st.ladderLane] ? st.lanes[st.ladderLane].name : '–'}${A.cal ? ', R² ' + f(A.cal.r2, 4) : ''}` : 'not used'], ['Reference lane', st.lanes[st.refLane] ? st.lanes[st.refLane].name : '–']] },
      { flags: sat ? [{ level: 'bad', text: `${sat} band(s) contain saturated pixels; their intensities are underestimated and should not be quantified.` }] : [{ level: 'ok', text: 'No saturated bands.' }] },
      { fig: $('#cv'), w: 0.9, caption: 'Annotated image: lanes (blue, ladder orange), detected bands, target (blue) and loading control (green); red fill marks saturation.' },
      N ? { h: 'Normalised intensities' } : null,
      N ? { fig: document.querySelector('#fig-norm svg'), w: 0.8 } : null,
      N ? { table: { head: ['Lane', 'Target', 'Loading control', 'Ratio', 'Relative'], rows: N.map((r) => [r.name, f(r.t), f(r.c), f(r.ratio), f(r.rel, 3)]) } } : null,
      { h: 'All band rows' },
      { table: { head: ['Row', 'y (px)', `Size (${unit})`, ...st.lanes.map((L) => L.name)], rows: A.rows.map((r, i) => [String(i + 1) + (i === st.target ? ' T' : i === st.control ? ' LC' : ''), Math.round(r.y), f(r.size), ...st.lanes.map((_, li) => (r.cells[li] ? f(r.cells[li].area) + (A.sat[li + ':' + r.cells[li].y] ? ' sat' : '') : ''))]) } },
      A.cal ? { fig: document.querySelector('#fig-lad svg'), w: 0.6, caption: 'Ladder calibration: log size vs migration.' } : null,
      { h: 'Analysis log' }, ...st.log.map((l) => ({ p: l, muted: true })),
    ] });
  }
  function helpDlg() {
    Kit.dlg({ title: 'How GelScale measures', width: 640, body: `<div class="legal"><h4>Lanes</h4><p>The image is converted to luminance (inverted when bands are dark). Lanes are the runs of the column-intensity profile above 25 % of its range; with a fixed lane count they are spread evenly over the occupied width. Lanes can be moved and resized by dragging.</p>
      <h4>Bands and background</h4><p>Each lane’s profile is the mean of the central 70 % of its width. The background is a rolling minimum followed by a rolling maximum (an opening, like a rolling ball) with the chosen radius. Bands are local maxima above the minimum height; their area is integrated above background down to 5 % of the peak. Bands at similar heights in different lanes form rows.</p>
      <h4>Sizing</h4><p>The strongest bands of the ladder lane are matched in order to the ladder sizes. log10(size) is fitted against migration (cubic with five or more points). Sizes are not extrapolated beyond the ladder.</p>
      <h4>Reproducibility</h4><p>The analysis log records the image file name and SHA-256 hash and every setting and manual change, and is included in the CSV export.</p></div>` });
  }

  render();
  if (/[?&]demo/.test(location.search)) demo();
})();
