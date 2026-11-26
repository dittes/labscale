/* FlowScale engine: FCS 2.0/3.0/3.1 reader and writer, compensation, axis transforms, gates, population statistics, demo data. */
(function () {
  'use strict';
  const FS = (globalThis.FS = {});

  /* ---------- FCS ---------- */
  FS.readFcs = (buf, name) => {
    const u8 = new Uint8Array(buf), asc = (a, b) => String.fromCharCode(...u8.subarray(a, b));
    const ver = asc(0, 6); if (!/^FCS[23]\.\d/.test(ver)) throw new Error('Not an FCS file');
    const num = (a) => parseInt(asc(a, a + 8).trim() || '0', 10);
    const t0 = num(10), t1 = num(18); let d0 = num(26), d1 = num(34);
    const raw = new TextDecoder('latin1').decode(u8.subarray(t0, t1 + 1)), delim = raw[0];
    /* split on single delimiters; a doubled delimiter is an escaped literal */
    const parts = []; let cur = '';
    for (let i = 1; i < raw.length; i++) { const c = raw[i]; if (c === delim) { if (raw[i + 1] === delim) { cur += c; i++; } else { parts.push(cur); cur = ''; } } else cur += c; }
    if (cur) parts.push(cur);
    const kw = {}; for (let i = 0; i + 1 < parts.length; i += 2) kw[parts[i].trim().toUpperCase()] = parts[i + 1];
    if (!d0 && kw.$BEGINDATA) { d0 = +kw.$BEGINDATA; d1 = +kw.$ENDDATA; }
    const P = +kw.$PAR, N = +kw.$TOT, type = (kw.$DATATYPE || 'F').toUpperCase(), le = /^1,2(,3,4)?$/.test((kw.$BYTEORD || '1,2,3,4').trim());
    if ((kw.$MODE || 'L').toUpperCase() !== 'L') throw new Error('Only list-mode FCS files are supported');
    const ch = []; for (let p = 1; p <= P; p++) ch.push({ name: kw['$P' + p + 'N'] || 'P' + p, label: kw['$P' + p + 'S'] || '', bits: +kw['$P' + p + 'B'] || 32, range: +kw['$P' + p + 'R'] || 262144, e: (kw['$P' + p + 'E'] || '0,0').split(',').map(Number), gain: +kw['$P' + p + 'G'] || 1 });
    const dv = new DataView(buf, d0, d1 - d0 + 1), data = ch.map(() => new Float32Array(N));
    let off = 0;
    for (let e = 0; e < N; e++) for (let p = 0; p < P; p++) {
      let v;
      if (type === 'F') { v = dv.getFloat32(off, le); off += 4; }
      else if (type === 'D') { v = dv.getFloat64(off, le); off += 8; }
      else { const b = ch[p].bits; if (b === 16) { v = dv.getUint16(off, le); off += 2; } else if (b === 32) { v = dv.getUint32(off, le); off += 4; } else if (b === 8) { v = dv.getUint8(off); off += 1; } else throw new Error(`${b}-bit integer data is not supported`); const r = ch[p].range; if (r && (r & (r - 1)) === 0) v = v & (r - 1); const [f1, f2] = ch[p].e; if (f1 > 0) v = Math.pow(10, (f1 * v) / r) * (f2 || 1); }
      data[p][e] = v;
    }
    /* spillover keyword: n, names…, values row-major */
    let spill = null; const sk = kw.$SPILLOVER || kw.SPILL || kw.$SPILL || kw.SPILLOVER;
    if (sk) { const a = sk.split(',').map((s) => s.trim()), n = +a[0]; if (n > 0 && a.length >= 1 + n + n * n) spill = { names: a.slice(1, 1 + n), m: Array.from({ length: n }, (_, i) => a.slice(1 + n + i * n, 1 + n + (i + 1) * n).map(Number)) }; }
    return { name: name || kw.$FIL || 'sample', version: ver, kw, ch, data, n: N, spill };
  };
  /* write FCS 3.1, float32, little endian (used for exporting populations and for the demo) */
  FS.writeFcs = (s, rows) => {
    const P = s.ch.length, idx = rows || Array.from({ length: s.n }, (_, i) => i), N = idx.length;
    const kw = { $BEGINANALYSIS: '0', $ENDANALYSIS: '0', $BEGINSTEXT: '0', $ENDSTEXT: '0', $BYTEORD: '1,2,3,4', $DATATYPE: 'F', $MODE: 'L', $NEXTDATA: '0', $PAR: String(P), $TOT: String(N), $FIL: s.name };
    s.ch.forEach((c, i) => { kw['$P' + (i + 1) + 'N'] = c.name; if (c.label) kw['$P' + (i + 1) + 'S'] = c.label; kw['$P' + (i + 1) + 'B'] = '32'; kw['$P' + (i + 1) + 'E'] = '0,0'; kw['$P' + (i + 1) + 'R'] = String(c.range || 262144); });
    if (s.spill) kw.$SPILLOVER = [s.spill.names.length, ...s.spill.names, ...s.spill.m.flat()].join(',');
    const enc = (o) => '/' + Object.keys(o).map((k) => k + '/' + String(o[k]).replace(/\//g, '//')).join('/') + '/';
    let text = enc({ ...kw, $BEGINDATA: '0', $ENDDATA: '0' });
    const tStart = 58, dataLen = N * P * 4;
    let dStart = 0;
    for (let k = 0; k < 3; k++) { dStart = tStart + text.length + 1; text = enc({ ...kw, $BEGINDATA: String(dStart), $ENDDATA: String(dStart + dataLen - 1) }); }
    const tEnd = tStart + text.length - 1, pad8 = (v) => String(v).padStart(8, ' ');
    const hdr = 'FCS3.1    ' + pad8(tStart) + pad8(tEnd) + pad8(dStart <= 99999999 ? dStart : 0) + pad8(dStart + dataLen - 1 <= 99999999 ? dStart + dataLen - 1 : 0) + pad8(0) + pad8(0);
    const buf = new ArrayBuffer(dStart + dataLen), u8 = new Uint8Array(buf), dv = new DataView(buf);
    for (let i = 0; i < hdr.length; i++) u8[i] = hdr.charCodeAt(i);
    for (let i = 0; i < text.length; i++) u8[tStart + i] = text.charCodeAt(i) & 255;
    let off = dStart; idx.forEach((e) => { for (let p = 0; p < P; p++) { dv.setFloat32(off, s.data[p][e], true); off += 4; } });
    return buf;
  };
  /* compensation: observed = true · S  →  true = observed · S⁻¹ (rows of S = fluorochromes) */
  FS.compensate = (s) => {
    if (!s.spill) return false;
    const ix = s.spill.names.map((n) => s.ch.findIndex((c) => c.name === n)); if (ix.some((i) => i < 0)) return false;
    const inv = Kit.inv(s.spill.m); if (!inv) return false;
    const n = ix.length, row = new Float64Array(n);
    s.comp = ix.map(() => new Float32Array(s.n));
    for (let e = 0; e < s.n; e++) { for (let i = 0; i < n; i++) row[i] = s.data[ix[i]][e]; for (let j = 0; j < n; j++) { let v = 0; for (let i = 0; i < n; i++) v += row[i] * inv[i][j]; s.comp[j][e] = v; } }
    s.compIx = ix; return true;
  };
  FS.col = (s, p) => (s.useComp && s.comp && s.compIx.includes(p) ? s.comp[s.compIx.indexOf(p)] : s.data[p]);

  /* transforms map raw values to display units; inverse used for axis ticks */
  FS.TF = {
    lin: { name: 'Linear', f: (v) => v, inv: (v) => v },
    log: { name: 'Log', f: (v) => Math.log10(Math.max(v, 1)), inv: (v) => Math.pow(10, v) },
    asinh: { name: 'Arcsinh (biexponential)', f: (v, c) => Math.asinh(v / (c || 150)), inv: (v, c) => Math.sinh(v) * (c || 150) },
  };
  FS.guessTf = (c) => (/fsc|ssc|time/i.test(c.name) ? 'lin' : 'asinh');

  /* gates are stored in display (transformed) coordinates together with the axes they were drawn on */
  FS.inGate = (g, x, y) => {
    if (g.type === 'rect') return x >= g.x0 && x <= g.x1 && y >= g.y0 && y <= g.y1;
    if (g.type === 'range') return x >= g.x0 && x <= g.x1;
    if (g.type === 'poly') { let c = false; const P = g.pts; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; } return c; }
    if (g.type === 'quad') return (g.q === 0 ? x < g.x && y >= g.y : g.q === 1 ? x >= g.x && y >= g.y : g.q === 2 ? x < g.x && y < g.y : x >= g.x && y < g.y);
    return false;
  };
  /* event indices of a population (cached per sample) */
  FS.events = (s, pops, id) => {
    s.cache = s.cache || {}; if (s.cache[id]) return s.cache[id];
    const p = pops.find((q) => q.id === id);
    if (!p || !p.gate) { const all = new Uint32Array(s.n); for (let i = 0; i < s.n; i++) all[i] = i; return (s.cache[id] = all); }
    const par = FS.events(s, pops, p.parent), g = p.gate;
    const cx = s.ch.findIndex((c) => c.name === g.xc), cy = g.yc ? s.ch.findIndex((c) => c.name === g.yc) : -1;
    if (cx < 0 || (g.yc && cy < 0)) return (s.cache[id] = new Uint32Array(0));
    const X = FS.col(s, cx), Y = cy >= 0 ? FS.col(s, cy) : null, fx = FS.TF[g.xt], fy = g.yt ? FS.TF[g.yt] : null;
    const out = [];
    for (let k = 0; k < par.length; k++) { const e = par[k], x = fx.f(X[e], g.xcf), y = Y ? fy.f(Y[e], g.ycf) : 0; if (FS.inGate(g, x, y) !== !!g.not) out.push(e); }
    return (s.cache[id] = Uint32Array.from(out));
  };
  FS.stats = (s, ev, p) => { const X = FS.col(s, p), a = new Float64Array(ev.length); for (let i = 0; i < ev.length; i++) a[i] = X[ev[i]]; a.sort(); let m = 0; for (const v of a) m += v; return { median: a.length ? Kit.quantile(a, 0.5) : NaN, mean: a.length ? m / a.length : NaN, cv: a.length > 1 ? (100 * Kit.sd(Array.from(a))) / (m / a.length) : NaN }; };

  /* ---------- demo: a synthetic 8-channel immunophenotyping tube with spillover, written as FCS and read back ---------- */
  FS.demo = (seed, shift) => {
    const r = Kit.rng(seed || 21), G = () => Kit.gauss(r), N = 30000;
    const names = ['FSC-A', 'FSC-H', 'SSC-A', 'FITC-A', 'PE-A', 'PerCP-A', 'APC-A', 'Time'];
    const labels = ['', '', '', 'CD3', 'CD4', 'CD8', 'CD19', ''];
    const data = names.map(() => new Float32Array(N));
    const pos = (m) => Math.exp(Math.log(m) + 0.35 * G()), neg = () => 40 * G() + 20;
    for (let e = 0; e < N; e++) {
      const u = r(); let fsc, ssc, cd3 = neg(), cd4 = neg(), cd8 = neg(), cd19 = neg();
      if (u < 0.12) { fsc = 25000 + 9000 * Math.abs(G()); ssc = 8000 + 6000 * Math.abs(G()); } /* debris */
      else if (u < 0.2) { fsc = 115000 + 12000 * G(); ssc = 60000 + 12000 * G(); cd4 = pos(1800); } /* monocytes (CD4 dim) */
      else if (u < 0.3) { fsc = 125000 + 12000 * G(); ssc = 150000 + 25000 * G(); } /* granulocytes */
      else { fsc = 80000 + 7000 * G(); ssc = 22000 + 5000 * G(); const v = r();
        if (v < 0.72) { cd3 = pos(9000); const w = r(); if (w < (shift ? 0.45 : 0.63)) cd4 = pos(12000); else if (w < 0.95) cd8 = pos(15000); }
        else if (v < 0.86) cd19 = pos(7000); }
      const dbl = r() < 0.04; /* doublets: FSC-H lower than FSC-A */
      data[0][e] = fsc * (dbl ? 1.8 : 1); data[1][e] = fsc * (0.82 + 0.02 * G()); data[2][e] = ssc;
      /* spillover: FITC→PE 12 %, PE→PerCP 18 %, PE→FITC 2 %, PerCP→APC 4 % */
      data[3][e] = cd3 + 0.02 * cd4 + 15 * G(); data[4][e] = cd4 + 0.12 * cd3 + 15 * G(); data[5][e] = cd8 + 0.18 * cd4 + 15 * G(); data[6][e] = cd19 + 0.04 * cd8 + 15 * G();
      data[7][e] = (e / N) * 600;
    }
    const spill = { names: ['FITC-A', 'PE-A', 'PerCP-A', 'APC-A'], m: [[1, 0.12, 0, 0], [0.02, 1, 0.18, 0], [0, 0, 1, 0.04], [0, 0, 0, 1]] };
    const s = { name: shift ? 'Patient_B.fcs' : 'Donor_A.fcs', ch: names.map((n, i) => ({ name: n, label: labels[i], range: 262144 })), data, n: N, spill };
    return FS.readFcs(FS.writeFcs(s), s.name);
  };
})();
