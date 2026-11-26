/* SpectraScale UI: spectrum list, processing panel, zoomable overlay plot, peaks, integrals and Beer–Lambert calibration. */
(function () {
  'use strict';
  const { $, esc, f } = Kit;
  const st = {
    specs: [], cur: 0, xlim: null, tool: 'zoom', regions: [], stack: 0, peakFrac: 0.05, showPeaks: true, intRef: 1,
    opt: { ymode: 'asis', xconv: false, smooth: 0, sgOrder: 2, deriv: 0, base: 'none', lam: 7, p: 0.01, deg: 3, norm: 'none', normX: NaN, shift: 0 },
    beer: { x: NaN, path: 1, conc: {} },
  };
  const PW = 760, PH = 420, ML = 62, MR = 16;

  Kit.init({
    app: 'SpectraScale', key: 'sp', accept: '.jdx,.dx,.jcamp,.csv,.txt,.tsv,.asc,.prn', dropText: 'Drop JCAMP-DX or CSV spectra',
    onFiles, onTheme: render, report: pdfReport, keys: [['Drag on the plot', 'Zoom (or integrate with the Integrate tool)'], ['Z', 'Full range'], ['I', 'Integrate tool'], ['B', 'Show / hide the baseline on the raw data']],
    menus: {
      File: () => [{ l: 'Open…', h: '⌘O', f: Kit.openFiles }, { l: 'Paste data…', f: pasteDlg }, { l: 'Load demo spectra', f: demo }, '-', { l: 'PDF report', h: '⌘P', f: () => Kit.safe(pdfReport) }, { l: 'Export visible spectra (CSV)', f: exportCsv }, { l: 'Export active spectrum (JCAMP-DX)', f: exportJdx }, { l: 'Export peak table (CSV)', f: exportPeaks }],
      Edit: () => [{ l: 'Rename active spectrum…', f: renameSpec }, { l: 'Remove active spectrum', f: removeSpec }, { l: 'Difference: active − next visible', f: diffSpec }],
      View: () => [{ l: (st.showBase ? '✓ ' : '   ') + 'Show baseline on the raw data', h: 'B', f: () => { st.showBase = !st.showBase; render(); } }, { l: 'Zoom to all', h: 'Z', f: () => { st.xlim = null; render(); } }, { l: 'Zoom tool (drag)', f: () => setTool('zoom') }, { l: 'Integration tool (drag)', f: () => setTool('integrate') }, { l: 'Crop to current view', f: () => { if (st.xlim) { st.opt.crop = st.xlim.slice().sort((a, b) => a - b); render(); } } }, { l: 'Remove crop', f: () => { st.opt.crop = null; render(); } }, '-', { l: (st.showPeaks ? '✓ ' : '   ') + 'Show peak labels', f: () => { st.showPeaks = !st.showPeaks; render(); } }],
      Help: () => [{ l: 'How SpectraScale processes', f: helpDlg }],
    },
  });
  addEventListener('keydown', (e) => { if (Kit.typing(e) || e.metaKey || e.ctrlKey) return; if (e.key === 'z') { st.xlim = null; render(); } if (e.key === 'i') setTool('integrate'); if (e.key === 'b') { st.showBase = !st.showBase; render(); } if (e.key === 'Escape') setTool('zoom'); });
  const setTool = (t) => { st.tool = t; render(); };

  async function onFiles(files) {
    for (const file of files) {
      try {
        const txt = await file.text();
        const list = /##TITLE=/i.test(txt) ? SP.parseJcamp(txt, file.name) : SP.parseText(txt, file.name.replace(/\.\w+$/, ''));
        add(list); Kit.toast(`${file.name}: ${list.length} spectrum/spectra, ${list[0].x.length} points`);
      } catch (e) { Kit.toast(file.name + ': ' + e.message, 5000); }
    }
    render();
  }
  function add(list) { list.forEach((s) => { s.on = true; s.color = Kit.PAL[st.specs.length % 10]; st.specs.push(s); }); st.cur = st.specs.length - 1; st.xlim = null; st.regions = []; }
  function pasteDlg() { Kit.dlg({ title: 'Paste spectrum data', width: 600, okLabel: 'Add', body: `<p class="note">Two or more columns: x first, then one column per spectrum. A header row with names and units (e.g. “Wavelength (nm)”) is used when present.</p><textarea id="pd" rows="12"></textarea>`, ok: (d) => { try { add(SP.parseText($('#pd', d).value, 'Pasted')); render(); } catch (e) { Kit.toast(e.message); return false; } } }); }
  function demo() { st.specs = []; add(SP.demo()); st.cur = 6; st.specs.forEach((s, i) => (s.on = s.type === 'nmr')); st.regions = []; render(); Kit.toast('Demo: UV-Vis dilution series, an IR spectrum and a ¹H NMR spectrum. Tick spectra on the left to switch.'); }

  /* ---------- processing & plot ---------- */
  const A = () => st.specs[st.cur];
  function processed() {
    const a = A(); if (!a) return [];
    const pa = SP.process(a, st.opt);
    return st.specs.map((s, i) => (s.on || i === st.cur ? { s, i, p: i === st.cur ? pa : SP.process(s, st.opt) } : null)).filter((q) => q && q.p.xunit === pa.xunit && q.p.x.length);
  }
  const xrev = (u) => u === 'cm⁻¹' || u === 'ppm';
  function render() {
    renderSide();
    const a = A();
    if (!a) { $('#main').innerHTML = `<div class="card empty" style="max-width:none"><img src="favicon.svg" alt=""><h1>Spectra in, peaks and numbers out.</h1><p>Open JCAMP-DX or CSV spectra from UV-Vis, IR, Raman, NMR or mass spectrometers. Correct the baseline, smooth, convert units, pick peaks, integrate regions and build a Beer–Lambert calibration, all in your browser.</p><div class="row"><button class="btn primary" id="go-demo">Try the demo</button><button class="btn" id="go-open">Open spectra…</button><button class="btn" id="go-paste">Paste data</button></div><p class="note">JCAMP-DX 4.24/5 (AFFN, PAC, SQZ, DIF, DUP; XYDATA and XYPOINTS) · CSV / TXT with one or many spectra</p></div>`; $('#go-demo').onclick = demo; $('#go-open').onclick = Kit.openFiles; $('#go-paste').onclick = pasteDlg; $('#right').innerHTML = ''; Kit.status(''); return; }
    const P = processed(), act = P.find((q) => q.i === st.cur), pa = act.p;
    const all = P.flatMap((q) => q.p.x); const full = [Math.min(...all), Math.max(...all)];
    const xl = st.xlim || full;
    const down = pa.yunit === 'transmittance';
    const pk = SP.peaks(pa.x, pa.y, st.peakFrac, down).filter((q) => q.x >= Math.min(...xl) && q.x <= Math.max(...xl));
    st.pk = pk; st.pa = pa;
    /* y range of the visible window */
    const series = []; let off = 0;
    P.forEach((q) => {
      const k = q.p.x.map((v) => v >= Math.min(...xl) && v <= Math.max(...xl)); const xs = q.p.x.filter((_, i) => k[i]), ys = q.p.y.filter((_, i) => k[i]).map((v) => v + off);
      const step = Math.max(1, Math.floor(xs.length / 4000)); /* thin very dense data for drawing */
      series.push({ x: xs.filter((_, i) => i % step === 0), y: ys.filter((_, i) => i % step === 0), type: 'line', color: q.s.color, name: q.s.name, width: q.i === st.cur ? 1.8 : 1.2 });
      if (q.i === st.cur && st.showBase && q.p.base && !st.opt.deriv && st.opt.norm === 'none') {
        const k2 = q.p.px.map((v) => v >= Math.min(...xl) && v <= Math.max(...xl)), px = q.p.px.filter((_, i) => k2[i]), st2 = Math.max(1, Math.floor(px.length / 4000)), keep = (_, i) => i % st2 === 0;
        const bs = q.p.base.filter((_, i) => k2[i]), raw = q.p.pre.filter((_, i) => k2[i]).map((v, i) => v + bs[i]);
        series.push({ x: px.filter(keep), y: raw.filter(keep), type: 'line', color: Kit.PAL[9], width: 1, name: 'Raw (before baseline)' });
        series.push({ x: px.filter(keep), y: bs.filter(keep), type: 'line', color: Kit.PAL[3], dash: '5 3', width: 1.3, name: 'Baseline' });
      }
      if (st.stack) { const r = Math.max(...q.p.y) - Math.min(...q.p.y); off += r * st.stack; }
    });
    const texts = st.showPeaks ? pk.slice(0, 40).map((q) => ({ x: q.x, y: q.y, text: f(q.x, pa.xunit === 'ppm' ? 2 : pa.xunit === 'm/z' ? 2 : 0), dy: down ? -14 : 6, size: 10 })) : [];
    const bands = st.regions.map((r) => ({ x0: r.a, x1: r.b, color: Kit.PAL[2], op: 0.18 }));
    const svg = Kit.plot({ w: PW, h: PH, mr: MR, ml: ML, xlim: [Math.min(...xl), Math.max(...xl)], xrev: xrev(pa.xunit), xlab: xlabel(pa.xunit), ylab: ylabel(pa.yunit, st.opt.deriv), series, texts, bands, legend: series.length > 1 });
    $('#main').innerHTML = `<div class="card"><h2>${esc(a.name)} <span class="chip">${esc(typeName(a.type))}</span><span class="spacer"></span>
      <span class="seg"><button data-t="zoom" class="${st.tool === 'zoom' ? 'on' : ''}" title="Drag to zoom (Z resets)">Zoom</button><button data-t="integrate" class="${st.tool === 'integrate' ? 'on' : ''}" title="Drag to add an integral (I)">Integrate</button></span>
      <button class="btn sm ${st.showBase ? 'on' : ''}" id="bshow" title="Show the baseline on the raw data (B)" ${st.opt.base === 'none' ? 'disabled' : ''}>Baseline</button><button class="btn sm" id="zall">Full range</button>${Kit.figButtons('plot', 'spectrum').replace('<span class="spacer"></span>', '')}</h2>
      <div id="plot">${svg}<div id="sel"></div></div><p class="note">${st.tool === 'zoom' ? 'Drag across the plot to zoom; Z or “Full range” resets.' : 'Drag across a peak to integrate it. Integrals are shown on the right.'}</p></div>` + beerCard();
    $('#main').querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => setTool(b.dataset.t)));
    $('#zall').onclick = () => { st.xlim = null; render(); };
    $('#bshow').onclick = () => { st.showBase = !st.showBase; render(); };
    bindPlot(xl, xrev(pa.xunit)); bindBeer();
    renderRight(pa, pk);
    Kit.status(`${a.x.length.toLocaleString('en-US')} points · ${f(a.x[0])} – ${f(a.x[a.x.length - 1])} ${esc(a.xunit)} · ${P.length} shown · ${pk.length} peaks in view`);
  }
  const typeName = (t) => ({ uvvis: 'UV-Vis', ir: 'IR', raman: 'Raman', nmr: 'NMR', ms: 'MS' }[t] || 'Spectrum');
  const xlabel = (u) => (u === 'nm' ? 'Wavelength (nm)' : u === 'cm⁻¹' ? 'Wavenumber (cm⁻¹)' : u === 'ppm' ? 'Chemical shift (ppm)' : u === 'm/z' ? 'm/z' : u || 'x');
  const ylabel = (u, d) => (d ? `d${d > 1 ? '²' : ''}y/dx${d > 1 ? '²' : ''}` : u === 'absorbance' ? 'Absorbance' : u === 'transmittance' ? 'Transmittance (%)' : u === 'normalised' ? 'Normalised intensity' : 'Intensity');
  function bindPlot(xl, rev) {
    const box = $('#plot'), svg = $('#plot svg'), sel = $('#sel'); let a0 = null;
    const toX = (cx) => { const r = svg.getBoundingClientRect(), px = ((cx - r.left) * PW) / r.width, fr = Kit.clamp((px - ML) / (PW - ML - MR), 0, 1), lo = Math.min(...xl), hi = Math.max(...xl); return rev ? hi - fr * (hi - lo) : lo + fr * (hi - lo); };
    svg.onpointerdown = (e) => { a0 = e.clientX; svg.setPointerCapture(e.pointerId); };
    svg.onpointermove = (e) => { if (a0 == null) return; const r = box.getBoundingClientRect(); sel.style.display = 'block'; sel.style.left = Math.min(a0, e.clientX) - r.left + 'px'; sel.style.width = Math.abs(e.clientX - a0) + 'px'; };
    svg.onpointerup = (e) => {
      if (a0 == null) return; sel.style.display = 'none'; const x1 = toX(a0), x2 = toX(e.clientX); a0 = null;
      if (Math.abs(x1 - x2) < Math.abs(xl[1] - xl[0]) / 300) return;
      if (st.tool === 'zoom') st.xlim = [Math.min(x1, x2), Math.max(x1, x2)];
      else st.regions.push({ a: Math.min(x1, x2), b: Math.max(x1, x2) });
      render();
    };
  }
  function renderSide() {
    const el = $('#side'), o = st.opt;
    let h = `<div class="row"><button class="btn sm" id="s-open">Open…</button><button class="btn sm" id="s-paste">Paste…</button><button class="btn sm" id="s-demo">Demo</button></div>`;
    if (st.specs.length) {
      h += `<h3>Spectra</h3><div class="list">${st.specs.map((s, i) => `<div class="it ${i === st.cur ? 'on' : ''}" data-s="${i}"><input type="checkbox" data-on="${i}" ${s.on ? 'checked' : ''} title="Show in overlay"><span class="sw" style="background:${s.color}"></span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.name)}</span><span class="muted" style="margin-left:auto;font-size:11px">${esc(s.xunit)}</span></div>`).join('')}</div>
        <div class="row"><button class="btn sm" id="s-ren">Rename</button><button class="btn sm" id="s-del">Remove</button><button class="btn sm" id="s-diff" title="Active minus the next visible spectrum">Difference</button></div>
        <h3>Units</h3>
        <label class="f">Y values <select id="o-ymode"><option value="asis">As recorded</option><option value="abs">Convert to absorbance</option><option value="trans">Convert to transmittance</option></select></label>
        <label class="f inline"><input type="checkbox" id="o-xconv" ${o.xconv ? 'checked' : ''}> Convert nm ⇄ cm⁻¹</label>
        <label class="f">Shift x (referencing) <input type="number" id="o-shift" value="${o.shift}" step="any"></label>
        <h3>Baseline</h3><label class="f"><select id="o-base"><option value="none">None</option><option value="als">Asymmetric least squares</option><option value="poly">Iterative polynomial</option><option value="min">Subtract minimum</option></select></label>
        ${o.base === 'als' ? `<div class="row"><label class="f">Smoothness log₁₀ λ <input type="number" id="o-lam" value="${o.lam}" step="0.5"></label><label class="f">Asymmetry p <input type="number" id="o-p" value="${o.p}" step="0.005"></label></div><p class="note">If the baseline cuts into broad bands, raise λ. Press B to check it against the raw data.</p>` : ''}
        ${o.base === 'poly' ? `<label class="f">Degree <input type="number" id="o-deg" value="${o.deg}" min="0" max="8"></label>` : ''}
        <h3>Smoothing and derivative</h3><div class="row"><label class="f">Savitzky–Golay window <input type="number" id="o-sm" value="${o.smooth}" min="0" step="2"></label><label class="f">Order <input type="number" id="o-so" value="${o.sgOrder}" min="1" max="6"></label></div>
        <label class="f">Derivative <select id="o-der"><option value="0">None</option><option value="1">First</option><option value="2">Second</option></select></label>
        <h3>Normalise</h3><label class="f"><select id="o-norm"><option value="none">None</option><option value="max">To maximum = 1</option><option value="area">To unit area</option><option value="at">To value at x…</option></select></label>
        ${o.norm === 'at' ? `<label class="f">x <input type="number" id="o-nx" value="${Number.isFinite(o.normX) ? o.normX : ''}" step="any"></label>` : ''}
        <h3>Display</h3><label class="f">Stack offset <input type="range" id="o-stack" min="0" max="1.2" step="0.05" value="${st.stack}"></label>
        <label class="f">Peak threshold (% of range) <input type="number" id="o-pf" value="${Math.round(st.peakFrac * 100)}" min="1" max="80"></label>`;
    }
    el.innerHTML = h;
    $('#s-open', el).onclick = Kit.openFiles; $('#s-paste', el).onclick = pasteDlg; $('#s-demo', el).onclick = demo;
    if (!st.specs.length) return;
    $('#o-ymode', el).value = o.ymode; $('#o-base', el).value = o.base; $('#o-der', el).value = String(o.deriv); $('#o-norm', el).value = o.norm;
    el.querySelectorAll('[data-s]').forEach((d) => (d.onclick = (e) => { if (e.target.dataset.on != null) return; if (st.specs[+d.dataset.s].xunit !== A().xunit) st.xlim = null; st.cur = +d.dataset.s; st.specs[st.cur].on = true; st.regions = []; render(); }));
    el.querySelectorAll('[data-on]').forEach((c) => (c.onchange = () => { st.specs[+c.dataset.on].on = c.checked; render(); }));
    const on = (id, fn) => { const e = $('#' + id, el); if (e) e.onchange = () => { fn(e); render(); }; };
    on('o-ymode', (e) => (o.ymode = e.value)); on('o-xconv', (e) => { o.xconv = e.checked; st.xlim = null; }); on('o-shift', (e) => (o.shift = +e.value || 0));
    on('o-base', (e) => (o.base = e.value)); on('o-lam', (e) => (o.lam = +e.value)); on('o-p', (e) => (o.p = Kit.clamp(+e.value, 0.0001, 0.5))); on('o-deg', (e) => (o.deg = Kit.clamp(+e.value, 0, 8)));
    on('o-sm', (e) => { let v = Math.max(0, Math.round(+e.value)); if (v && v % 2 === 0) v++; o.smooth = v; }); on('o-so', (e) => (o.sgOrder = Kit.clamp(+e.value, 1, 6))); on('o-der', (e) => (o.deriv = +e.value));
    on('o-norm', (e) => (o.norm = e.value)); on('o-nx', (e) => (o.normX = +e.value)); on('o-pf', (e) => (st.peakFrac = Kit.clamp(+e.value, 1, 80) / 100));
    $('#o-stack', el).oninput = (e) => { st.stack = +e.target.value; render(); };
    $('#s-ren', el).onclick = renameSpec;
    $('#s-del', el).onclick = removeSpec;
    $('#s-diff', el).onclick = diffSpec;
  }
  function renameSpec() { if (!A()) return; Kit.ask('Rename spectrum', 'Name', A().name).then((n) => { if (n) { A().name = n; render(); } }); }
  function removeSpec() { if (!A()) return; st.specs.splice(st.cur, 1); st.cur = Math.max(0, st.cur - 1); st.xlim = null; render(); }
  function diffSpec() {
    const a = A(), b = st.specs.find((s, i) => i !== st.cur && s.on && s.xunit === a.xunit); if (!b) return Kit.toast('Tick a second spectrum with the same x unit first.');
    const y = a.x.map((x, i) => a.y[i] - interp(b.x, b.y, x));
    add([{ name: `${a.name} − ${b.name}`, x: a.x.slice(), y, xunit: a.xunit, yunit: a.yunit, type: a.type, meta: {} }]); render();
  }
  function interp(xs, ys, x) { let lo = 0, hi = xs.length - 1; if (x <= xs[0]) return ys[0]; if (x >= xs[hi]) return ys[hi]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] > x) hi = m; else lo = m; } return ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / (xs[hi] - xs[lo]); }
  function renderRight(pa, pk) {
    const el = $('#right'), u = pa.xunit, dp = u === 'ppm' ? 3 : u === 'm/z' ? 3 : 1;
    const ints = st.regions.map((r) => ({ ...r, v: SP.area(pa.x, pa.y, r.a, r.b) * (pa.yunit === 'transmittance' ? -1 : 1) }));
    const ref = ints[0] ? ints[0].v : 1;
    el.innerHTML = `<h3>Peaks in view (${pk.length})</h3><div class="scroll" style="max-height:300px"><table class="t"><tr><th class="n">Position (${esc(u)})</th><th class="n">Height</th><th class="n">FWHM</th></tr>${pk.sort((p, q) => p.x - q.x).map((q) => `<tr><td class="n">${f(q.x, dp)}</td><td class="n">${f(q.y)}</td><td class="n">${f(q.fwhm, dp)}</td></tr>`).join('')}</table></div>
      <h3>Integrals</h3>${ints.length ? `<table class="t"><tr><th>Range</th><th class="n">Area</th><th class="n">Relative</th><th></th></tr>${ints.map((r, i) => `<tr><td>${f(Math.min(r.a, r.b), dp)} – ${f(Math.max(r.a, r.b), dp)}</td><td class="n">${f(r.v)}</td><td class="n">${f((r.v / ref) * st.intRef, 2)}</td><td><button class="btn sm ghost" data-del="${i}">✕</button></td></tr>`).join('')}</table><label class="f">First integral counts as <input type="number" id="intref" value="${st.intRef}" step="any"></label><button class="btn sm" id="intclr" style="align-self:flex-start">Clear integrals</button>` : '<p class="note">Choose Integrate and drag across a peak. For NMR, set the first integral to its number of protons.</p>'}
      ${pa.base ? '<p class="note">Baseline correction is applied before peaks and integrals.</p>' : ''}`;
    el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { st.regions.splice(+b.dataset.del, 1); render(); }));
    if ($('#intref', el)) { $('#intref', el).onchange = (e) => { st.intRef = +e.target.value || 1; render(); }; $('#intclr', el).onclick = () => { st.regions = []; render(); }; }
  }

  /* ---------- Beer–Lambert ---------- */
  function beerCard() {
    const a = A(); if (a.type !== 'uvvis' || st.opt.deriv) return '';
    const set = st.specs.filter((s) => s.type === 'uvvis');
    if (set.length < 2) return '';
    const pa = st.pa, pkmax = SP.peaks(pa.x, pa.y, 0.2, false).sort((p, q) => q.y - p.y)[0];
    if (!Number.isFinite(st.beer.x)) st.beer.x = pkmax ? Math.round(pkmax.x) : pa.x[SP.nearest(pa.y, Math.max(...pa.y))];
    set.forEach((s) => { if (st.beer.conc[s.name] == null) { const m = /([\d.]+)\s*(µM|uM|mM|nM|M|mg\/mL|µg\/mL)/i.exec(s.name + ' ' + (s.meta.CONC || '')); st.beer.conc[s.name] = m ? +m[1] : NaN; } });
    const pts = set.map((s) => { const p = SP.process(s, st.opt); return { s, A: interp(p.x, p.y, st.beer.x), c: st.beer.conc[s.name] }; });
    const std = pts.filter((q) => Number.isFinite(q.c)), unit = (/(µM|uM|mM|nM|mg\/mL|µg\/mL)/i.exec(set.map((s) => s.name).join(' ')) || ['', 'units'])[1];
    let fit = null; if (std.length >= 2) fit = Kit.linfit(std.map((q) => q.c), std.map((q) => q.A));
    const toM = { µM: 1e-6, uM: 1e-6, mM: 1e-3, nM: 1e-9 }[unit];
    const plot = fit ? Kit.plot({ w: 420, h: 260, xlab: `Concentration (${unit})`, ylab: `A at ${f(st.beer.x)} nm`, series: [{ x: std.map((q) => q.c), y: std.map((q) => q.A), type: 'scatter', color: Kit.PAL[0] }, { x: [0, Math.max(...std.map((q) => q.c)) * 1.05], y: [fit.a, fit.a + fit.b * Math.max(...std.map((q) => q.c)) * 1.05], type: 'line', color: Kit.PAL[0] }] }) : '';
    return `<div class="card"><h2>Beer–Lambert calibration${Kit.figButtons('fig-beer', 'beer-lambert')}</h2><div class="grid2"><div><div class="row"><label class="f">Wavelength (nm) <input type="number" id="b-x" value="${st.beer.x}" step="any"></label><label class="f">Path length (cm) <input type="number" id="b-l" value="${st.beer.path}" step="any"></label></div>
      <table class="t" style="margin-top:8px"><tr><th>Spectrum</th><th class="n">Absorbance</th><th class="n">Conc. (${esc(unit)})</th><th class="n">Calculated</th></tr>${pts.map((q) => `<tr><td>${esc(q.s.name)}</td><td class="n">${f(q.A, 4)}</td><td class="n"><input type="number" step="any" data-c="${esc(q.s.name)}" value="${Number.isFinite(q.c) ? q.c : ''}" placeholder="unknown" style="width:90px"></td><td class="n">${fit ? f((q.A - fit.a) / fit.b, 3) : ''}</td></tr>`).join('')}</table>
      ${fit ? `<div class="kv" style="margin-top:10px"><b>Slope</b><span>${f(fit.b)} per ${esc(unit)} (± ${f(fit.seB)})</span><b>Intercept</b><span>${f(fit.a, 4)}</span><b>R²</b><span>${f(fit.r2, 5)}</span>${toM ? `<b>ε</b><span>${f(fit.b / toM / st.beer.path)} L mol⁻¹ cm⁻¹</span>` : ''}</div>` : '<p class="note">Enter at least two known concentrations.</p>'}
      <p class="note">Leave the concentration empty for unknowns; their concentration is read from the line. Keep absorbance below about 1.5 for a linear response.</p></div><div id="fig-beer">${plot}</div></div></div>`;
  }
  function bindBeer() {
    const bx = $('#b-x'); if (!bx) return;
    bx.onchange = () => { st.beer.x = +bx.value; render(); }; $('#b-l').onchange = (e) => { st.beer.path = +e.target.value || 1; render(); };
    document.querySelectorAll('[data-c]').forEach((i) => (i.onchange = () => { st.beer.conc[i.dataset.c] = i.value === '' ? NaN : +i.value; render(); }));
  }

  /* ---------- export ---------- */
  function exportCsv() { const P = processed(); if (!P.length) return; const rows = [[xlabel(P[0].p.xunit), ...P.map((q) => q.s.name)]]; const ref = P.find((q) => q.i === st.cur).p; ref.x.forEach((x, i) => rows.push([x, ...P.map((q) => (q.i === st.cur ? q.p.y[i] : interp(q.p.x, q.p.y, x)))])); Kit.download('spectrascale-spectra.csv', Kit.csv(rows), 'text/csv'); }
  function exportJdx() { const a = A(); if (!a) return; const p = SP.process(a, st.opt); Kit.download(a.name.replace(/[^\w.-]+/g, '_') + '.jdx', SP.toJcamp({ ...a, ...p }), 'chemical/x-jcamp-dx'); }
  function exportPeaks() { if (!st.pk) return; const rows = [['Position', 'Height', 'FWHM', 'Prominence']]; st.pk.forEach((q) => rows.push([q.x, q.y, q.fwhm, q.prom])); Kit.download('spectrascale-peaks.csv', Kit.csv(rows), 'text/csv'); }
  function pdfReport() {
    const a = A(); if (!a) return Kit.toast('Open spectra first.');
    const o = st.opt, pa = st.pa, u = pa.xunit, dp = u === 'ppm' || u === 'm/z' ? 3 : 1, P = processed();
    const steps = [o.shift ? `x shifted by ${o.shift}` : '', o.ymode !== 'asis' ? `y converted to ${o.ymode === 'abs' ? 'absorbance' : 'transmittance'}` : '', o.xconv ? 'nm ⇄ cm⁻¹' : '', o.crop ? `cropped to ${f(o.crop[0])}–${f(o.crop[1])}` : '', o.base === 'als' ? `ALS baseline (log10 λ ${o.lam}, p ${o.p})` : o.base === 'poly' ? `polynomial baseline (degree ${o.deg})` : o.base === 'min' ? 'minimum subtracted' : '', o.smooth > 2 ? `Savitzky–Golay ${o.smooth} points, order ${o.sgOrder}` : '', o.deriv ? (o.deriv === 1 ? 'first' : 'second') + ' derivative' : '', o.norm !== 'none' ? 'normalised (' + o.norm + ')' : ''].filter(Boolean);
    const ints = st.regions.map((r) => ({ ...r, v: SP.area(pa.x, pa.y, r.a, r.b) * (pa.yunit === 'transmittance' ? -1 : 1) })), ref = ints[0] ? ints[0].v : 1;
    const beer = document.querySelector('#fig-beer svg');
    Kit.PDF.report({ title: 'Spectrum report', subtitle: `${a.name} · ${typeName(a.type)} · ${a.x.length.toLocaleString('en-US')} points · ${new Date().toLocaleString('en-GB')}`, file: 'spectrascale-report', blocks: [
      { kv: [['Spectra shown', P.map((q) => q.s.name).join(', ')], ['Processing', steps.length ? steps.join(' → ') : 'none (as recorded)'], ['Range shown', st.xlim ? `${f(Math.min(...st.xlim), dp)} – ${f(Math.max(...st.xlim), dp)} ${u}` : 'full']] },
      { fig: document.querySelector('#plot svg') },
      { h: `Peaks (${st.pk.length})` }, { table: { head: [`Position (${u})`, 'Height', 'FWHM', 'Prominence'], rows: [...st.pk].sort((p, q) => p.x - q.x).map((q) => [f(q.x, dp), f(q.y), f(q.fwhm, dp), f(q.prom)]) } },
      ints.length ? { h: 'Integrals' } : null,
      ints.length ? { table: { head: ['From', 'To', 'Area', 'Relative'], rows: ints.map((r) => [f(Math.min(r.a, r.b), dp), f(Math.max(r.a, r.b), dp), f(r.v), f((r.v / ref) * st.intRef, 2)]) } } : null,
      beer ? { h: 'Beer–Lambert calibration' } : null,
      beer ? { fig: beer, w: 0.6 } : null,
      beer ? { kv: [...document.querySelectorAll('#main .card .kv')].flatMap((k) => { const c = [...k.children], o = []; for (let i = 0; i + 1 < c.length; i += 2) o.push([c[i].textContent, c[i + 1].textContent]); return o; }) } : null,
    ] });
  }
  function helpDlg() {
    Kit.dlg({ title: 'How SpectraScale processes', width: 640, body: `<div class="legal"><h4>Order of steps</h4><p>x shift → y unit conversion (A = −log₁₀ T) → nm ⇄ cm⁻¹ (10⁷ / x) → crop → baseline → Savitzky–Golay smoothing → derivative → normalisation. The same settings apply to every spectrum in the overlay.</p>
      <h4>Baselines</h4><p>Asymmetric least squares (Eilers &amp; Boelens) minimises Σ wᵢ(yᵢ − zᵢ)² + λ Σ(Δ²z)², with weight p for points above the baseline and 1 − p below. The iterative polynomial clips points above the fit until it rests under the peaks. Transmittance spectra are flipped for baseline estimation so that their downward bands are treated as peaks.</p>
      <h4>Peaks and integrals</h4><p>Peaks are local extrema whose prominence exceeds the threshold; the position is refined with a parabola, FWHM is measured at half prominence. Integrals use the trapezoid rule on the processed spectrum.</p>
      <h4>Beer–Lambert</h4><p>Absorbance at the chosen wavelength is regressed on concentration; ε = slope / path length when the unit is molar.</p></div>` });
  }

  render();
  if (/[?&]demo/.test(location.search)) demo();
})();
