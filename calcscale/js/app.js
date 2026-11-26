/* CalcScale: everyday lab calculators. Every card recalculates as you type. */
(function () {
  'use strict';
  const { $, esc } = Kit;
  Kit.init({ app: 'CalcScale', key: 'cs', report: pdfReport, keys: [['/', 'Filter calculators']], menus: {
    File: () => [{ l: 'PDF of shown calculations', h: '⌘P', f: () => Kit.safe(pdfReport) }],
    Calculators: () => C.map((c) => ({ l: c.title, f: () => { $('#q').value = ''; Kit.$$('.calc').forEach((el) => (el.hidden = false)); const e = $('#c-' + c.id); e.scrollIntoView({ behavior: 'smooth', block: 'center' }); e.querySelector('input,select').focus(); } })),
  } });
  addEventListener('keydown', (e) => { if (e.key === '/' && !Kit.typing(e)) { e.preventDefault(); $('#q').focus(); } });
  /* PDF of every visible calculator: inputs as entered, then the result (tables kept as tables) */
  function pdfReport() {
    const blocks = [];
    Kit.$$('.calc').filter((el) => !el.hidden).forEach((el) => {
      const c = C.find((x) => 'c-' + x.id === el.id); blocks.push({ h: c.title });
      const kv = [];
      el.querySelectorAll('label.f').forEach((l) => {
        const i = l.querySelector('input,select'); if (!i || i.id.endsWith('_u')) return;
        const unit = l.querySelector('select[id$="_u"]'), suf = l.querySelector('.muted');
        const name = l.firstChild.textContent.trim(), v = i.tagName === 'SELECT' ? i.options[i.selectedIndex].text : i.value;
        kv.push([name, v + (unit ? ' ' + unit.value : suf ? ' ' + suf.textContent : '')]);
      });
      blocks.push({ kv });
      const res = $('#r-' + c.id), tbl = res.querySelector('table');
      const txt = Array.from(res.childNodes).filter((nd) => nd.nodeName !== 'TABLE').map((nd) => nd.textContent).join(' ').replace(/\s+/g, ' ').trim();
      if (txt) blocks.push({ flags: [{ level: 'ok', text: txt }] });
      if (tbl) { const rows = Array.from(tbl.rows).map((r) => Array.from(r.cells).map((td) => td.textContent)); blocks.push({ table: { head: rows[0], rows: rows.slice(1) } }); }
    });
    if (!blocks.length) return Kit.toast('No calculators shown; clear the filter.');
    Kit.PDF.report({ title: 'Lab calculations', subtitle: 'Inputs and results as entered · ' + new Date().toLocaleString('en-GB'), file: 'calcscale-calculations', blocks });
  }

  const U = {
    conc: { M: 1, mM: 1e-3, 'µM': 1e-6, nM: 1e-9, pM: 1e-12 },
    mass: { g: 1, mg: 1e-3, 'µg': 1e-6, ng: 1e-9, kg: 1e3 },
    vol: { L: 1, mL: 1e-3, 'µL': 1e-6 },
  };
  const g = (n) => { const v = (s) => Kit.num(s); const e = $('#' + n); return e ? (e.tagName === 'SELECT' ? e.value : v(e.value)) : NaN; };
  /* human formatting with automatic unit choice */
  const best = (v, kind) => { if (!Number.isFinite(v)) return '–'; const u = U[kind], ks = Object.keys(u).filter((k) => k !== 'kg').sort((a, b) => u[b] - u[a]); for (const k of ks) if (Math.abs(v) >= u[k] * 0.9999 || k === ks[ks.length - 1]) return `${fmt(v / u[k])} ${k}`; };
  const fmt = (x) => (!Number.isFinite(x) ? '–' : Math.abs(x) >= 1e5 || (Math.abs(x) < 1e-3 && x !== 0) ? x.toExponential(3) : String(Number(x.toPrecision(5))));
  const inp = (id, label, val, unitKind, unit) => `<label class="f">${label}<span class="row" style="gap:4px;margin:0"><input type="number" step="any" id="${id}" value="${val}">${unitKind ? `<select id="${id}_u">${Object.keys(U[unitKind]).map((k) => `<option ${k === unit ? 'selected' : ''}>${k}</option>`).join('')}</select>` : unit ? `<span class="muted">${unit}</span>` : ''}</span></label>`;
  const sel = (id, label, opts, v) => `<label class="f">${label}<select id="${id}">${opts.map((o) => `<option value="${esc(Array.isArray(o) ? o[0] : o)}" ${(Array.isArray(o) ? o[0] : o) === v ? 'selected' : ''}>${esc(Array.isArray(o) ? o[1] : o)}</option>`).join('')}</select></label>`;
  const val = (id, kind) => g(id) * U[kind][$('#' + id + '_u').value];

  const C = [];
  const card = (id, title, keys, html, calc) => C.push({ id, title, keys, html, calc });

  /* 1 molarity */
  card('mol', 'Molarity (mass ⇄ concentration ⇄ volume)', 'molar solution weigh mass mw', `
    ${sel('mol_s', 'Solve for', [['mass', 'Mass to weigh'], ['conc', 'Concentration'], ['vol', 'Volume']], 'mass')}
    <div class="row">${inp('mol_mw', 'Molecular weight', 58.44, null, 'g/mol')}${inp('mol_c', 'Concentration', 150, 'conc', 'mM')}</div>
    <div class="row">${inp('mol_v', 'Volume', 500, 'vol', 'mL')}${inp('mol_m', 'Mass', 4.383, 'mass', 'g')}</div>`,
    () => { const s = g('mol_s'), mw = g('mol_mw'); if (s === 'mass') return `Weigh <b>${best(val('mol_c', 'conc') * val('mol_v', 'vol') * mw, 'mass')}</b> and make up to ${fmt(g('mol_v'))} ${$('#mol_v_u').value}.`; if (s === 'conc') return `Concentration: <b>${best(val('mol_m', 'mass') / mw / val('mol_v', 'vol'), 'conc')}</b>`; return `Dissolve to a final volume of <b>${best(val('mol_m', 'mass') / mw / val('mol_c', 'conc'), 'vol')}</b>.`; });

  /* 2 dilution */
  card('dil', 'Dilution (C₁V₁ = C₂V₂)', 'dilute stock working c1v1', `
    ${sel('dil_s', 'Solve for', [['v1', 'Stock volume V₁'], ['c2', 'Final concentration C₂'], ['v2', 'Final volume V₂'], ['c1', 'Stock concentration C₁']], 'v1')}
    <div class="row">${inp('dil_c1', 'Stock C₁', 10, 'conc', 'mM')}${inp('dil_v1', 'Stock volume V₁', 50, 'vol', 'µL')}</div>
    <div class="row">${inp('dil_c2', 'Final C₂', 100, 'conc', 'µM')}${inp('dil_v2', 'Final volume V₂', 5, 'vol', 'mL')}</div>`,
    () => { const s = g('dil_s'), c1 = val('dil_c1', 'conc'), v1 = val('dil_v1', 'vol'), c2 = val('dil_c2', 'conc'), v2 = val('dil_v2', 'vol');
      if (s === 'v1') { const x = (c2 * v2) / c1; return c2 > c1 ? 'The final concentration is higher than the stock.' : `Take <b>${best(x, 'vol')}</b> of stock and add <b>${best(v2 - x, 'vol')}</b> of diluent (1 : ${fmt(c1 / c2)}).`; }
      if (s === 'c2') return `Final concentration <b>${best((c1 * v1) / v2, 'conc')}</b>`;
      if (s === 'v2') return `Dilute to <b>${best((c1 * v1) / c2, 'vol')}</b> (add ${best((c1 * v1) / c2 - v1, 'vol')}).`;
      return `Stock concentration <b>${best((c2 * v2) / v1, 'conc')}</b>`; });

  /* 3 serial dilution */
  card('ser', 'Serial dilution series', 'standard curve twofold tenfold', `
    <div class="row">${inp('ser_c', 'Top concentration', 1000, 'conc', 'nM')}${inp('ser_f', 'Dilution factor', 2)}</div>
    <div class="row">${inp('ser_n', 'Number of tubes', 8)}${inp('ser_v', 'Final volume per tube', 200, 'vol', 'µL')}</div>`,
    () => { const c = val('ser_c', 'conc'), fct = g('ser_f'), n = Math.min(30, Math.max(1, Math.round(g('ser_n')))), v = val('ser_v', 'vol'); if (!(fct > 1)) return 'Dilution factor must be above 1.';
      const tr = v / (fct - 1); /* each tube keeps v after passing on tr: holds v + tr before transfer */
      let h = `<p style="margin:0 0 6px">Fill tubes 2–${n} with <b>${best(v, 'vol')}</b> diluent and tube 1 with <b>${best(v + tr, 'vol')}</b> of the top concentration. Transfer <b>${best(tr, 'vol')}</b> from each tube to the next and mix; discard ${best(tr, 'vol')} from the last tube. Every tube ends with ${best(v, 'vol')}.</p>`;
      h += `<table class="t"><tr><th>Tube</th><th class="n">Concentration</th></tr>${Array.from({ length: n }, (_, i) => `<tr><td>${i + 1}</td><td class="n">${best(c / Math.pow(fct, i), 'conc')}</td></tr>`).join('')}</table>`; return h; });

  /* 4 buffer */
  const BUF = [['Tris', 8.07, -0.028], ['HEPES', 7.48, -0.014], ['MOPS', 7.14, -0.011], ['MES', 6.1, -0.011], ['PIPES', 6.76, -0.0085], ['Phosphate (pKa₂)', 7.2, -0.0028], ['Acetate', 4.76, 0.0002], ['Citrate (pKa₃)', 6.4, 0], ['Bis-Tris', 6.46, -0.017], ['Bicine', 8.26, -0.018], ['Tricine', 8.05, -0.021], ['TAPS', 8.4, -0.018], ['Glycine (pKa₂)', 9.6, -0.025], ['CHES', 9.3, -0.011], ['Carbonate (pKa₂)', 10.33, -0.009], ['CAPS', 10.4, -0.009]];
  card('buf', 'Buffer (Henderson–Hasselbalch)', 'ph pka tris hepes phosphate acetate', `
    ${sel('buf_b', 'Buffer', BUF.map((b, i) => [String(i), `${b[0]} (pKa ${b[1]} at 25 °C)`]), '0')}
    <div class="row">${inp('buf_ph', 'Target pH', 7.5)}${inp('buf_t', 'Temperature', 25, null, '°C')}</div>
    <div class="row">${inp('buf_c', 'Buffer concentration', 50, 'conc', 'mM')}${inp('buf_v', 'Volume', 1, 'vol', 'L')}</div>`,
    () => { const b = BUF[+g('buf_b')], pka = b[1] + b[2] * (g('buf_t') - 25), pH = g('buf_ph'), r = Math.pow(10, pH - pka), tot = val('buf_c', 'conc') * val('buf_v', 'vol'), base = (tot * r) / (1 + r), acid = tot - base;
      const warn = Math.abs(pH - pka) > 1 ? `<p class="note" style="color:var(--warn)">pH is more than 1 unit from the pKa; buffering capacity is poor.</p>` : '';
      return `pKa at ${fmt(g('buf_t'))} °C: <b>${pka.toFixed(2)}</b> · base : acid = <b>${fmt(r)}</b><br>Basic form ${fmt(base * 1e3)} mmol (${fmt((100 * r) / (1 + r))} %), acidic form ${fmt(acid * 1e3)} mmol.<br>From the free acid: dissolve ${fmt(tot * 1e3)} mmol and add <b>${fmt(base * 1e3)} mmol</b> strong base (e.g. ${best(base / 1, 'vol')} of 1 M NaOH), then check with a pH meter.${warn}`; });

  /* 5 MW from formula */
  const AW = { H: 1.008, He: 4.0026, Li: 6.94, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, K: 39.098, Ca: 40.078, Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38, Se: 78.971, Br: 79.904, Rb: 85.468, Sr: 87.62, Mo: 95.95, Ag: 107.87, Cd: 112.41, Sn: 118.71, I: 126.9, Cs: 132.91, Ba: 137.33, Gd: 157.25, Pt: 195.08, Au: 196.97, Hg: 200.59, Pb: 207.2, U: 238.03, Cr: 51.996, V: 50.942, Ti: 47.867, As: 74.922, Bi: 208.98, W: 183.84, Ce: 140.12, La: 138.91 };
  const parseFormula = (s) => {
    const parts = s.replace(/\s/g, '').split(/[·.•*]/); const tot = {};
    parts.forEach((p) => { const m = /^(\d+)(.*)$/.exec(p), mult = m && m[2] ? +m[1] : 1, body = m && m[2] ? m[2] : p; let i = 0;
      const group = () => { const c = {}; while (i < body.length && body[i] !== ')' && body[i] !== ']') { if (body[i] === '(' || body[i] === '[') { i++; const sub = group(); i++; const n = num(); Object.keys(sub).forEach((k) => (c[k] = (c[k] || 0) + sub[k] * n)); } else { const e = /^[A-Z][a-z]?/.exec(body.slice(i)); if (!e) throw new Error('Cannot read “' + body.slice(i) + '”'); if (!(e[0] in AW)) throw new Error('Unknown element ' + e[0]); i += e[0].length; const n = num(); c[e[0]] = (c[e[0]] || 0) + n; } } return c; };
      const num = () => { const d = /^\d+(\.\d+)?/.exec(body.slice(i)); if (d) { i += d[0].length; return +d[0]; } return 1; };
      const c = group(); Object.keys(c).forEach((k) => (tot[k] = (tot[k] || 0) + c[k] * mult)); });
    return tot; };
  card('mw', 'Molecular weight from formula', 'formula mass composition hydrate', `<label class="f">Formula (hydrates with · or .) <input id="mw_f" value="CuSO4·5H2O" style="width:100%"></label>`,
    () => { try { const c = parseFormula($('#mw_f').value); const mw = Object.keys(c).reduce((s, k) => s + AW[k] * c[k], 0); return `MW = <b>${mw.toFixed(3)} g/mol</b><table class="t" style="margin-top:6px"><tr><th>Element</th><th class="n">Count</th><th class="n">Mass %</th></tr>${Object.keys(c).map((k) => `<tr><td>${k}</td><td class="n">${fmt(c[k])}</td><td class="n">${((100 * AW[k] * c[k]) / mw).toFixed(2)}</td></tr>`).join('')}</table>`; } catch (e) { return esc(e.message); } });

  /* 6 nucleic acid concentration */
  card('na', 'Nucleic acid concentration (A260)', 'dna rna nanodrop purity 260 280', `
    <div class="row">${inp('na_a', 'A260', 0.75)}${inp('na_d', 'Dilution factor', 10)}${inp('na_l', 'Path length', 1, null, 'cm')}</div>
    <div class="row">${sel('na_t', 'Type', [['50', 'dsDNA (50 µg/mL per A)'], ['33', 'ssDNA (33)'], ['40', 'RNA (40)'], ['20', 'Oligo (~20)']], '50')}${inp('na_r1', 'A260/280', 1.85)}${inp('na_r2', 'A260/230', 2.1)}</div>`,
    () => { const c = (g('na_a') * +g('na_t') * g('na_d')) / g('na_l'), r1 = g('na_r1'), r2 = g('na_r2'), t = g('na_t'); const ok1 = t === '40' ? 2.0 : 1.8;
      return `Concentration <b>${fmt(c)} ng/µL</b> (µg/mL)<br>${Number.isFinite(r1) ? `A260/280 ${fmt(r1)}: ${r1 < ok1 - 0.1 ? 'protein or phenol contamination likely' : 'pure'} (expected ≈ ${ok1})<br>` : ''}${Number.isFinite(r2) ? `A260/230 ${fmt(r2)}: ${r2 < 1.8 ? 'salt, guanidine or carbohydrate carry-over likely' : 'clean'} (expected 2.0–2.2)` : ''}`; });

  /* 7 copy number */
  card('copy', 'DNA / RNA copy number and moles', 'copies plasmid pmol molecules', `
    <div class="row">${inp('cp_m', 'Amount', 10, 'mass', 'ng')}${inp('cp_l', 'Length', 5000, null, 'bp / nt')}</div>${sel('cp_t', 'Type', [['650', 'dsDNA (650 g/mol per bp)'], ['330', 'ssDNA (330 per nt)'], ['340', 'RNA (340 per nt)']], '650')}`,
    () => { const m = val('cp_m', 'mass'), mw = g('cp_l') * +g('cp_t'), mol = m / mw; return `MW ≈ ${fmt(mw / 1000)} kDa · <b>${fmt(mol * 1e12)} pmol</b> · <b>${fmt(mol * 6.02214076e23)} copies</b>`; });

  /* 8 protein A280 */
  card('prot', 'Protein concentration (A280)', 'protein extinction coefficient tryptophan tyrosine', `
    <div class="row">${inp('pr_a', 'A280', 0.62)}${inp('pr_l', 'Path length', 1, null, 'cm')}${inp('pr_mw', 'MW', 66430, null, 'Da')}</div>
    <div class="row">${inp('pr_w', 'Trp (W)', 2)}${inp('pr_y', 'Tyr (Y)', 21)}${inp('pr_c', 'Cystines (S–S)', 17)}</div>${inp('pr_e', 'or ε₂₈₀ directly (blank = from sequence)', '', null, 'M⁻¹cm⁻¹')}`,
    () => { const e = Number.isFinite(g('pr_e')) && g('pr_e') > 0 ? g('pr_e') : 5500 * g('pr_w') + 1490 * g('pr_y') + 125 * g('pr_c'), M = g('pr_a') / (e * g('pr_l')); return `ε = ${fmt(e)} M⁻¹cm⁻¹ (A₀.₁% = ${fmt(e / g('pr_mw'))})<br>Concentration <b>${best(M, 'conc')}</b> = <b>${fmt(M * g('pr_mw'))} mg/mL</b>`; });

  /* 9 centrifuge */
  card('rcf', 'Centrifuge RPM ⇄ RCF (× g)', 'rotor speed g-force rpm', `
    ${sel('rcf_s', 'Solve for', [['rcf', 'RCF from RPM'], ['rpm', 'RPM from RCF']], 'rcf')}<div class="row">${inp('rcf_r', 'Rotor radius', 8.4, null, 'cm')}${inp('rcf_n', 'RPM', 13000)}${inp('rcf_g', 'RCF', 16000, null, '× g')}</div>`,
    () => (g('rcf_s') === 'rcf' ? `RCF = <b>${fmt(1.118e-5 * g('rcf_r') * g('rcf_n') ** 2)} × g</b>` : `Speed = <b>${fmt(Math.sqrt(g('rcf_g') / (1.118e-5 * g('rcf_r'))))} rpm</b>`));

  /* 10 hemocytometer and seeding */
  card('hemo', 'Cell count (hemocytometer)', 'cells viability trypan neubauer', `
    <div class="row">${inp('he_l', 'Live cells counted', 182)}${inp('he_d', 'Dead cells counted', 9)}</div><div class="row">${inp('he_q', 'Large squares counted', 4)}${inp('he_x', 'Dilution (e.g. trypan 1:1 = 2)', 2)}</div>`,
    () => { const per = (g('he_l') / g('he_q')) * g('he_x') * 1e4, via = (100 * g('he_l')) / (g('he_l') + g('he_d')); return `Live cells <b>${fmt(per)} /mL</b> · viability <b>${fmt(via)} %</b>`; });
  card('seed', 'Cell seeding', 'plate wells seeding density suspension', `
    <div class="row">${inp('sd_c', 'Cell suspension', 1.2e6, null, 'cells/mL')}${inp('sd_n', 'Cells per well', 5000)}</div><div class="row">${inp('sd_w', 'Wells', 96)}${inp('sd_v', 'Volume per well', 100, 'vol', 'µL')}${inp('sd_x', 'Excess', 10, null, '%')}</div>`,
    () => { const k = 1 + g('sd_x') / 100, tot = g('sd_w') * val('sd_v', 'vol') * k, cells = g('sd_w') * g('sd_n') * k, susp = (cells / g('sd_c')) * 1e-3; return susp > tot ? 'The suspension is too dilute for this seeding density.' : `Mix <b>${best(susp, 'vol')}</b> cell suspension with <b>${best(tot - susp, 'vol')}</b> medium (total ${best(tot, 'vol')}).`; });

  /* 11 concentration units */
  card('conv', 'Concentration units (molar ⇄ mass)', 'convert mg/ml molar ng/ul µg', `
    <div class="row">${inp('cv_v', 'Value', 2.5)}${sel('cv_u', 'Unit', ['M', 'mM', 'µM', 'nM', 'pM', 'g/L', 'mg/mL', 'µg/mL', 'ng/µL', 'ng/mL'], 'mg/mL')}${inp('cv_mw', 'MW', 150000, null, 'g/mol')}</div>`,
    () => { const mass = { 'g/L': 1, 'mg/mL': 1, 'µg/mL': 1e-3, 'ng/µL': 1e-3, 'ng/mL': 1e-6 }, u = g('cv_u'), mw = g('cv_mw'); const gl = u in mass ? g('cv_v') * mass[u] : g('cv_v') * U.conc[u] * mw, M = gl / mw;
      return `<b>${best(M, 'conc')}</b> · <b>${fmt(gl)} mg/mL</b> · ${fmt(gl * 1e3)} µg/mL (= ng/µL)`; });

  /* 12 percent solutions */
  card('pct', 'Percent solutions', 'w/v v/v percent agarose', `
    <div class="row">${sel('pc_t', 'Type', [['wv', '% w/v (g per 100 mL)'], ['vv', '% v/v (mL per 100 mL)']], 'wv')}${inp('pc_p', 'Percent', 1.5, null, '%')}${inp('pc_v', 'Final volume', 100, 'vol', 'mL')}</div>`,
    () => { const amt = (g('pc_p') / 100) * val('pc_v', 'vol') * 1e3; return g('pc_t') === 'wv' ? `Dissolve <b>${best(amt, 'mass')}</b> to ${fmt(g('pc_v'))} ${$('#pc_v_u').value}.` : `Use <b>${best(amt * 1e-3, 'vol')}</b> and make up to ${fmt(g('pc_v'))} ${$('#pc_v_u').value}.`; });

  /* render all cards */
  $('#calcs').innerHTML = C.map((c) => `<div class="card calc" id="c-${c.id}" data-k="${esc((c.title + ' ' + c.keys).toLowerCase())}"><h2>${esc(c.title)}</h2>${c.html}<div class="res" id="r-${c.id}"></div></div>`).join('');
  const upd = (c) => { let h; try { h = c.calc(); } catch (e) { h = esc(e.message); } $('#r-' + c.id).innerHTML = h; };
  C.forEach((c) => { $('#c-' + c.id).addEventListener('input', () => upd(c)); $('#c-' + c.id).addEventListener('change', () => upd(c)); upd(c); });
  $('#q').oninput = (e) => { const q = e.target.value.toLowerCase().trim(); Kit.$$('.calc').forEach((el) => (el.hidden = q && !el.dataset.k.includes(q))); };
  Kit.status(C.length + ' calculators · nothing is sent anywhere');
})();
