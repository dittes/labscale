/* AssayScale UI: plate layout editor, standard-curve results, qPCR relative quantification and melt curves. */
(function () {
  'use strict';
  const { $, esc, f } = Kit;
  const S = Kit.load('as-state') || {};
  const st = {
    mode: S.mode || 'plate',
    plate: S.plate || AS.newPlate(96),
    view: 'layout', sel: new Set(),
    opt: Object.assign({ model: '4pl', weight: 'none', blank: true, cvLimit: 15, unit: 'pg/mL' }, S.opt || {}),
    qtxt: S.qtxt || '', qrows: null, qopt: Object.assign({ refs: [], control: '', effMode: 'auto', effManual: {}, groups: {}, sdLimit: 0.3, cqMax: 35, log2: true }, S.qopt || {}),
    melt: S.melt || '', mapTarget: S.mapTarget || {},
  };
  const persist = () => Kit.save('as-state', { mode: st.mode, plate: st.plate, opt: st.opt, qtxt: st.qtxt, qopt: st.qopt, melt: st.melt });
  if (st.qtxt) { try { st.qrows = AS.parseQpcr(st.qtxt); } catch (e) { st.qrows = null; } }

  Kit.init({
    app: 'AssayScale', key: 'as', accept: '.csv,.txt,.tsv,.rdml,.xml,.xlsx', dropText: 'Drop plate readings, qPCR results or RDML',
    onFiles, onTheme: render, report: pdfReport, dataNote: 'your last plate and qPCR session',
    keys: [['⌘Z / Ctrl+Z', 'Undo the last plate edit'], ['Shift + drag', 'Add wells to the selection'], ['Double-click a well', 'Edit type, concentration, name and reading']],
    menus: {
      File: () => [{ l: 'Open…', h: '⌘O', f: Kit.openFiles }, { l: 'Paste plate readings…', f: pasteReadings }, { l: 'Paste qPCR results…', f: pasteQpcr }, { l: 'Load ELISA demo', f: demoPlate }, { l: 'Load qPCR demo', f: demoQpcr }, '-', { l: 'PDF report', h: '⌘P', f: () => Kit.safe(pdfReport) }, { l: 'Export results (CSV)', f: exportCsv }, '-', { l: 'Save session (.json)', f: saveJson }, { l: 'Open session (.json)…', f: Kit.openFiles }, '-', { l: 'New plate…', f: newPlate }],
      Edit: () => [{ l: 'Undo', h: '⌘Z', f: undo }, '-', { l: 'Select all wells', f: () => { allWells().forEach((k) => st.sel.add(k)); render(); } }, { l: 'Clear selection', f: () => { st.sel.clear(); render(); } }, '-', { l: 'Copy layout as table', f: copyLayout }],
      Plate: () => [{ l: 'Standard series…', f: stdSeries }, { l: 'Unknown samples…', f: unkSeries }, { l: 'Mark selection as blank', f: () => assign('blank') }, { l: 'Mark selection as control', f: () => assign('ctrl') }, { l: 'Clear selected wells', f: () => assign(null) }, '-', { l: 'Exclude selected wells from analysis', f: () => exclude(true) }, { l: 'Include selected wells again', f: () => exclude(false) }],
      Analysis: () => Object.keys(AS.MODELS).map((k) => ({ l: (st.opt.model === k ? '✓ ' : '   ') + AS.MODELS[k].name, f: () => { st.opt.model = k; st.mode = 'plate'; persist(); render(); } })),
      Help: () => [{ l: 'How AssayScale calculates', f: helpDlg }],
    },
  });
  /* undo for plate edits */
  const hist = [];
  const snap = () => { hist.push(JSON.stringify(st.plate)); if (hist.length > 50) hist.shift(); };
  function undo() { if (!hist.length) return Kit.toast('Nothing to undo'); st.plate = JSON.parse(hist.pop()); persist(); render(); Kit.toast('Undone'); }
  addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !Kit.typing(e)) { e.preventDefault(); undo(); } });
  function exclude(on) { if (!st.sel.size) return Kit.toast('Select wells first.'); snap(); selected().forEach((k) => { const w = st.plate.wells[k]; if (w) { if (on) w.out = true; else delete w.out; } }); persist(); render(); Kit.toast(on ? 'Wells excluded from the analysis (shown struck through)' : 'Wells included again'); }
  const allWells = () => { const o = []; for (let r = 0; r < st.plate.R; r++) for (let c = 0; c < st.plate.C; c++) o.push(AS.wellId(r, c)); return o; };

  /* ---------- files ---------- */
  async function onFiles(files) {
    for (const file of files) {
      try {
        if (/\.rdml$/i.test(file.name) || (/\.xml$/i.test(file.name))) { st.qrows = await AS.readRdml(await file.arrayBuffer()); st.qtxt = rowsToText(st.qrows); qDefaults(true); st.mode = 'qpcr'; Kit.toast(`${st.qrows.length} reactions read from ${file.name}`); continue; }
        if (/\.json$/i.test(file.name)) { const j = JSON.parse(await file.text()); if (j.app !== 'AssayScale') throw new Error('Not an AssayScale session'); Object.assign(st, { mode: j.mode, plate: j.plate, opt: j.opt, qtxt: j.qtxt, qopt: j.qopt, melt: j.melt || '' }); st.qrows = st.qtxt ? AS.parseQpcr(st.qtxt) : null; continue; }
        if (/\.xlsx$/i.test(file.name)) { Kit.toast('Save the sheet as CSV or copy the cells and paste them (File ▸ Paste…).', 4000); continue; }
        const txt = await file.text();
        if (/(^|[\t,;])(cq|ct|cт)([\t,;]|$)/im.test(txt)) { st.qtxt = txt; st.qrows = AS.parseQpcr(txt); qDefaults(true); st.mode = 'qpcr'; Kit.toast(`${st.qrows.length} qPCR wells read`); }
        else if (/temp/i.test(txt.slice(0, 200)) && st.mode === 'qpcr') { st.melt = txt; Kit.toast('Melt curves loaded'); }
        else { const v = AS.parseReadings(txt, st.plate); const n = Object.keys(v).length; if (!n) throw new Error('No plate readings recognised'); st.plate.values = v; st.mode = 'plate'; st.view = 'values'; Kit.toast(`${n} well readings imported`); }
      } catch (e) { Kit.toast(file.name + ': ' + e.message, 5000); }
    }
    persist(); render();
  }
  const rowsToText = (rows) => 'Well\tSample\tTarget\tTask\tQuantity\tGroup\tCq\n' + rows.map((r) => [r.well, r.sample, r.target, r.task === 'std' ? 'STANDARD' : r.task === 'ntc' ? 'NTC' : 'UNKNOWN', r.qty || '', r.group || '', Number.isFinite(r.cq) ? r.cq : 'Undetermined'].join('\t')).join('\n');
  function pasteReadings() {
    Kit.dlg({ title: 'Paste plate readings', width: 620, okLabel: 'Import', body: `<p class="note">Paste the reader’s plate grid (${st.plate.R} rows × ${st.plate.C} columns, with or without A–${AS.rowName(st.plate.R - 1)} / 1–${st.plate.C} labels), or a two-column list such as <span class="mono">A1 0.523</span>.</p><textarea id="pr" rows="12"></textarea>`, ok: (d) => { const v = AS.parseReadings($('#pr', d).value, st.plate); if (!Object.keys(v).length) { Kit.toast('No readings recognised'); return false; } snap(); st.plate.values = v; st.mode = 'plate'; st.view = 'values'; persist(); render(); Kit.toast(Object.keys(v).length + ' readings imported'); } });
  }
  function pasteQpcr() {
    Kit.dlg({ title: 'Paste qPCR results', width: 680, okLabel: 'Import', body: `<p class="note">Paste the instrument’s results table. AssayScale looks for columns named Well, Sample, Target (or Detector / Gene), Cq (or Ct), and optionally Task (Unknown / Standard / NTC), Quantity and Group. Header lines above the table are skipped; “Undetermined” counts as no amplification.</p><textarea id="pq" rows="14">${esc(st.qtxt)}</textarea>`, ok: (d) => { try { st.qtxt = $('#pq', d).value; st.qrows = AS.parseQpcr(st.qtxt); qDefaults(true); st.mode = 'qpcr'; persist(); render(); } catch (e) { Kit.toast(e.message, 5000); return false; } } });
  }
  function demoPlate() { st.plate = AS.demoPlate(); st.opt.model = '4pl'; st.opt.unit = 'pg/mL'; st.mode = 'plate'; st.view = 'layout'; st.sel.clear(); persist(); render(); Kit.toast('ELISA demo: 7-point standard in duplicate, 39 samples diluted 1:2'); }
  function demoQpcr() { st.qtxt = AS.demoQpcr(); st.qrows = AS.parseQpcr(st.qtxt); st.melt = AS.demoMelt(); qDefaults(true); st.mode = 'qpcr'; persist(); render(); Kit.toast('qPCR demo: 2 reference genes, 2 targets, 3 groups × 3 biological replicates'); }
  function newPlate() { Kit.dlg({ title: 'New plate', okLabel: 'Create', body: `<label class="f">Format <select id="nf">${Object.keys(AS.FORMATS).sort((a, b) => b - a).map((k) => `<option ${k == 96 ? 'selected' : ''}>${k}</option>`).join('')}</select></label><p class="note">The current layout and readings are replaced.</p>`, ok: (d) => { st.plate = AS.newPlate(+$('#nf', d).value); st.sel.clear(); st.mode = 'plate'; persist(); render(); } }); }
  function saveJson() { Kit.download('assayscale-session.json', JSON.stringify({ app: 'AssayScale', version: 1, mode: st.mode, plate: st.plate, opt: st.opt, qtxt: st.qtxt, qopt: st.qopt, melt: st.melt }, null, 1), 'application/json'); }
  function copyLayout() { const P = st.plate, rows = [['', ...Array.from({ length: P.C }, (_, c) => c + 1)]]; for (let r = 0; r < P.R; r++) rows.push([AS.rowName(r), ...Array.from({ length: P.C }, (_, c) => { const w = P.wells[AS.wellId(r, c)]; return w ? (w.type === 'std' ? 'Std ' + w.conc : w.type === 'blank' ? 'Blank' : w.name || w.type) : ''; })]); navigator.clipboard.writeText(rows.map((r) => r.join('\t')).join('\n')).then(() => Kit.toast('Layout copied')); }

  /* ---------- plate layout tools ---------- */
  function selected() { return allWells().filter((k) => st.sel.has(k)); }
  function selBox() { const ws = selected().map(AS.parseWell); if (!ws.length) return null; const rs = ws.map((w) => w[0]), cs = ws.map((w) => w[1]); return { r0: Math.min(...rs), r1: Math.max(...rs), c0: Math.min(...cs), c1: Math.max(...cs) }; }
  function assign(type) {
    if (!st.sel.size) return Kit.toast('Select wells first (drag across the plate).');
    snap();
    selected().forEach((k) => { if (type) st.plate.wells[k] = { type }; else delete st.plate.wells[k]; });
    persist(); render();
  }
  function stdSeries() {
    const b = selBox(); if (!b) return Kit.toast('Select the standard wells first.');
    const nr = b.r1 - b.r0 + 1, nc = b.c1 - b.c0 + 1;
    Kit.dlg({ title: 'Standard series', okLabel: 'Apply', body: `<div class="row"><label class="f">Highest concentration <input id="s1" type="number" value="1000" step="any"></label><label class="f">Dilution factor <input id="s2" type="number" value="2" step="any"></label><label class="f">Unit <input id="s4" value="${esc(st.opt.unit)}" style="width:90px"></label></div>
      <div class="row" style="margin-top:10px"><label class="f">Series runs <select id="s3"><option value="down" ${nr >= nc ? 'selected' : ''}>down the columns (${nr} levels, ${nc} replicate(s))</option><option value="across" ${nc > nr ? 'selected' : ''}>across the rows (${nc} levels, ${nr} replicate(s))</option></select></label></div>
      <label class="f inline" style="margin-top:10px"><input type="checkbox" id="s5"> Last level is a zero standard (blank)</label>`,
      ok: (d) => {
        snap(); const top = +$('#s1', d).value, df = +$('#s2', d).value, dir = $('#s3', d).value, zero = $('#s5', d).checked; st.opt.unit = $('#s4', d).value;
        const levels = dir === 'down' ? nr : nc;
        for (let r = b.r0; r <= b.r1; r++) for (let c = b.c0; c <= b.c1; c++) {
          const i = dir === 'down' ? r - b.r0 : c - b.c0, k = AS.wellId(r, c);
          st.plate.wells[k] = zero && i === levels - 1 ? { type: 'blank' } : { type: 'std', conc: +(top / Math.pow(df, i)).toPrecision(6) };
        }
        persist(); render();
      } });
  }
  function unkSeries() {
    const b = selBox(); if (!b) return Kit.toast('Select the sample wells first.');
    Kit.dlg({ title: 'Unknown samples', okLabel: 'Apply', body: `<div class="row"><label class="f">Name prefix <input id="u1" value="S" style="width:80px"></label><label class="f">First number <input id="u2" type="number" value="1"></label><label class="f">Replicates per sample <input id="u3" type="number" value="2" min="1"></label><label class="f">Dilution factor <input id="u4" type="number" value="1" step="any"></label></div>
      <div class="row" style="margin-top:10px"><label class="f">Replicates sit <select id="u5"><option value="across">side by side in a row</option><option value="down">above each other in a column</option></select></label></div>`,
      ok: (d) => {
        snap(); const pre = $('#u1', d).value, n0 = +$('#u2', d).value, rep = Math.max(1, +$('#u3', d).value), dil = +$('#u4', d).value || 1, dir = $('#u5', d).value;
        let n = n0; const pad = (x) => String(x).padStart(2, '0');
        if (dir === 'across') { for (let c = b.c0; c <= b.c1; c += rep) for (let r = b.r0; r <= b.r1; r++) { for (let k = 0; k < rep && c + k <= b.c1; k++) st.plate.wells[AS.wellId(r, c + k)] = { type: 'unk', name: pre + pad(n), dil }; n++; } }
        else { for (let c = b.c0; c <= b.c1; c++) for (let r = b.r0; r <= b.r1; r += rep) { for (let k = 0; k < rep && r + k <= b.r1; k++) st.plate.wells[AS.wellId(r + k, c)] = { type: 'unk', name: pre + pad(n), dil }; n++; } }
        persist(); render();
      } });
  }

  /* ---------- rendering ---------- */
  function render() {
    renderSide();
    $('#main').innerHTML = st.mode === 'plate' ? plateMain() : qpcrMain();
    if (st.mode === 'plate') bindPlate();
    else bindQpcr();
  }
  function renderSide() {
    const P = st.plate, o = st.opt;
    let h = `<div class="seg" style="align-self:flex-start"><button data-m="plate" class="${st.mode === 'plate' ? 'on' : ''}">Plate assay</button><button data-m="qpcr" class="${st.mode === 'qpcr' ? 'on' : ''}">qPCR</button></div>`;
    if (st.mode === 'plate') {
      const cnt = (t) => Object.values(P.wells).filter((w) => w.type === t).length;
      h += `<h3>Layout</h3><div class="note">Drag across wells to select them; click a row letter or column number to select it.</div>
        <div class="row"><button class="btn sm" data-a="std">Standards…</button><button class="btn sm" data-a="unk">Unknowns…</button><button class="btn sm" data-a="blank">Blank</button><button class="btn sm" data-a="ctrl">Control</button><button class="btn sm" data-a="clear">Clear</button><button class="btn sm" data-a="excl" title="Leave the selected wells out of the analysis">Exclude</button><button class="btn sm" data-a="incl">Include</button></div>
        <div class="kv"><b>Selected</b><span>${st.sel.size} well(s)</span><b>Standards</b><span>${cnt('std')}</span><b>Unknowns</b><span>${cnt('unk')}</span><b>Blanks</b><span>${cnt('blank')}</span><b>Readings</b><span>${Object.keys(P.values).length} of ${P.R * P.C}</span><b>Excluded</b><span>${Object.values(P.wells).filter((w) => w.out).length}</span></div>
        <button class="btn sm" data-a="paste" style="align-self:flex-start">Paste readings…</button>
        <h3>Standard curve</h3>
        <label class="f">Model <select id="o-model">${Object.keys(AS.MODELS).map((k) => `<option value="${k}" ${o.model === k ? 'selected' : ''}>${AS.MODELS[k].name}</option>`).join('')}</select></label>
        <label class="f">Weighting <select id="o-weight"><option value="none">None</option><option value="1/y">1 / y</option><option value="1/y2">1 / y²</option></select></label>
        <label class="f inline"><input type="checkbox" id="o-blank" ${o.blank ? 'checked' : ''}> Subtract mean blank</label>
        <div class="row"><label class="f">CV limit (%) <input type="number" id="o-cv" value="${o.cvLimit}"></label><label class="f">Unit <input id="o-unit" value="${esc(o.unit)}" style="width:90px"></label></div>
        <h3>Start</h3><div class="row"><button class="btn sm" data-a="demo">ELISA demo</button><button class="btn sm" data-a="new">New plate…</button></div>`;
    } else {
      const rows = st.qrows;
      h += `<div class="row"><button class="btn sm" data-a="pasteq">Paste results…</button><button class="btn sm" data-a="open">Open…</button><button class="btn sm" data-a="demoq">qPCR demo</button></div>`;
      if (rows) {
        const targets = [...new Set(rows.filter((r) => r.task === 'unk').map((r) => r.target))];
        const eff = AS.efficiency(rows), q = st.qopt;
        const groups = [...new Set(Object.values(q.groups))];
        h += `<h3>Reference genes</h3>${targets.map((t) => `<label class="f inline"><input type="checkbox" data-ref="${esc(t)}" ${q.refs.includes(t) ? 'checked' : ''}> ${esc(t)}</label>`).join('')}
          <h3>Control group</h3><select id="q-ctrl">${groups.map((g) => `<option ${g === q.control ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
          <h3>Amplification efficiency</h3>
          <select id="q-eff"><option value="auto" ${q.effMode === 'auto' ? 'selected' : ''}>From standard curves where available</option><option value="100" ${q.effMode === '100' ? 'selected' : ''}>Assume 100 % (classic ΔΔCq)</option><option value="manual" ${q.effMode === 'manual' ? 'selected' : ''}>Enter per target</option></select>
          ${targets.map((t) => `<div class="row"><span style="width:70px">${esc(t)}</span>${q.effMode === 'manual' ? `<input type="number" data-eff="${esc(t)}" value="${q.effManual[t] || 100}" step="0.1"> %` : `<span class="muted">${q.effMode === 'auto' && eff[t] ? f(eff[t].eff, 1) + ' % (R² ' + f(eff[t].r2, 3) + ')' : '100 %'}</span>`}</div>`).join('')}
          <h3>Quality limits</h3><div class="row"><label class="f">Max replicate SD <input type="number" id="q-sd" value="${q.sdLimit}" step="0.05"></label><label class="f">Cq cut-off <input type="number" id="q-cq" value="${q.cqMax}"></label></div>
          <label class="f inline"><input type="checkbox" id="q-log" ${q.log2 ? 'checked' : ''}> Plot log2 fold change</label>`;
      }
    }
    $('#side').innerHTML = h;
    const side = $('#side');
    side.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { st.mode = b.dataset.m; persist(); render(); }));
    const A = { excl: () => exclude(true), incl: () => exclude(false), std: stdSeries, unk: unkSeries, blank: () => assign('blank'), ctrl: () => assign('ctrl'), clear: () => assign(null), paste: pasteReadings, demo: demoPlate, new: newPlate, pasteq: pasteQpcr, open: Kit.openFiles, demoq: demoQpcr };
    side.querySelectorAll('[data-a]').forEach((b) => (b.onclick = A[b.dataset.a]));
    const on = (id, fn) => { const e = $('#' + id, side); if (e) e.onchange = () => { fn(e); persist(); render(); }; };
    if ($('#o-weight', side)) $('#o-weight', side).value = st.opt.weight;
    on('o-model', (e) => (st.opt.model = e.value)); on('o-weight', (e) => (st.opt.weight = e.value)); on('o-blank', (e) => (st.opt.blank = e.checked)); on('o-cv', (e) => (st.opt.cvLimit = +e.value)); on('o-unit', (e) => (st.opt.unit = e.value));
    on('q-ctrl', (e) => (st.qopt.control = e.value)); on('q-eff', (e) => (st.qopt.effMode = e.value)); on('q-sd', (e) => (st.qopt.sdLimit = +e.value)); on('q-cq', (e) => (st.qopt.cqMax = +e.value)); on('q-log', (e) => (st.qopt.log2 = e.checked));
    side.querySelectorAll('[data-ref]').forEach((c) => (c.onchange = () => { const t = c.dataset.ref; st.qopt.refs = c.checked ? [...st.qopt.refs, t] : st.qopt.refs.filter((x) => x !== t); persist(); render(); }));
    side.querySelectorAll('[data-eff]').forEach((c) => (c.onchange = () => { st.qopt.effManual[c.dataset.eff] = +c.value; persist(); render(); }));
  }

  /* --- plate main --- */
  function plateCell(k) {
    const w = st.plate.wells[k], v = st.plate.values[k];
    const lab = !w ? '' : w.type === 'std' ? f(w.conc) : w.type === 'blank' ? 'Blank' : w.type === 'ctrl' ? (w.name || 'Ctrl') : (w.name || '');
    const val = Number.isFinite(v) ? f(v, v >= 100 ? 0 : 3) : '';
    if (st.view === 'values') return `<span class="v">${val}</span><span class="l">${esc(lab)}</span>`;
    return `<span class="l" style="color:var(--text)">${esc(lab)}</span><span class="v muted">${val}</span>`;
  }
  function plateMain() {
    const P = st.plate;
    const vals = Object.values(P.values).filter(Number.isFinite), lo = Math.min(...vals), hi = Math.max(...vals);
    let t = `<table class="plate ${P.fmt === 384 ? 'p384' : ''}" id="plate"><tr><th></th>${Array.from({ length: P.C }, (_, c) => `<th data-col="${c}">${c + 1}</th>`).join('')}</tr>`;
    for (let r = 0; r < P.R; r++) {
      t += `<tr><th data-row="${r}">${AS.rowName(r)}</th>`;
      for (let c = 0; c < P.C; c++) {
        const k = AS.wellId(r, c), w = P.wells[k], v = P.values[k];
        const heat = st.view === 'heat' && Number.isFinite(v) ? `background:color-mix(in srgb, var(--accent) ${Math.round(8 + 80 * (v - lo) / (hi - lo || 1))}%, var(--panel-2))` : '';
        t += `<td data-k="${k}" class="${w ? 't-' + w.type : ''} ${w && w.out ? 'out' : ''} ${st.sel.has(k) ? 'sel' : ''}" style="${heat}" title="${k}${w ? ' · ' + AS.TYPES[w.type].label + (w.conc ? ' ' + w.conc : '') + (w.name ? ' ' + esc(w.name) : '') + (w.dil > 1 ? ' (×' + w.dil + ')' : '') + (w.out ? ' · excluded' : '') : ''}${Number.isFinite(v) ? ' · ' + v : ''}">${plateCell(k)}</td>`;
      }
      t += '</tr>';
    }
    t += '</table>';
    let h = `<div class="card"><h2>Plate (${P.fmt} wells)<span class="spacer"></span><span class="seg"><button data-v="layout" class="${st.view === 'layout' ? 'on' : ''}">Layout</button><button data-v="values" class="${st.view === 'values' ? 'on' : ''}">Values</button><button data-v="heat" class="${st.view === 'heat' ? 'on' : ''}">Heat map</button></span></h2>
      <div class="platewrap">${t}</div><div class="legendrow" style="margin-top:8px">${Object.keys(AS.TYPES).map((k) => `<span><i style="background:${AS.TYPES[k].color}"></i>${AS.TYPES[k].label}</span>`).join('')}</div></div>`;
    const hasStd = Object.values(P.wells).some((w) => w.type === 'std'), hasVal = Object.keys(P.values).length;
    if (!hasStd || !hasVal) {
      h += `<div class="card empty" style="max-width:none"><img src="favicon.svg" alt=""><h1>Plate in, concentrations out.</h1><p>Lay out standards, samples and blanks, paste the reader’s values, and AssayScale fits the standard curve, back-calculates the standards, reads off the unknowns and flags anything out of range.</p>
        <div class="row"><button class="btn primary" data-go="demo">Try the ELISA demo</button><button class="btn" data-go="paste">Paste readings</button><button class="btn" data-go="qpcr">Switch to qPCR</button></div>
        <p class="note">${!hasStd ? 'No standards marked yet. ' : ''}${!hasVal ? 'No readings yet.' : ''}</p></div>`;
      return h;
    }
    const R = AS.analyzePlate(P, st.opt); st.lastPlate = R;
    if (R.error) return h + `<div class="card"><div class="flag warn">${esc(R.error)}</div></div>`;
    const u = esc(st.opt.unit), fit = R.fit, M = R.M;
    const pos = R.stds.filter((s) => s.conc > 0), xmin = Math.min(...pos.map((s) => s.conc)), xmax = Math.max(...pos.map((s) => s.conc));
    const logx = st.opt.model !== 'lin' && st.opt.model !== 'quad';
    const cx = []; for (let i = 0; i <= 160; i++) cx.push(logx ? xmin / 2 * Math.pow((xmax * 2) / (xmin / 2), i / 160) : xmax * 1.1 * i / 160);
    const unkPts = R.unks.filter((x) => Number.isFinite(x.conc));
    const plot = Kit.plot({ w: 640, h: 380, logx, xlab: `Concentration (${st.opt.unit})`, ylab: 'Signal' + (R.blank ? ' (blank-subtracted)' : ''), legend: true,
      series: [
        { x: cx, y: cx.map((x) => M.f(x, fit.p)), type: 'line', name: M.name, color: Kit.PAL[0] },
        { x: R.stds.flatMap((s) => s.vals.map(() => s.conc)), y: R.stds.flatMap((s) => s.vals), type: 'scatter', name: 'Standards', color: Kit.PAL[0], hollow: true, size: 4 },
        { x: unkPts.map((x) => x.conc / x.dil), y: unkPts.map((x) => x.mean), type: 'scatter', name: 'Unknowns (on plate)', color: Kit.PAL[2], size: 3.5 },
      ],
      bands: Number.isFinite(R.lloq) ? [{ x0: logx ? xmin / 2 : 0, x1: R.lloq, op: 0.25 }, { x0: R.uloq, x1: xmax * 2, op: 0.25 }] : [] });
    h += `<div class="grid2"><div class="card" id="fig-std"><h2>Standard curve${Kit.figButtons('fig-std', 'standard-curve')}</h2>${plot}<p class="note">Shaded: outside the quantifiable range (LLOQ–ULOQ).</p></div>
      <div class="card"><h2>Fit</h2><div class="kv"><b>Model</b><span>${M.name}</span><b>Weighting</b><span>${st.opt.weight === 'none' ? 'none' : st.opt.weight}</span>
      ${M.pn.map((n, i) => `<b>${esc(n)}</b><span class="num">${f(fit.p[i])} ± ${f(fit.se[i])}</span>`).join('')}
      <b>R²</b><span class="num">${f(fit.r2, 5)}</span><b>RMSE</b><span class="num">${f(fit.rmse)}</span><b>Blank (mean)</b><span class="num">${f(R.blank)}</span>
      <b>LLOQ</b><span class="num">${f(R.lloq)} ${u}</span><b>ULOQ</b><span class="num">${f(R.uloq)} ${u}</span>${R.lod != null ? `<b>LOD (blank + 3 SD)</b><span class="num">${f(R.lod)} ${u}</span>` : ''}</div>
      <h3 style="margin-top:14px">Checks</h3>${R.warnings.length ? R.warnings.map((w) => `<div class="flag warn">${esc(w)}</div>`).join('') : '<div class="flag ok">All standards within 80–120 % recovery and below the CV limit.</div>'}
      <p class="note">LLOQ/ULOQ: lowest and highest standard that back-calculates within 80–120 % and meets the CV limit.</p></div></div>`;
    h += `<div class="card"><h2>Standards</h2><div class="scroll"><table class="t"><tr><th class="n">Nominal (${u})</th><th>Wells</th><th class="n">Mean signal</th><th class="n">SD</th><th class="n">CV %</th><th class="n">Back-calculated</th><th class="n">Recovery %</th></tr>
      ${R.stds.map((s) => `<tr><td class="n">${f(s.conc)}</td><td>${s.wells.join(', ')}</td><td class="n">${f(s.mean, 4)}</td><td class="n">${f(s.sd, 4)}</td><td class="n">${s.cv > st.opt.cvLimit ? `<span class="chip warn">${f(s.cv, 1)}</span>` : f(s.cv, 1)}</td><td class="n">${f(s.back)}</td><td class="n">${Math.abs(s.rec - 100) <= 20 ? f(s.rec, 1) : `<span class="chip bad">${f(s.rec, 1)}</span>`}</td></tr>`).join('')}</table></div></div>`;
    h += `<div class="card"><h2>Samples (${R.unks.length})<span class="spacer"></span><button class="btn sm" data-go="csv">Export CSV</button></h2><div class="scroll"><table class="t"><tr><th>Sample</th><th>Wells</th><th class="n">Mean signal</th><th class="n">CV %</th><th class="n">Dilution</th><th class="n">Concentration (${u})</th><th class="n">SD</th><th>Flag</th></tr>
      ${R.unks.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.wells.join(', ')}</td><td class="n">${f(x.mean, 4)}</td><td class="n">${x.cvFlag ? `<span class="chip warn">${f(x.cv, 1)}</span>` : f(x.cv, 1)}</td><td class="n">${x.dil}</td><td class="n"><b>${f(x.conc)}</b></td><td class="n">${f(x.concSd)}</td><td>${x.flag ? `<span class="chip ${x.flag === 'outside curve' ? 'bad' : 'warn'}">${x.flag}</span>` : '<span class="chip ok">in range</span>'}</td></tr>`).join('')}</table></div>
      <p class="note">Samples flagged above ULOQ need a higher dilution; below LLOQ, a lower dilution or a more sensitive assay.</p></div>`;
    Kit.status(`${R.unks.length} samples · ${R.stds.length} standard levels · R² ${f(fit.r2, 4)}`);
    return h;
  }
  function bindPlate() {
    const main = $('#main');
    main.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { st.view = b.dataset.v; render(); }));
    main.querySelectorAll('[data-go]').forEach((b) => (b.onclick = { demo: demoPlate, paste: pasteReadings, qpcr: () => { st.mode = 'qpcr'; render(); }, csv: exportCsv }[b.dataset.go]));
    const tbl = $('#plate'); if (!tbl) return;
    let a = null, additive = false;
    const box = (k1, k2) => { const p = AS.parseWell(k1), q = AS.parseWell(k2), o = []; for (let r = Math.min(p[0], q[0]); r <= Math.max(p[0], q[0]); r++) for (let c = Math.min(p[1], q[1]); c <= Math.max(p[1], q[1]); c++) o.push(AS.wellId(r, c)); return o; };
    let base = new Set();
    const paint = (k) => { st.sel = new Set(base); box(a, k).forEach((x) => st.sel.add(x)); tbl.querySelectorAll('td[data-k]').forEach((td) => td.classList.toggle('sel', st.sel.has(td.dataset.k))); };
    tbl.addEventListener('pointerdown', (e) => {
      const td = e.target.closest('td[data-k]'), th = e.target.closest('th');
      additive = e.shiftKey || e.metaKey || e.ctrlKey; base = additive ? new Set(st.sel) : new Set();
      if (th) { const ws = th.dataset.row != null ? Array.from({ length: st.plate.C }, (_, c) => AS.wellId(+th.dataset.row, c)) : th.dataset.col != null ? Array.from({ length: st.plate.R }, (_, r) => AS.wellId(r, +th.dataset.col)) : allWells(); st.sel = base; ws.forEach((x) => st.sel.add(x)); renderSide(); tbl.querySelectorAll('td[data-k]').forEach((t) => t.classList.toggle('sel', st.sel.has(t.dataset.k))); return; }
      if (!td) return; a = td.dataset.k; paint(a); tbl.setPointerCapture(e.pointerId);
    });
    tbl.addEventListener('pointermove', (e) => { if (!a) return; const el = document.elementFromPoint(e.clientX, e.clientY); const td = el && el.closest('td[data-k]'); if (td) paint(td.dataset.k); });
    tbl.addEventListener('pointerup', () => { if (a) { a = null; renderSide(); } });
    tbl.addEventListener('dblclick', (e) => { const td = e.target.closest('td[data-k]'); if (td) editWell(td.dataset.k); });
  }
  function editWell(k) {
    const w = st.plate.wells[k] || { type: 'unk' };
    Kit.dlg({ title: 'Well ' + k, okLabel: 'Save', body: `<div class="row"><label class="f">Type <select id="w1">${Object.keys(AS.TYPES).map((t) => `<option value="${t}" ${w.type === t ? 'selected' : ''}>${AS.TYPES[t].label}</option>`).join('')}<option value="">Empty</option></select></label>
      <label class="f">Concentration <input id="w2" type="number" step="any" value="${w.conc || ''}"></label><label class="f">Name <input id="w3" value="${esc(w.name || '')}" style="width:110px"></label><label class="f">Dilution <input id="w4" type="number" step="any" value="${w.dil || 1}"></label><label class="f">Reading <input id="w5" type="number" step="any" value="${st.plate.values[k] != null ? st.plate.values[k] : ''}"></label></div>`,
      ok: (d) => { snap(); const t = $('#w1', d).value; if (!t) delete st.plate.wells[k]; else st.plate.wells[k] = { type: t, conc: +$('#w2', d).value || undefined, name: $('#w3', d).value || undefined, dil: +$('#w4', d).value || 1 }; const v = Kit.num($('#w5', d).value); if (Number.isFinite(v)) st.plate.values[k] = v; else delete st.plate.values[k]; persist(); render(); } });
  }

  /* --- qPCR main --- */
  function qDefaults(reset) {
    const rows = st.qrows; if (!rows) return; const q = st.qopt;
    const targets = [...new Set(rows.filter((r) => r.task === 'unk').map((r) => r.target))];
    if (reset || !q.refs.some((t) => targets.includes(t))) { q.refs = targets.filter((t) => AS.REF_GUESS.test(t)); if (!q.refs.length) q.refs = [targets[0]]; }
    const samples = [...new Set(rows.filter((r) => r.task === 'unk').map((r) => r.sample))];
    if (reset) q.groups = {};
    samples.forEach((s) => { if (!q.groups[s]) { const g = rows.find((r) => r.sample === s && r.group); q.groups[s] = g ? g.group : AS.autoGroup(s); } });
    const gs = [...new Set(samples.map((s) => q.groups[s]))];
    if (reset || !gs.includes(q.control)) q.control = gs.find((g) => /ctrl|control|untreated|vehicle|mock|wt|baseline|day ?0/i.test(g)) || gs[0];
  }
  function qpcrMain() {
    const rows = st.qrows;
    if (!rows) return `<div class="card empty" style="max-width:none"><img src="favicon.svg" alt=""><h1>Cq values in, fold changes out.</h1><p>Paste or open your instrument’s results (or an RDML file). AssayScale averages technical replicates, normalises to one or more reference genes, corrects for amplification efficiency, compares biological groups and flags NTCs, noisy replicates and unstable references.</p><div class="row"><button class="btn primary" data-go="demoq">Try the qPCR demo</button><button class="btn" data-go="pasteq">Paste results</button><button class="btn" data-go="open">Open file…</button></div><p class="note">Formats: tab/CSV exports with Sample, Target and Cq/Ct columns · RDML (.rdml)</p></div>`;
    qDefaults(false);
    const q = st.qopt, effs = AS.efficiency(rows);
    const targets = [...new Set(rows.filter((r) => r.task === 'unk').map((r) => r.target))];
    const E = {}; targets.forEach((t) => { E[t] = q.effMode === '100' ? 2 : q.effMode === 'manual' ? 1 + (q.effManual[t] || 100) / 100 : effs[t] ? effs[t].E : 2; });
    const R = AS.analyzeQpcr(rows, { refs: q.refs, control: q.control, eff: E, groups: q.groups, sdLimit: q.sdLimit, cqMax: q.cqMax }); st.lastQ = R;
    let h = '';
    if (R.error) return `<div class="card"><div class="flag warn">${esc(R.error)}</div></div>`;
    /* chart */
    const goi = R.goi, gn = R.groupNames;
    const groups = gn.map((g, gi) => ({ name: g, color: Kit.PAL[gi % 10], vals: goi.map((t) => { const r = R.table.find((x) => x.target === t && x.group === g); return r ? (q.log2 ? r.log2fc : r.fc) : NaN; }), lo: goi.map((t) => { const r = R.table.find((x) => x.target === t && x.group === g); return r ? (q.log2 ? r.log2fc - r.se2 : r.lo) : NaN; }), hi: goi.map((t) => { const r = R.table.find((x) => x.target === t && x.group === g); return r ? (q.log2 ? r.log2fc + r.se2 : r.hi) : NaN; }), marks: goi.map((t) => { const r = R.table.find((x) => x.target === t && x.group === g); return r && r.p < 0.001 ? '***' : r && r.p < 0.01 ? '**' : r && r.p < 0.05 ? '*' : ''; }) }));
    const method = Object.values(E).every((e) => Math.abs(e - 2) < 1e-9) && q.refs.length === 1 ? 'ΔΔCq (Livak, 2^−ΔΔCq)' : 'efficiency-corrected ΔΔCq (Pfaffl)' + (q.refs.length > 1 ? ' with the geometric mean of ' + q.refs.length + ' reference genes' : '');
    h += `<div class="card" id="fig-fc"><h2>Relative expression vs ${esc(R.control)}${Kit.figButtons('fig-fc', 'fold-change')}</h2>${Kit.bars({ cats: goi, groups, ylab: q.log2 ? 'log2 fold change' : 'Fold change', hline: q.log2 ? 0 : 1, w: 720, h: 340 })}
      <p class="note">Method: ${method}. Error bars: ± SEM of biological replicates (or propagated technical error when a group has one sample). * p < 0.05, ** p < 0.01, *** p < 0.001, Welch t-test on log-scale values vs the control group, not corrected for multiple comparisons.</p></div>`;
    h += `<div class="card"><h2>Results<span class="spacer"></span><button class="btn sm" data-go="csv">Export CSV</button></h2><div class="scroll"><table class="t"><tr><th>Target</th><th>Group</th><th class="n">n</th><th class="n">Fold change</th><th class="n">Range (± SEM)</th><th class="n">log2 FC</th><th class="n">p</th></tr>
      ${R.table.map((r) => `<tr><td>${esc(r.target)}</td><td>${esc(r.group)}${r.group === R.control ? ' <span class="chip">control</span>' : ''}</td><td class="n">${r.n}</td><td class="n"><b>${f(r.fc, 3)}</b></td><td class="n">${f(r.lo, 3)} – ${f(r.hi, 3)}</td><td class="n">${f(r.log2fc, 2)}</td><td class="n">${r.group === R.control ? '' : Number.isFinite(r.p) ? (r.p < 0.05 ? `<b>${f(r.p, 4)}</b>` : f(r.p, 4)) : 'n < 2'}</td></tr>`).join('')}</table></div></div>`;
    /* QC */
    const fl = [...R.flags, ...R.warnings.map((w) => ({ level: 'warn', text: w }))];
    h += `<div class="grid2"><div class="card"><h2>Quality checks <span class="chip ${fl.some((x) => x.level === 'bad') ? 'bad' : fl.length ? 'warn' : 'ok'}">${fl.length} issue(s)</span></h2><div class="scroll" style="max-height:300px">${fl.length ? fl.map((x) => `<div class="flag ${x.level}">${esc(x.text)}</div>`).join('') : '<div class="flag ok">No issues: replicates are tight, NTCs are clean and the references look stable.</div>'}</div>
      ${R.genorm ? `<h3 style="margin-top:12px">Reference stability (geNorm M, lower is more stable)</h3><table class="t">${R.genorm.map((g) => `<tr><td>${esc(g.ref)}</td><td class="n">${f(g.M, 3)}</td><td>${g.M <= 0.5 ? '<span class="chip ok">stable</span>' : '<span class="chip warn">check</span>'}</td></tr>`).join('')}</table>` : ''}</div>
      <div class="card"><h2>Samples and groups</h2><p class="note">Samples with the same group are biological replicates. Group names were guessed from the sample names; edit them here.</p><div class="scroll" style="max-height:300px"><table class="t"><tr><th>Sample</th><th>Group</th>${R.targets.map((t) => `<th class="n">${esc(t)} Cq</th>`).join('')}</tr>
      ${R.samples.map((s) => `<tr><td>${esc(s)}</td><td><input class="g" data-grp="${esc(s)}" value="${esc(q.groups[s] || '')}"></td>${R.targets.map((t) => { const x = R.tech[s + '\u0001' + t]; return `<td class="n" title="${x ? x.cqs.map((c) => f(c, 2)).join(', ') : ''}">${x ? f(x.mean, 2) + (x.sd > q.sdLimit ? ' <span class="chip warn">±' + f(x.sd, 2) + '</span>' : '') : '–'}</td>`; }).join('')}</tr>`).join('')}</table></div></div></div>`;
    /* efficiency */
    const ek = Object.keys(effs);
    if (ek.length) {
      const series = []; ek.forEach((t, i) => { const e = effs[t]; series.push({ x: e.pts.map((p) => p.qty), y: e.pts.map((p) => p.cq), type: 'scatter', color: Kit.PAL[i], name: `${t}: E = ${f(e.eff, 1)} %`, size: 3.4 }); const xs = [Math.min(...e.pts.map((p) => p.qty)), Math.max(...e.pts.map((p) => p.qty))]; series.push({ x: xs, y: xs.map((x) => e.intercept + e.slope * Math.log10(x)), type: 'line', color: Kit.PAL[i], nolegend: true }); });
      h += `<div class="grid2"><div class="card" id="fig-eff"><h2>Standard curves (efficiency)${Kit.figButtons('fig-eff', 'qpcr-efficiency')}</h2>${Kit.plot({ w: 560, h: 320, logx: true, xlab: 'Quantity', ylab: 'Cq', series, legend: true })}</div>
        <div class="card"><h2>Efficiency</h2><table class="t"><tr><th>Target</th><th class="n">Slope</th><th class="n">Efficiency</th><th class="n">R²</th><th class="n">Levels</th><th></th></tr>${ek.map((t) => { const e = effs[t]; const ok = e.eff >= 90 && e.eff <= 110 && e.r2 >= 0.98; return `<tr><td>${esc(t)}</td><td class="n">${f(e.slope, 3)}</td><td class="n">${f(e.eff, 1)} %</td><td class="n">${f(e.r2, 4)}</td><td class="n">${e.levels}</td><td><span class="chip ${ok ? 'ok' : 'warn'}">${ok ? 'good' : 'check'}</span></td></tr>`; }).join('')}</table><p class="note">Acceptable: 90–110 % with R² ≥ 0.98. Slope −3.32 corresponds to 100 %.</p></div></div>`;
    }
    h += meltCard();
    Kit.status(`${rows.length} wells · ${R.samples.length} samples · ${R.targets.length} targets · references: ${q.refs.join(', ')}`);
    return h;
  }
  function meltCard() {
    if (!st.melt) return `<div class="card"><h2>Melt curves</h2><p class="note">Paste or drop melt-curve data (first column temperature, one column per well) to check for a single specific product per well.</p><button class="btn sm" data-go="melt">Paste melt data…</button></div>`;
    let curves; try { curves = AS.parseMelt(st.melt); } catch (e) { curves = []; }
    const res = curves.map((c) => ({ c, p: AS.meltPeaks(c) }));
    const wellT = {}; (st.qrows || []).forEach((r) => { if (r.well) wellT[r.well] = r.target; });
    const byT = {}; res.forEach((r) => { const t = wellT[r.c.well] || 'unassigned'; (byT[t] = byT[t] || []).push(r.p.Tm); });
    const series = res.map((r, i) => ({ x: r.c.T, y: r.p.d, type: 'line', color: Kit.PAL[i % 10], width: 1.3, name: r.c.well }));
    return `<div class="grid2"><div class="card" id="fig-melt"><h2>Melt curves (−dF/dT)${Kit.figButtons('fig-melt', 'melt-curves')}</h2>${Kit.plot({ w: 560, h: 320, xlab: 'Temperature (°C)', ylab: '−dF/dT', series, legend: res.length <= 12 })}<button class="btn sm" data-go="melt">Replace melt data…</button></div>
      <div class="card"><h2>Melting temperatures</h2><div class="scroll" style="max-height:300px"><table class="t"><tr><th>Well</th><th>Target</th><th class="n">Tm (°C)</th><th class="n">Peaks</th><th></th></tr>${res.map((r) => { const t = wellT[r.c.well] || '–', med = byT[wellT[r.c.well] || 'unassigned'] ? Kit.median(byT[wellT[r.c.well] || 'unassigned'].filter(Number.isFinite)) : NaN; const multi = r.p.peaks.length > 1, off = Math.abs(r.p.Tm - med) > 1; return `<tr><td>${esc(r.c.well)}</td><td>${esc(t)}</td><td class="n">${f(r.p.Tm, 2)}</td><td class="n">${r.p.peaks.length}</td><td>${multi ? '<span class="chip bad">extra product</span>' : off ? '<span class="chip warn">Tm shift</span>' : '<span class="chip ok">single peak</span>'}</td></tr>`; }).join('')}</table></div><p class="note">A second peak (often below 80 °C) suggests primer dimers or off-target products.</p></div></div>`;
  }
  function bindQpcr() {
    const main = $('#main');
    main.querySelectorAll('[data-go]').forEach((b) => (b.onclick = { demoq: demoQpcr, pasteq: pasteQpcr, open: Kit.openFiles, csv: exportCsv, melt: pasteMelt }[b.dataset.go]));
    main.querySelectorAll('[data-grp]').forEach((i) => (i.onchange = () => { st.qopt.groups[i.dataset.grp] = i.value.trim() || i.dataset.grp; persist(); render(); }));
  }
  function pasteMelt() { Kit.dlg({ title: 'Melt-curve data', width: 620, okLabel: 'Use', body: `<p class="note">Wide format: first column temperature, then one column per well (header = well id, e.g. A1). Long format: Well, Temperature, Fluorescence.</p><textarea id="pm" rows="12"></textarea>`, ok: (d) => { st.melt = $('#pm', d).value; persist(); render(); } }); }

  /* ---------- export ---------- */
  function exportCsv() {
    if (st.mode === 'plate' && st.lastPlate && !st.lastPlate.error) {
      const R = st.lastPlate, rows = [['Sample', 'Type', 'Wells', 'Mean signal', 'CV %', 'Dilution', `Concentration (${st.opt.unit})`, 'SD', 'Flag']];
      R.unks.forEach((x) => rows.push([x.name, x.type, x.wells.join(' '), x.mean, x.cv, x.dil, x.conc, x.concSd, x.flag || 'in range']));
      rows.push([]); rows.push(['Standard', 'Mean signal', 'SD', 'CV %', 'Back-calculated', 'Recovery %']);
      R.stds.forEach((s) => rows.push([s.conc, s.mean, s.sd, s.cv, s.back, s.rec]));
      rows.push([]); rows.push(['Model', R.M.name]); R.M.pn.forEach((n, i) => rows.push([n, R.fit.p[i], R.fit.se[i]])); rows.push(['R²', R.fit.r2], ['LLOQ', R.lloq], ['ULOQ', R.uloq]);
      Kit.download('assayscale-plate-results.csv', Kit.csv(rows), 'text/csv');
    } else if (st.lastQ && !st.lastQ.error) {
      const R = st.lastQ, rows = [['Target', 'Group', 'n', 'Fold change', 'Lower (−SEM)', 'Upper (+SEM)', 'log2 FC', 'SEM (log2)', 'p (Welch)']];
      R.table.forEach((r) => rows.push([r.target, r.group, r.n, r.fc, r.lo, r.hi, r.log2fc, r.se2, r.p]));
      rows.push([]); rows.push(['Sample', 'Group', ...R.targets.map((t) => t + ' mean Cq'), ...R.targets.map((t) => t + ' SD')]);
      R.samples.forEach((s) => rows.push([s, st.qopt.groups[s], ...R.targets.map((t) => (R.tech[s + '\u0001' + t] || {}).mean), ...R.targets.map((t) => (R.tech[s + '\u0001' + t] || {}).sd)]));
      Kit.download('assayscale-qpcr-results.csv', Kit.csv(rows), 'text/csv');
    } else Kit.toast('Nothing to export yet.');
  }
  /* ---------- PDF report ---------- */
  const strip = (h) => String(h).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  function pdfReport() {
    if (st.mode === 'plate') {
      const R = st.lastPlate, P = st.plate;
      if (!R || R.error) return Kit.toast('Mark standards and paste readings first.');
      const u = st.opt.unit, layout = [];
      for (let r = 0; r < P.R; r++) layout.push([AS.rowName(r), ...Array.from({ length: P.C }, (_, c) => { const k = AS.wellId(r, c), w = P.wells[k]; const lab = !w ? '' : w.type === 'std' ? 'S ' + Kit.f(w.conc) : w.type === 'blank' ? 'Blank' : w.name || w.type; return (w && w.out ? '×' : '') + lab; })]);
      const values = []; for (let r = 0; r < P.R; r++) values.push([AS.rowName(r), ...Array.from({ length: P.C }, (_, c) => { const v = P.values[AS.wellId(r, c)]; return Number.isFinite(v) ? f(v, 3) : ''; })]);
      Kit.PDF.report({ title: 'Plate assay report', subtitle: `${R.M.name} · weighting ${st.opt.weight} · ${R.stds.length} standard levels · ${R.unks.length} samples · ${new Date().toLocaleString('en-GB')}`, file: 'assayscale-plate-report', blocks: [
        { h: 'Summary' },
        { kv: [['Model', R.M.name], ['Weighting', st.opt.weight], ['Blank subtraction', st.opt.blank ? 'mean of blanks = ' + f(R.blank) : 'off'], ...R.M.pn.map((nm, i) => [nm, `${f(R.fit.p[i])} ± ${f(R.fit.se[i])}`]), ['R²', f(R.fit.r2, 5)], ['LLOQ / ULOQ', `${f(R.lloq)} / ${f(R.uloq)} ${u}`], ...(R.lod != null ? [['LOD (blank + 3 SD)', f(R.lod) + ' ' + u]] : []), ['Excluded wells', R.excluded.length ? R.excluded.join(', ') : 'none']] },
        { flags: R.warnings.length ? R.warnings.map((t) => ({ level: 'warn', text: t })) : [{ level: 'ok', text: 'All standards within 80–120 % recovery and below the CV limit.' }] },
        { fig: document.querySelector('#fig-std svg'), w: 0.8, caption: 'Standard curve. Open circles: standard wells; filled: samples at their on-plate concentration. Shaded: outside LLOQ–ULOQ.' },
        { h: 'Standards' }, { table: { head: [`Nominal (${u})`, 'Wells', 'Mean signal', 'SD', 'CV %', 'Back-calculated', 'Recovery %'], rows: R.stds.map((s) => [f(s.conc), s.wells.join(', '), f(s.mean, 4), f(s.sd, 4), f(s.cv, 1), f(s.back), f(s.rec, 1)]) } },
        { h: 'Samples' }, { table: { head: ['Sample', 'Wells', 'Mean signal', 'CV %', 'Dilution', `Concentration (${u})`, 'SD', 'Flag'], rows: R.unks.map((x) => [x.name, x.wells.join(', '), f(x.mean, 4), f(x.cv, 1), x.dil, f(x.conc), f(x.concSd), x.flag || 'in range']) } },
        { pagebreak: true }, { h: 'Plate layout' }, { table: { head: ['', ...Array.from({ length: P.C }, (_, c) => String(c + 1))], rows: layout } }, { p: 'S = standard (concentration), × = excluded from the analysis.', muted: true },
        { h: 'Readings' }, { table: { head: ['', ...Array.from({ length: P.C }, (_, c) => String(c + 1))], rows: values } },
      ] });
    } else {
      const R = st.lastQ; if (!R || R.error) return Kit.toast('Load qPCR results first.');
      const fl = [...R.flags, ...R.warnings.map((w) => ({ level: 'warn', text: w }))];
      const effs = AS.efficiency(st.qrows);
      Kit.PDF.report({ title: 'qPCR relative expression report', subtitle: `${R.samples.length} samples · targets: ${R.goi.join(', ')} · reference genes: ${R.refs.join(', ')} · control group: ${R.control} · ${new Date().toLocaleString('en-GB')}`, file: 'assayscale-qpcr-report', blocks: [
        { fig: document.querySelector('#fig-fc svg'), caption: strip(document.querySelector('#fig-fc .note') ? document.querySelector('#fig-fc .note').innerHTML : '') },
        { h: 'Fold changes' }, { table: { head: ['Target', 'Group', 'n', 'Fold change', 'Range (± SEM)', 'log2 FC', 'p (Welch)'], rows: R.table.map((r) => [r.target, r.group, r.n, f(r.fc, 3), `${f(r.lo, 3)} – ${f(r.hi, 3)}`, f(r.log2fc, 2), r.group === R.control ? 'control' : Number.isFinite(r.p) ? f(r.p, 4) : 'n < 2']) } },
        { h: 'Quality checks' }, { flags: fl.length ? fl : [{ level: 'ok', text: 'No issues found.' }] },
        R.genorm ? { kv: R.genorm.map((g) => [`geNorm M · ${g.ref}`, f(g.M, 3)]) } : null,
        { h: 'Mean Cq per sample' }, { table: { head: ['Sample', 'Group', ...R.targets], rows: R.samples.map((s) => [s, st.qopt.groups[s] || '', ...R.targets.map((t) => { const x = R.tech[s + '\u0001' + t]; return x ? f(x.mean, 2) + (x.sd > st.qopt.sdLimit ? ' ±' + f(x.sd, 2) : '') : '–'; })]) } },
        Object.keys(effs).length ? { h: 'Amplification efficiency' } : null,
        Object.keys(effs).length ? { fig: document.querySelector('#fig-eff svg'), w: 0.75 } : null,
        Object.keys(effs).length ? { table: { head: ['Target', 'Slope', 'Efficiency %', 'R²', 'Levels'], rows: Object.keys(effs).map((t) => [t, f(effs[t].slope, 3), f(effs[t].eff, 1), f(effs[t].r2, 4), effs[t].levels]) } } : null,
        document.querySelector('#fig-melt svg') ? { h: 'Melt curves' } : null,
        document.querySelector('#fig-melt svg') ? { fig: document.querySelector('#fig-melt svg'), w: 0.75 } : null,
        { p: 'Method: technical replicates averaged; relative quantity E^(−Cq) normalised to the geometric mean of the reference genes; fold change vs the control group on the log scale. With one reference and E = 2 this equals 2^−ΔΔCq.', muted: true },
      ] });
    }
  }
  function helpDlg() {
    Kit.dlg({ title: 'How AssayScale calculates', width: 680, body: `<div class="legal">
      <h4>Plate assays</h4><p>Blank wells are averaged and subtracted (optional). Standards are fitted by weighted least squares (Levenberg–Marquardt). 4PL: y = d + (a − d) / (1 + (x/c)^b); 5PL adds an asymmetry exponent g. Each standard level is back-calculated from its mean signal; recovery outside 80–120 % or CV above the limit is flagged. LLOQ and ULOQ are the lowest and highest standards that pass. Unknowns are interpolated from their mean signal and multiplied by the dilution factor; the SD column comes from interpolating each replicate well.</p>
      <h4>qPCR</h4><p>Technical replicates are averaged per sample and target. Relative quantity Q = E^(−Cq), where E is the amplification factor (2 = 100 %). The normalisation factor is the geometric mean of Q over the reference genes, so NRQ = Q(target) / NF. Fold change = mean NRQ of a group / mean NRQ of the control group, averaged on the log scale. With one reference and 100 % efficiency this is exactly 2^−ΔΔCq (Livak); otherwise it is the efficiency-corrected (Pfaffl) form. Efficiency comes from Cq vs log10 quantity of standard wells: E = 10^(−1/slope).</p>
      <p>p-values: Welch t-test of log NRQ of each group vs control (biological replicates, n ≥ 2 per group). Reference stability: geNorm M (mean SD of pairwise log2 ratios).</p>
      <h4>Melt curves</h4><p>−dF/dT is computed with a 5-point difference and smoothed; peaks above 20 % of the maximum and more than 2 °C apart are counted. Tm is interpolated with a parabola.</p></div>` });
  }

  render();
  if (/[?&]demo=qpcr/.test(location.search)) demoQpcr(); else if (/[?&]demo/.test(location.search)) demoPlate();
})();
