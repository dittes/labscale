/* AssayScale engine: plate model, standard-curve fitting, qPCR relative quantification, melt curves, RDML import, demo data. */
(function () {
  'use strict';
  const AS = (globalThis.AS = {});
  const { mean, sd } = Kit;

  /* ---------- plates ---------- */
  AS.FORMATS = { 96: [8, 12], 384: [16, 24], 48: [6, 8], 24: [4, 6] };
  AS.rowName = (r) => String.fromCharCode(65 + r);
  AS.wellId = (r, c) => AS.rowName(r) + (c + 1);
  AS.parseWell = (s) => { const m = /^\s*([A-Pa-p])\s*0?(\d{1,2})\s*$/.exec(s || ''); return m ? [m[1].toUpperCase().charCodeAt(0) - 65, +m[2] - 1] : null; };
  AS.newPlate = (fmt) => { const [R, C] = AS.FORMATS[fmt || 96]; return { fmt: fmt || 96, R, C, wells: {}, values: {} }; };
  /* well: {type:'std'|'unk'|'blank'|'ctrl', conc, name, dil} */
  AS.TYPES = { std: { label: 'Standard', color: '#2563eb' }, unk: { label: 'Unknown', color: '#2f9e44' }, blank: { label: 'Blank', color: '#868e96' }, ctrl: { label: 'Control', color: '#e8590c' } };

  /* paste: plate-shaped grid (optionally with row/column labels) or "A1 value" list */
  AS.parseReadings = (txt, plate) => {
    const rows = Kit.parseTable(txt), out = {};
    let list = 0; rows.forEach((r) => { if (r.length >= 2 && AS.parseWell(r[0]) && Number.isFinite(Kit.num(r[r.length - 1]))) list++; });
    if (list >= 4) { rows.forEach((r) => { const w = AS.parseWell(r[0]); const v = Kit.num(r[r.length - 1]); if (w && Number.isFinite(v)) out[AS.wellId(w[0], w[1])] = v; }); return out; }
    /* grid: find rows with ≥ C numeric cells (row label like "A" allowed) */
    const numRows = rows.map((r) => { const lab = /^[A-Pa-p]$/.test(r[0]) ? r.slice(1) : r; const ns = lab.map(Kit.num); return ns.filter(Number.isFinite).length >= Math.min(plate.C, 3) ? ns : null; }).filter(Boolean);
    numRows.slice(0, plate.R).forEach((ns, r) => ns.slice(0, plate.C).forEach((v, c) => { if (Number.isFinite(v)) out[AS.wellId(r, c)] = v; }));
    return out;
  };

  /* ---------- standard-curve models ---------- */
  const L10 = Math.log10;
  AS.MODELS = {
    '4pl': {
      name: '4-parameter logistic (4PL)', pn: ['Bottom (a)', 'Slope (b)', 'EC50 (c)', 'Top (d)'],
      f: (x, p) => p[3] + (p[0] - p[3]) / (1 + Math.pow(Math.max(x, 1e-300) / p[2], p[1])),
      inv: (y, p) => { const r = (p[0] - p[3]) / (y - p[3]) - 1; return r > 0 ? p[2] * Math.pow(r, 1 / p[1]) : NaN; },
      p0: (x, y) => { const o = sortXY(x, y); return [o.y[0], 1, Kit.median(x.filter((v) => v > 0)), o.y[o.y.length - 1]]; },
    },
    '5pl': {
      name: '5-parameter logistic (5PL)', pn: ['Bottom (a)', 'Slope (b)', 'Mid (c)', 'Top (d)', 'Asymmetry (g)'],
      f: (x, p) => p[3] + (p[0] - p[3]) / Math.pow(1 + Math.pow(Math.max(x, 1e-300) / p[2], p[1]), p[4]),
      inv: (y, p) => { const r = Math.pow((p[0] - p[3]) / (y - p[3]), 1 / p[4]) - 1; return r > 0 ? p[2] * Math.pow(r, 1 / p[1]) : NaN; },
      p0: (x, y) => [...AS.MODELS['4pl'].p0(x, y), 1], bounds: [null, null, [1e-12, 1e12], null, [0.05, 20]],
    },
    lin: { name: 'Linear', pn: ['Intercept', 'Slope'], f: (x, p) => p[0] + p[1] * x, inv: (y, p) => (y - p[0]) / p[1], p0: () => [0, 1] },
    loglin: { name: 'Log-linear (y vs log10 x)', pn: ['Intercept', 'Slope'], f: (x, p) => p[0] + p[1] * L10(x), inv: (y, p) => Math.pow(10, (y - p[0]) / p[1]), p0: () => [0, 1] },
    loglog: { name: 'Log-log (power)', pn: ['log10 A', 'Exponent'], f: (x, p) => Math.pow(10, p[0]) * Math.pow(x, p[1]), inv: (y, p) => Math.pow(y / Math.pow(10, p[0]), 1 / p[1]), p0: () => [0, 1] },
    quad: { name: 'Quadratic', pn: ['a', 'b', 'c'], f: (x, p) => p[0] + p[1] * x + p[2] * x * x, inv: (y, p) => { const [a, b, c] = p; if (Math.abs(c) < 1e-15) return (y - a) / b; const D = b * b - 4 * c * (a - y); if (D < 0) return NaN; const r1 = (-b + Math.sqrt(D)) / (2 * c), r2 = (-b - Math.sqrt(D)) / (2 * c); return [r1, r2].filter((v) => v >= 0).sort((u, v) => u - v)[0]; }, p0: () => [0, 1, 0] },
  };
  function sortXY(x, y) { const i = x.map((_, k) => k).sort((a, b) => x[a] - x[b]); return { x: i.map((k) => x[k]), y: i.map((k) => y[k]) }; }

  /* full plate analysis: o {model, weight:'none'|'1/y'|'1/y2', blank:true, cvLimit} */
  AS.analyzePlate = (plate, o) => {
    const W = plate.wells, V = plate.values, res = { warnings: [] };
    const blanks = Object.keys(W).filter((k) => W[k].type === 'blank' && !W[k].out && Number.isFinite(V[k])).map((k) => V[k]);
    res.blank = o.blank && blanks.length ? mean(blanks) : 0;
    const val = (k) => (Number.isFinite(V[k]) && !(W[k] && W[k].out) ? V[k] - res.blank : NaN);
    res.excluded = Object.keys(W).filter((k) => W[k].out);
    /* group standards by concentration */
    const sg = {};
    Object.keys(W).forEach((k) => { const w = W[k]; if (w.type === 'std' && Number.isFinite(val(k)) && w.conc > 0) (sg[w.conc] = sg[w.conc] || []).push({ k, v: val(k) }); });
    const concs = Object.keys(sg).map(Number).sort((a, b) => a - b);
    res.stds = concs.map((c) => { const vs = sg[c].map((e) => e.v); const m = mean(vs), s = sd(vs); return { conc: c, wells: sg[c].map((e) => e.k), vals: vs, mean: m, sd: s, cv: (100 * s) / Math.abs(m) }; });
    if (concs.length < (o.model === 'lin' || o.model === 'loglin' || o.model === 'loglog' ? 2 : o.model === 'quad' ? 3 : 4)) { res.error = 'Not enough standard levels for this model. Mark standards with their concentrations in the plate layout.'; return res; }
    const M = AS.MODELS[o.model];
    const X = [], Y = [];
    res.stds.forEach((s) => s.vals.forEach((v) => { X.push(s.conc); Y.push(v); }));
    const w = o.weight === '1/y2' ? Y.map((y) => 1 / Math.max(y * y, 1e-12)) : o.weight === '1/y' ? Y.map((y) => 1 / Math.max(Math.abs(y), 1e-12)) : null;
    let fit;
    if (o.model === 'lin') { const l = Kit.linfit(X, Y); fit = Kit.lm(M.f, [l.a, l.b], X, Y, { w }); }
    else if (o.model === 'loglin') { const l = Kit.linfit(X.map(L10), Y); fit = Kit.lm(M.f, [l.a, l.b], X, Y, { w }); }
    else if (o.model === 'loglog') { const ok = Y.map((y) => y > 0); const l = Kit.linfit(X.filter((_, i) => ok[i]).map(L10), Y.filter((_, i) => ok[i]).map(L10)); fit = Kit.lm(M.f, [l.a, l.b], X, Y, { w }); }
    else {
      fit = Kit.lm(M.f, M.p0(X, Y), X, Y, { w, bounds: M.bounds, iter: 400 });
      if (o.model === '4pl') { /* try the mirrored start too and keep the better fit */
        const p1 = M.p0(X, Y); p1[1] = -1; const f2 = Kit.lm(M.f, p1, X, Y, { w, iter: 400 }); if (f2.chi2 < fit.chi2) fit = f2;
      }
    }
    res.fit = fit; res.model = o.model; res.M = M;
    /* back-calculated standards */
    res.stds.forEach((s) => { s.back = M.inv(s.mean, fit.p); s.rec = (100 * s.back) / s.conc; });
    const okStd = res.stds.filter((s) => Number.isFinite(s.rec) && Math.abs(s.rec - 100) <= 20 && !(s.cv > o.cvLimit));
    res.lloq = okStd.length ? okStd[0].conc : NaN; res.uloq = okStd.length ? okStd[okStd.length - 1].conc : NaN;
    /* LOD: mean(blank) + 3 SD(blank) mapped through the curve (blank-corrected → 3 SD) */
    if (blanks.length >= 2) { const yl = (o.blank ? 0 : mean(blanks)) + 3 * sd(blanks); res.lod = M.inv(yl, fit.p); }
    /* unknowns grouped by name */
    const ug = {};
    Object.keys(W).forEach((k) => { const u = W[k]; if ((u.type === 'unk' || u.type === 'ctrl') && Number.isFinite(val(k))) { const n = u.name || k; (ug[n] = ug[n] || { name: n, type: u.type, dil: u.dil || 1, wells: [], vals: [] }).wells.push(k); ug[n].vals.push(val(k)); } });
    res.unks = Object.values(ug).map((u) => {
      const conc = u.vals.map((v) => M.inv(v, fit.p) * u.dil);
      const ok = conc.filter(Number.isFinite), m = mean(u.vals), cm = ok.length ? mean(ok) : NaN;
      const raw = M.inv(m, fit.p);
      let flag = '';
      if (!Number.isFinite(raw)) flag = 'outside curve';
      else if (raw < res.lloq) flag = '< LLOQ'; else if (raw > res.uloq) flag = '> ULOQ';
      const cv = (100 * sd(u.vals)) / Math.abs(m);
      return { ...u, mean: m, cv, conc: Number.isFinite(raw) ? raw * u.dil : NaN, concSd: ok.length > 1 ? sd(ok) : NaN, flag, cvFlag: cv > o.cvLimit };
    }).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    res.stds.forEach((s) => { if (s.cv > o.cvLimit) res.warnings.push(`Standard ${Kit.f(s.conc)}: replicate CV ${Kit.f(s.cv, 1)} % is above ${o.cvLimit} %.`); });
    const bad = res.stds.filter((s) => !(Math.abs(s.rec - 100) <= 20));
    if (bad.length) res.warnings.push(`${bad.length} standard level(s) back-calculate outside 80–120 %: ${bad.map((s) => Kit.f(s.conc)).join(', ')}.`);
    if (fit.r2 < 0.98) res.warnings.push(`R² = ${Kit.f(fit.r2, 4)} — check the model choice and outlier wells.`);
    return res;
  };

  /* ---------- qPCR ---------- */
  const HEAD = { well: /^(well|pos(ition)?|well position)$/i, sample: /^(sample|sample name|name)$/i, target: /^(target|target name|detector|gene|assay|primer)$/i, cq: /^(cq|ct|cт|c\(t\)|cp|crt|cq mean)$/i, task: /^(task|content|type|role)$/i, qty: /^(quantity|qty|starting quantity|concentration|conc|copies)$/i, group: /^(group|condition|treatment|biological group)$/i };
  /* table text → rows {well, sample, target, cq, task, qty, group} */
  AS.parseQpcr = (txt) => {
    const rows = Kit.parseTable(txt);
    let h = rows.findIndex((r) => r.some((c) => HEAD.cq.test(c.trim())) && r.some((c) => HEAD.sample.test(c.trim()) || HEAD.target.test(c.trim())));
    if (h < 0) throw new Error('No header row with a Cq/Ct column and a Sample or Target column was found.');
    const hdr = rows[h].map((c) => c.trim()), col = {};
    Object.keys(HEAD).forEach((k) => { col[k] = hdr.findIndex((c) => HEAD[k].test(c)); });
    const out = [];
    rows.slice(h + 1).forEach((r) => {
      const g = (k) => (col[k] >= 0 ? (r[col[k]] || '').trim() : '');
      const sample = g('sample'), target = g('target'); if (!sample && !target) return;
      const cqs = g('cq'), cq = Kit.num(cqs);
      let task = g('task').toLowerCase();
      task = /ntc|no template|neg/.test(task) || /^ntc$|no.?template|^h2o$|^water$/i.test(sample) ? 'ntc' : /std|standard/.test(task) ? 'std' : 'unk';
      out.push({ well: g('well'), sample: sample || '(none)', target: target || 'Target', cq: Number.isFinite(cq) ? cq : NaN, undet: !Number.isFinite(cq), task, qty: Kit.num(g('qty')), group: g('group') });
    });
    if (!out.length) throw new Error('The table has a header but no data rows.');
    return out;
  };
  AS.REF_GUESS = /^(gapdh|actb|b-?actin|beta-?actin|18s|rn18s|b2m|hprt1?|tbp|ppia|rplp0|ubc|ywhaz|sdha|gusb|ef1a|eef1a1|tubb|rpl13a|hmbs)$/i;
  AS.autoGroup = (s) => s.replace(/[\s_\-.]*(rep|r|bio|br|n|#)?\s*\d+$/i, '').trim() || s;

  /* efficiency from standard rows (Cq vs log10 quantity) */
  AS.efficiency = (rows) => {
    const out = {};
    const t = {}; rows.filter((r) => r.task === 'std' && r.qty > 0 && Number.isFinite(r.cq)).forEach((r) => (t[r.target] = t[r.target] || []).push(r));
    Object.keys(t).forEach((k) => {
      const lv = new Set(t[k].map((r) => r.qty)); if (lv.size < 3) return;
      const l = Kit.linfit(t[k].map((r) => Math.log10(r.qty)), t[k].map((r) => r.cq));
      out[k] = { slope: l.b, intercept: l.a, r2: l.r2, E: Math.pow(10, -1 / l.b), eff: (Math.pow(10, -1 / l.b) - 1) * 100, pts: t[k], levels: lv.size };
    });
    return out;
  };

  /* relative quantification. o: {refs:[], control (group name), eff:{target: E (amplification factor, 2 = 100 %)}, groups:{sample: group}, sdLimit, cqMax} */
  AS.analyzeQpcr = (rows, o) => {
    const res = { warnings: [], flags: [] };
    const unk = rows.filter((r) => r.task === 'unk');
    const targets = [...new Set(unk.map((r) => r.target))], samples = [...new Set(unk.map((r) => r.sample))];
    const refs = o.refs.filter((t) => targets.includes(t)), goi = targets.filter((t) => !refs.includes(t));
    res.targets = targets; res.samples = samples; res.refs = refs; res.goi = goi;
    if (!refs.length) { res.error = 'Choose at least one reference gene.'; return res; }
    /* technical replicate summary */
    const tech = {};
    unk.forEach((r) => { const k = r.sample + '\u0001' + r.target; (tech[k] = tech[k] || { sample: r.sample, target: r.target, cqs: [], undet: 0, wells: [] }); if (r.undet) tech[k].undet++; else tech[k].cqs.push(r.cq); tech[k].wells.push(r.well); });
    Object.values(tech).forEach((t) => {
      t.mean = t.cqs.length ? mean(t.cqs) : NaN; t.sd = t.cqs.length > 1 ? sd(t.cqs) : 0; t.n = t.cqs.length;
      if (t.sd > o.sdLimit) res.flags.push({ level: 'warn', text: `${t.sample} · ${t.target}: technical replicate SD ${Kit.f(t.sd, 2)} cycles (limit ${o.sdLimit}).` });
      if (t.undet) res.flags.push({ level: t.n ? 'warn' : 'bad', text: `${t.sample} · ${t.target}: ${t.undet} of ${t.undet + t.n} well(s) undetermined.` });
      if (t.mean > o.cqMax) res.flags.push({ level: 'warn', text: `${t.sample} · ${t.target}: mean Cq ${Kit.f(t.mean, 2)} is above ${o.cqMax} (low expression, less precise).` });
    });
    res.tech = tech;
    /* NTC */
    rows.filter((r) => r.task === 'ntc').forEach((r) => { if (!r.undet && r.cq < o.cqMax) res.flags.push({ level: 'bad', text: `NTC ${r.well || ''} (${r.target}) amplified at Cq ${Kit.f(r.cq, 2)}: possible contamination or primer dimers.` }); });
    const E = (t) => o.eff[t] || 2;
    /* NRQ per sample/target with technical-error propagation on the log scale */
    const ln = {}; /* ln Q and its SD */
    Object.values(tech).forEach((t) => { ln[t.sample + '\u0001' + t.target] = { v: -t.mean * Math.log(E(t.target)), s: (t.sd / Math.sqrt(Math.max(1, t.n))) * Math.log(E(t.target)) }; });
    res.nrq = {};
    samples.forEach((s) => {
      const rl = refs.map((r) => ln[s + '\u0001' + r]).filter((q) => q && Number.isFinite(q.v));
      if (rl.length !== refs.length) { res.warnings.push(`${s}: a reference gene has no valid Cq; the sample is skipped.`); return; }
      const nf = mean(rl.map((q) => q.v)), nfs = Math.sqrt(rl.reduce((a, q) => a + q.s * q.s, 0)) / rl.length;
      res.nrq[s] = {};
      targets.forEach((t) => { const q = ln[s + '\u0001' + t]; if (q && Number.isFinite(q.v)) res.nrq[s][t] = { ln: q.v - nf, s: Math.sqrt(q.s * q.s + nfs * nfs) }; });
    });
    /* reference stability (geNorm M) */
    if (refs.length >= 2) {
      res.genorm = refs.map((j) => {
        const sds = refs.filter((k) => k !== j).map((k) => { const d = samples.map((s) => { const a = ln[s + '\u0001' + j], b = ln[s + '\u0001' + k]; return a && b ? (a.v - b.v) / Math.LN2 : NaN; }).filter(Number.isFinite); return d.length > 1 ? sd(d) : NaN; });
        return { ref: j, M: mean(sds) };
      });
      res.genorm.forEach((g) => { if (g.M > 0.5) res.warnings.push(`Reference ${g.ref}: geNorm M = ${Kit.f(g.M, 2)} (above 0.5 suggests unstable expression across samples).`); });
    }
    refs.forEach((r) => { const cs = samples.map((s) => tech[s + '\u0001' + r] && tech[s + '\u0001' + r].mean).filter(Number.isFinite); if (cs.length > 2 && Math.max(...cs) - Math.min(...cs) > 2) res.warnings.push(`Reference ${r} varies by ${Kit.f(Math.max(...cs) - Math.min(...cs), 1)} cycles across samples; check that it is stable in your conditions.`); });
    /* groups (biological replicates) */
    const grp = {}; samples.forEach((s) => { if (!res.nrq[s]) return; const g = (o.groups && o.groups[s]) || s; (grp[g] = grp[g] || []).push(s); });
    res.groupNames = Object.keys(grp);
    const ctrl = grp[o.control] ? o.control : res.groupNames[0]; res.control = ctrl;
    res.table = [];
    goi.forEach((t) => {
      const cl = grp[ctrl].map((s) => res.nrq[s][t]).filter(Boolean);
      const cMean = mean(cl.map((q) => q.ln));
      res.groupNames.forEach((g) => {
        const gl = grp[g].map((s) => res.nrq[s][t]).filter(Boolean); if (!gl.length || !cl.length) return;
        const v = gl.map((q) => q.ln), m = mean(v);
        let sE, nBio = v.length;
        if (v.length > 1) sE = sd(v) / Math.sqrt(v.length); else sE = gl[0].s;
        const log2fc = (m - cMean) / Math.LN2, fc = Math.exp(m - cMean);
        let p = NaN;
        if (g !== ctrl && v.length > 1 && cl.length > 1) p = Kit.welch(v, cl.map((q) => q.ln)).p;
        res.table.push({ target: t, group: g, n: nBio, fc, lo: Math.exp(m - cMean - sE), hi: Math.exp(m - cMean + sE), log2fc, se2: sE / Math.LN2, p, samples: grp[g] });
      });
    });
    return res;
  };

  /* melt curves: rows [T, f1, f2, …] with header of well ids → per well Tm and peak count */
  AS.parseMelt = (txt) => {
    const rows = Kit.parseTable(txt); const h = rows.findIndex((r) => r.length > 1 && !Number.isFinite(Kit.num(r[1])));
    const hdr = h >= 0 ? rows[h] : rows[0].map((_, i) => (i ? 'W' + i : 'T'));
    const data = rows.slice(h + 1).map((r) => r.map(Kit.num)).filter((r) => Number.isFinite(r[0]));
    /* long format: Well, Temperature, Fluorescence */
    if (hdr.length === 3 && /well/i.test(hdr[0])) {
      const by = {}; rows.slice(h + 1).forEach((r) => { const T = Kit.num(r[1]), F = Kit.num(r[2]); if (Number.isFinite(T) && Number.isFinite(F)) (by[r[0]] = by[r[0]] || []).push([T, F]); });
      return Object.keys(by).map((w) => { const a = by[w].sort((x, y) => x[0] - y[0]); return { well: w, T: a.map((p) => p[0]), F: a.map((p) => p[1]) }; });
    }
    return hdr.slice(1).map((w, i) => ({ well: w.trim(), T: data.map((r) => r[0]), F: data.map((r) => r[i + 1]) })).filter((c) => c.F.some(Number.isFinite));
  };
  AS.meltPeaks = (c) => {
    const n = c.T.length, d = [];
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); d.push(-(c.F[b] - c.F[a]) / (c.T[b] - c.T[a])); }
    const s = d.map((_, i) => mean(d.slice(Math.max(0, i - 2), Math.min(n, i + 3))));
    const mx = Math.max(...s), peaks = [];
    for (let i = 2; i < n - 2; i++) if (s[i] > s[i - 1] && s[i] >= s[i + 1] && s[i] > 0.2 * mx) {
      /* parabolic interpolation of the peak position */
      const y0 = s[i - 1], y1 = s[i], y2 = s[i + 1], den = y0 - 2 * y1 + y2, off = den ? (0.5 * (y0 - y2)) / den : 0;
      peaks.push({ T: c.T[i] + off * (c.T[i + 1] - c.T[i - 1]) / 2, h: y1 / mx });
    }
    const merged = []; peaks.sort((a, b) => b.h - a.h).forEach((p) => { if (!merged.some((q) => Math.abs(q.T - p.T) < 2)) merged.push(p); });
    return { d: s, peaks: merged.sort((a, b) => b.h - a.h), Tm: merged.length ? merged[0].T : NaN };
  };

  /* RDML (zip of XML) → qPCR rows */
  AS.readRdml = async (buf) => {
    let xml;
    try { const z = await Kit.unzip(buf); const k = Object.keys(z).find((n) => /\.xml$/i.test(n)) || Object.keys(z)[0]; xml = new TextDecoder().decode(z[k]); }
    catch (e) { xml = new TextDecoder().decode(new Uint8Array(buf)); }
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const kid = (el, n) => Array.from(el.children).find((c) => c.localName === n);
    const types = {}; Array.from(doc.getElementsByTagNameNS('*', 'sample')).forEach((s) => { const t = kid(s, 'type'); if (s.getAttribute('id')) types[s.getAttribute('id')] = t ? t.textContent : 'unkn'; });
    const qty = {}; Array.from(doc.getElementsByTagNameNS('*', 'sample')).forEach((s) => { const q = kid(s, 'quantity'); if (q && kid(q, 'value')) qty[s.getAttribute('id')] = +kid(q, 'value').textContent; });
    const out = [];
    Array.from(doc.getElementsByTagNameNS('*', 'react')).forEach((r) => {
      const smp = kid(r, 'sample'), sid = smp ? smp.getAttribute('id') : '?';
      Array.from(r.children).filter((c) => c.localName === 'data').forEach((d) => {
        const tar = kid(d, 'tar'), cqE = kid(d, 'cq'), cq = cqE ? +cqE.textContent : NaN, ty = types[sid] || 'unkn';
        out.push({ well: r.getAttribute('id'), sample: sid, target: tar ? tar.getAttribute('id') : 'Target', cq: cq > 0 ? cq : NaN, undet: !(cq > 0), task: ty === 'ntc' ? 'ntc' : ty === 'std' ? 'std' : 'unk', qty: qty[sid], group: '' });
      });
    });
    if (!out.length) throw new Error('No reactions with Cq values were found in this RDML file.');
    return out;
  };

  /* ---------- demo data ---------- */
  AS.demoPlate = () => {
    const r = Kit.rng(7), P = AS.newPlate(96), truth = [0.06, 1.15, 120, 2.6];
    const f = AS.MODELS['4pl'].f, concs = [1000, 500, 250, 125, 62.5, 31.25, 15.6, 0];
    for (let i = 0; i < 8; i++) for (let c = 0; c < 2; c++) {
      const k = AS.wellId(i, c);
      if (concs[i] === 0) P.wells[k] = { type: 'blank' }; else P.wells[k] = { type: 'std', conc: concs[i] };
      P.values[k] = +(f(concs[i] || 1e-9, truth) * (1 + 0.03 * Kit.gauss(r)) + 0.045).toFixed(4);
    }
    let n = 1;
    for (let c = 2; c < 12; c += 2) for (let i = 0; i < 8; i++) {
      const name = 'S' + String(n).padStart(2, '0'), true_c = Math.exp(Math.log(8) + r() * Math.log(180));
      [c, c + 1].forEach((cc) => { const k = AS.wellId(i, cc); P.wells[k] = { type: 'unk', name, dil: 2 }; P.values[k] = +(f(true_c / 2, truth) * (1 + 0.035 * Kit.gauss(r)) + 0.045).toFixed(4); });
      n++;
    }
    P.wells.H11 = { type: 'blank' }; P.wells.H12 = { type: 'blank' }; P.values.H11 = 0.106; P.values.H12 = 0.101;
    P.wells.H3.name = P.wells.H4.name = 'High';  P.values.H3 = 3.05; P.values.H4 = 3.1;
    return P;
  };
  AS.demoQpcr = () => {
    const r = Kit.rng(11), rows = [], R = 'ABCDEFGHIJKLMNOP';
    let w = 0; const well = () => { const k = R[Math.floor(w / 24)] + ((w % 24) + 1); w++; return k; };
    const groups = { Control: 0, 'Drug A': 1, 'Drug B': 2 }, base = { GAPDH: 18.2, ACTB: 17.4, IL6: 27.6, TNF: 25.1 };
    const eff = { GAPDH: 1.98, ACTB: 1.95, IL6: 1.92, TNF: 2.0 };
    const effect = { IL6: [0, 2.8, 0.4], TNF: [0, -1.3, 1.6] }; /* log2 fold changes */
    Object.keys(groups).forEach((g) => { for (let b = 1; b <= 3; b++) { const s = g + ' ' + b, load = Kit.gauss(r) * 0.5; Object.keys(base).forEach((t) => { const lfc = effect[t] ? effect[t][groups[g]] : 0; const mu = base[t] + load - (lfc + 0.25 * Kit.gauss(r)) / Math.log2(eff[t]); for (let k = 0; k < 3; k++) rows.push({ well: well(), sample: s, target: t, cq: +(mu + 0.09 * Kit.gauss(r)).toFixed(3), task: 'unk', group: g }); }); } });
    Object.keys(base).forEach((t) => { [1e5, 1e4, 1e3, 1e2, 1e1].forEach((q) => { for (let k = 0; k < 2; k++) rows.push({ well: well(), sample: 'Std ' + q, target: t, cq: +(base[t] + 3 - Math.log(q / 1e4) / Math.log(eff[t]) + 0.08 * Kit.gauss(r)).toFixed(3), task: 'std', qty: q }); }); });
    Object.keys(base).forEach((t) => { for (let k = 0; k < 2; k++) rows.push({ well: well(), sample: 'NTC', target: t, cq: t === 'TNF' && k === 0 ? 33.8 : NaN, task: 'ntc' }); });
    rows.forEach((x) => (x.undet = !Number.isFinite(x.cq)));
    const head = 'Well\tSample Name\tTarget Name\tTask\tQuantity\tGroup\tCT';
    return head + '\n' + rows.map((x) => [x.well, x.sample, x.target, x.task === 'std' ? 'STANDARD' : x.task === 'ntc' ? 'NTC' : 'UNKNOWN', x.qty || '', x.group || '', Number.isFinite(x.cq) ? x.cq : 'Undetermined'].join('\t')).join('\n');
  };
  AS.demoMelt = () => {
    const r = Kit.rng(5), T = []; for (let t = 65; t <= 95.01; t += 0.3) T.push(+t.toFixed(1));
    const curve = (tm, extra) => T.map((t) => { let f = 1 / (1 + Math.exp((t - tm) / 0.7)); if (extra) f += 0.35 / (1 + Math.exp((t - extra) / 0.9)); return +(f * 10000 + 200 + 40 * Kit.gauss(r)).toFixed(1); });
    const wells = [['A1', 84.1], ['A2', 84.2], ['A3', 84.0], ['A4', 81.6], ['A5', 81.5], ['A6', 81.7, 74.2], ['A7', 86.3], ['A8', 86.4], ['A9', 86.2]];
    const cols = wells.map((w) => curve(w[1], w[2]));
    return 'Temperature\t' + wells.map((w) => w[0]).join('\t') + '\n' + T.map((t, i) => [t, ...cols.map((c) => c[i])].join('\t')).join('\n');
  };
})();
