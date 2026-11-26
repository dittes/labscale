/* SpectraScale engine: JCAMP-DX (AFFN, PAC, SQZ, DIF, DUP) and delimited-text readers, processing (units, smoothing,
   derivatives, ALS / polynomial baseline, normalisation), peak picking, integration and demo spectra. */
(function () {
  'use strict';
  const SP = (globalThis.SP = {});

  /* ---------- JCAMP-DX ---------- */
  const SQZ = { '@': 0, A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, I: 9, a: -1, b: -2, c: -3, d: -4, e: -5, f: -6, g: -7, h: -8, i: -9 };
  const DIF = { '%': 0, J: 1, K: 2, L: 3, M: 4, N: 5, O: 6, P: 7, Q: 8, R: 9, j: -1, k: -2, l: -3, m: -4, n: -5, o: -6, p: -7, q: -8, r: -9 };
  const DUP = { S: 1, T: 2, U: 3, V: 4, W: 5, X: 6, Y: 7, Z: 8, s: 9 };
  /* decode one data line → {x, ys, endsDif} */
  SP.decodeLine = (line) => {
    const tok = []; let i = 0; const n = line.length;
    const digits = () => { let s = ''; while (i < n && /[0-9.]/.test(line[i])) s += line[i++]; if (i < n && /[eE]/.test(line[i]) && /[+-]?\d/.test(line.slice(i + 1, i + 3))) { s += line[i++]; if (/[+-]/.test(line[i])) s += line[i++]; while (i < n && /\d/.test(line[i])) s += line[i++]; } return s; };
    while (i < n) {
      const c = line[i];
      if (c === ' ' || c === ',' || c === '\t' || c === ';') { i++; continue; }
      if (c in SQZ) { i++; const d = digits(); const s = SQZ[c]; tok.push({ t: 'a', v: Math.sign(s || 1) * parseFloat(Math.abs(s) + d) }); continue; }
      if (c in DIF) { i++; const d = digits(); const s = DIF[c]; tok.push({ t: 'd', v: Math.sign(s || 1) * parseFloat(Math.abs(s) + d) }); continue; }
      if (c in DUP) { i++; const d = digits(); tok.push({ t: 'u', v: parseInt(DUP[c] + d, 10) }); continue; }
      if (c === '+' || c === '-' || /[0-9.]/.test(c)) { i++; const d = digits(); tok.push({ t: 'a', v: parseFloat((c === '+' ? '' : c) + d) }); continue; }
      if (c === '?') { i++; tok.push({ t: 'a', v: NaN }); continue; }
      if (c === '$' && line[i + 1] === '$') break; /* comment */
      i++;
    }
    if (!tok.length) return null;
    const x = tok[0].v, ys = []; let last = null, lastDif = false;
    for (let k = 1; k < tok.length; k++) {
      const t = tok[k];
      if (t.t === 'a') { ys.push(t.v); last = t.v; lastDif = false; }
      else if (t.t === 'd') { const v = (ys.length ? ys[ys.length - 1] : 0) + t.v; ys.push(v); last = t.v; lastDif = true; }
      else if (t.t === 'u') for (let r = 1; r < t.v; r++) ys.push(lastDif ? ys[ys.length - 1] + last : ys[ys.length - 1]);
    }
    return { x, ys, endsDif: lastDif };
  };
  SP.parseJcamp = (txt, fname) => {
    const blocks = txt.split(/(?=##TITLE=)/i).filter((b) => /##(XYDATA|XYPOINTS|PEAK TABLE|DATA TABLE)=/i.test(b));
    if (!blocks.length) throw new Error('No ##XYDATA or ##XYPOINTS block found');
    return blocks.map((b) => {
      const lab = {}, lines = b.split(/\r?\n/); let dataStart = -1, dataKind = '';
      lines.forEach((l, i) => { const m = /^##\s*([^=]+)=\s*(.*)$/.exec(l); if (m) { const k = m[1].trim().toUpperCase().replace(/[\s_-]/g, ''); lab[k] = m[2].trim(); if (/^(XYDATA|XYPOINTS|PEAKTABLE|DATATABLE)$/.test(k) && dataStart < 0) { dataStart = i + 1; dataKind = m[2]; } } });
      const num = (k, d) => (lab[k] != null && lab[k] !== '' ? parseFloat(lab[k]) : d);
      const xf = num('XFACTOR', 1), yf = num('YFACTOR', 1);
      const data = []; for (let i = dataStart; i < lines.length && !/^##/.test(lines[i]); i++) data.push(lines[i]);
      let x = [], y = [];
      if (/\(X\+\+\(Y\.\.Y\)\)/i.test(dataKind) || /\(X\+\+\(R\.\.R\)\)/i.test(dataKind)) {
        let prevDif = false;
        data.forEach((l) => { const d = SP.decodeLine(l); if (!d) return; let ys = d.ys; if (prevDif && y.length && ys.length) ys = ys.slice(1); y.push(...ys); prevDif = d.endsDif; });
        y = y.map((v) => v * yf);
        const N = num('NPOINTS', y.length), fx = num('FIRSTX', 0), lx = num('LASTX', y.length - 1);
        y = y.slice(0, N); x = y.map((_, i) => fx + ((lx - fx) * i) / Math.max(1, N - 1));
      } else {
        const v = data.join(' ').split(/[\s,;]+/).map(parseFloat).filter(Number.isFinite);
        for (let i = 0; i + 1 < v.length; i += 2) { x.push(v[i] * xf); y.push(v[i + 1] * yf); }
      }
      let xu = (lab.XUNITS || '').toUpperCase(), yu = (lab.YUNITS || '').toUpperCase();
      const sf = num('.OBSERVEFREQUENCY', NaN);
      if (/HZ/.test(xu) && sf > 0) { x = x.map((v) => v / sf); xu = 'PPM'; if (lab.SHIFTREFERENCE) { /* (INTERNAL, TMS, 1, 0.0) style; offset handled by user referencing */ } }
      const s = { name: lab.TITLE || fname || 'Spectrum', x, y, xunit: unitName(xu), yunit: unitName(yu), type: guessType(lab['DATATYPE'] || '', xu), meta: lab, peaksOnly: /PEAK/i.test(dataKind) };
      return order(s);
    });
  };
  const unitName = (u) => (/1\/CM|CM-1|WAVENUMBER/.test(u) ? 'cm⁻¹' : /NANOMETER|^NM/.test(u) ? 'nm' : /PPM/.test(u) ? 'ppm' : /M\/Z/.test(u) ? 'm/z' : /TRANSMITTANCE/.test(u) ? 'transmittance' : /ABSORBANCE/.test(u) ? 'absorbance' : u ? u.toLowerCase() : '');
  const guessType = (dt, xu) => (/NMR/i.test(dt) || /PPM/.test(xu) ? 'nmr' : /INFRARED|IR/i.test(dt) || /1\/CM/.test(xu) ? 'ir' : /RAMAN/i.test(dt) ? 'raman' : /MASS/i.test(dt) ? 'ms' : /UV|VIS/i.test(dt) || /NANOMETER/.test(xu) ? 'uvvis' : 'other');
  function order(s) { if (s.x.length > 1 && s.x[0] > s.x[s.x.length - 1]) { s.x = s.x.slice().reverse(); s.y = s.y.slice().reverse(); } return s; }

  /* delimited text: first numeric column = x, every other numeric column = a spectrum */
  SP.parseText = (txt, fname) => {
    const rows = Kit.parseTable(txt); let h = null;
    const numRow = (r) => r.length >= 2 && Number.isFinite(Kit.num(r[0])) && Number.isFinite(Kit.num(r[1]));
    const first = rows.findIndex(numRow); if (first < 0) throw new Error('No numeric columns found');
    if (first > 0) h = rows[first - 1];
    const data = rows.slice(first).filter(numRow).map((r) => r.map(Kit.num));
    const nc = Math.max(...data.map((r) => r.length));
    const xu = h ? (/(nm|wavelength)/i.test(h[0]) ? 'nm' : /(cm|wavenumber)/i.test(h[0]) ? 'cm⁻¹' : /ppm/i.test(h[0]) ? 'ppm' : /m\/z/i.test(h[0]) ? 'm/z' : '') : '';
    const out = [];
    for (let c = 1; c < nc; c++) {
      const s = { name: h && h[c] ? h[c] : fname + (nc > 2 ? ' ' + c : ''), x: data.map((r) => r[0]), y: data.map((r) => r[c]), xunit: xu, yunit: h && /(%t|transm)/i.test(h[c] || '') ? 'transmittance' : h && /abs/i.test(h[c] || '') ? 'absorbance' : '', meta: {} };
      const ok = s.x.map((v, i) => Number.isFinite(v) && Number.isFinite(s.y[i])); s.x = s.x.filter((_, i) => ok[i]); s.y = s.y.filter((_, i) => ok[i]);
      s.type = xu === 'nm' ? 'uvvis' : xu === 'cm⁻¹' ? 'ir' : xu === 'ppm' ? 'nmr' : xu === 'm/z' ? 'ms' : 'other';
      out.push(order(s));
    }
    return out;
  };
  SP.toJcamp = (s) => {
    const n = s.x.length, lines = [`##TITLE=${s.name}`, '##JCAMP-DX=4.24', '##DATA TYPE=' + ({ ir: 'INFRARED SPECTRUM', uvvis: 'UV/VIS SPECTRUM', nmr: 'NMR SPECTRUM', raman: 'RAMAN SPECTRUM', ms: 'MASS SPECTRUM' }[s.type] || 'SPECTRUM'), '##ORIGIN=SpectraScale', '##OWNER=', `##XUNITS=${{ 'cm⁻¹': '1/CM', nm: 'NANOMETERS', ppm: 'PPM', 'm/z': 'M/Z' }[s.xunit] || s.xunit}`, `##YUNITS=${(s.yunit || 'ARBITRARY UNITS').toUpperCase()}`, '##XFACTOR=1', '##YFACTOR=1', `##FIRSTX=${s.x[0]}`, `##LASTX=${s.x[n - 1]}`, `##NPOINTS=${n}`, '##XYPOINTS=(XY..XY)'];
    for (let i = 0; i < n; i++) lines.push(`${+s.x[i].toPrecision(10)}, ${+s.y[i].toPrecision(8)}`);
    lines.push('##END='); return lines.join('\n') + '\n';
  };

  /* ---------- processing ---------- */
  SP.sgCoeffs = (m, k, deriv) => { /* Savitzky–Golay, window 2m+1, polynomial order k */
    const A = []; for (let i = -m; i <= m; i++) A.push(Array.from({ length: k + 1 }, (_, j) => Math.pow(i, j)));
    const AtA = Array.from({ length: k + 1 }, (_, r) => Array.from({ length: k + 1 }, (_, c) => A.reduce((s, row) => s + row[r] * row[c], 0)));
    const inv = Kit.inv(AtA); const fact = [1, 1, 2, 6][deriv] || 1;
    return A.map((row) => fact * row.reduce((s, v, j) => s + inv[deriv][j] * v, 0));
  };
  SP.sg = (x, y, win, order, deriv) => {
    const m = Math.max(1, Math.floor(win / 2)), k = Math.min(order, 2 * m), c = SP.sgCoeffs(m, k, deriv || 0), n = y.length, out = new Array(n);
    const h = (x[n - 1] - x[0]) / Math.max(1, n - 1);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = -m; j <= m; j++) s += c[j + m] * y[Kit.clamp(i + j, 0, n - 1)]; out[i] = s / Math.pow(h, deriv || 0); }
    return out;
  };
  /* asymmetric least squares baseline (Eilers & Boelens): (W + λ DᵀD) z = W y, pentadiagonal system */
  SP.als = (y, lam, p, iter) => {
    const n = y.length; if (n < 5) return y.slice();
    let w = new Float64Array(n).fill(1), z = new Float64Array(n);
    for (let it = 0; it < (iter || 10); it++) {
      /* build bands of W + λ DᵀD (D = second difference) */
      const d0 = new Float64Array(n), d1 = new Float64Array(n), d2 = new Float64Array(n);
      for (let i = 0; i < n; i++) { const dd = i === 0 || i === n - 1 ? 1 : i === 1 || i === n - 2 ? 5 : 6; d0[i] = w[i] + lam * dd; }
      for (let i = 0; i < n - 1; i++) d1[i] = lam * (i === 0 || i === n - 2 ? -2 : -4);
      for (let i = 0; i < n - 2; i++) d2[i] = lam;
      z = pentaSolve(d0, d1, d2, Float64Array.from(y, (v, i) => v * w[i]));
      for (let i = 0; i < n; i++) w[i] = y[i] > z[i] ? p : 1 - p;
    }
    return Array.from(z);
  };
  function pentaSolve(a, b, c, r) { /* symmetric pentadiagonal (main a, first off b, second off c) via LDLᵀ */
    const n = a.length, d = new Float64Array(n), l1 = new Float64Array(n), l2 = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      d[i] = a[i] - (i >= 1 ? l1[i - 1] * l1[i - 1] * d[i - 1] : 0) - (i >= 2 ? l2[i - 2] * l2[i - 2] * d[i - 2] : 0);
      if (i < n - 1) l1[i] = (b[i] - (i >= 1 ? l1[i - 1] * l2[i - 1] * d[i - 1] : 0)) / d[i];
      if (i < n - 2) l2[i] = c[i] / d[i];
    }
    const z = new Float64Array(n);
    for (let i = 0; i < n; i++) z[i] = r[i] - (i >= 1 ? l1[i - 1] * z[i - 1] : 0) - (i >= 2 ? l2[i - 2] * z[i - 2] : 0);
    for (let i = 0; i < n; i++) z[i] /= d[i];
    for (let i = n - 1; i >= 0; i--) z[i] -= (i < n - 1 ? l1[i] * z[i + 1] : 0) + (i < n - 2 ? l2[i] * z[i + 2] : 0);
    return z;
  }
  /* iterative polynomial baseline (points above the fit are clipped each round) */
  SP.polyBase = (x, y, deg) => {
    const n = x.length, xm = (x[0] + x[n - 1]) / 2, xs = (x[n - 1] - x[0]) / 2 || 1, t = x.map((v) => (v - xm) / xs);
    let yy = y.slice(), fit = y.slice();
    for (let it = 0; it < 40; it++) {
      const A = Array.from({ length: deg + 1 }, () => new Array(deg + 1).fill(0)), b = new Array(deg + 1).fill(0);
      for (let i = 0; i < n; i++) for (let r = 0; r <= deg; r++) { b[r] += yy[i] * t[i] ** r; for (let c = 0; c <= deg; c++) A[r][c] += t[i] ** (r + c); }
      const c = Kit.solve(A, b); if (!c) break;
      fit = t.map((v) => c.reduce((s, k, j) => s + k * v ** j, 0));
      let ch = 0; for (let i = 0; i < n; i++) if (yy[i] > fit[i]) { yy[i] = fit[i]; ch++; }
      if (!ch) break;
    }
    return fit;
  };
  /* full pipeline. o: {ymode, xconv, smooth, sgOrder, deriv, base, lam, p, deg, norm, normX, crop:[a,b], shift} */
  SP.process = (s, o) => {
    let x = s.x.slice(), y = s.y.slice(), xu = s.xunit, yu = s.yunit;
    if (o.shift) x = x.map((v) => v + o.shift);
    if (o.ymode === 'abs' && yu === 'transmittance') { const pct = Math.max(...y) > 1.5; y = y.map((v) => -Math.log10(Math.max(pct ? v / 100 : v, 1e-6))); yu = 'absorbance'; }
    else if (o.ymode === 'trans' && yu === 'absorbance') { y = y.map((v) => 100 * Math.pow(10, -v)); yu = 'transmittance'; }
    if (o.xconv && (xu === 'nm' || xu === 'cm⁻¹')) { x = x.map((v) => 1e7 / v); xu = xu === 'nm' ? 'cm⁻¹' : 'nm'; x.reverse(); y.reverse(); }
    if (o.crop && Number.isFinite(o.crop[0])) { const k = x.map((v) => v >= o.crop[0] && v <= o.crop[1]); x = x.filter((_, i) => k[i]); y = y.filter((_, i) => k[i]); }
    if (x.length < 5) return { x, y, xunit: xu, yunit: yu, base: null };
    let base = null;
    const inv = yu === 'transmittance'; /* transmittance peaks point down: correct on the flipped signal */
    if (o.base === 'als') { const yy = inv ? y.map((v) => -v) : y; base = SP.als(yy, Math.pow(10, o.lam), o.p, 10); if (inv) base = base.map((v) => -v); }
    else if (o.base === 'poly') { const yy = inv ? y.map((v) => -v) : y; base = SP.polyBase(x, yy, o.deg); if (inv) base = base.map((v) => -v); }
    else if (o.base === 'min') { const m = Math.min(...y); base = y.map(() => m); }
    const pre = base ? y.slice() : null, px = x;
    if (base) y = y.map((v, i) => v - base[i]);
    if (o.smooth > 2) y = SP.sg(x, y, o.smooth, o.sgOrder || 2, 0);
    if (o.deriv) y = SP.sg(x, y, Math.max(o.smooth || 0, 7), Math.max(o.sgOrder || 2, o.deriv + 1), o.deriv);
    if (o.norm === 'max') { const m = Math.max(...y.map(Math.abs)) || 1; y = y.map((v) => v / m); }
    else if (o.norm === 'area') { const a = Math.abs(SP.area(x, y, x[0], x[x.length - 1])) || 1; y = y.map((v) => v / a); }
    else if (o.norm === 'at' && Number.isFinite(o.normX)) { const i = nearest(x, o.normX), v = y[i] || 1; y = y.map((q) => q / v); }
    return { x, y, xunit: xu, yunit: o.norm && o.norm !== 'none' ? 'normalised' : yu, base, pre, px };
  };
  const nearest = (x, v) => { let b = 0; for (let i = 1; i < x.length; i++) if (Math.abs(x[i] - v) < Math.abs(x[b] - v)) b = i; return b; };
  SP.nearest = nearest;
  SP.area = (x, y, a, b) => { let s = 0; for (let i = 1; i < x.length; i++) { const x0 = x[i - 1], x1 = x[i]; if (x1 < a || x0 > b) continue; s += ((y[i] + y[i - 1]) / 2) * (x1 - x0); } return s; };
  /* peaks: local extrema with prominence ≥ frac × range; down = minima (transmittance) */
  SP.peaks = (x, y, frac, down) => {
    const v = down ? y.map((q) => -q) : y, n = v.length, rng = Math.max(...v) - Math.min(...v), out = [];
    for (let i = 1; i < n - 1; i++) {
      if (!(v[i] > v[i - 1] && v[i] >= v[i + 1])) continue;
      let l = i, lm = v[i]; while (l > 0 && v[l - 1] <= v[i]) { l--; if (v[l] < lm) lm = v[l]; }
      let r = i, rm = v[i]; while (r < n - 1 && v[r + 1] <= v[i]) { r++; if (v[r] < rm) rm = v[r]; }
      const prom = v[i] - Math.max(lm, rm); if (prom < frac * rng) continue;
      /* width at half prominence */
      const half = v[i] - prom / 2; let a = i, b = i; while (a > 0 && v[a] > half) a--; while (b < n - 1 && v[b] > half) b++;
      const y0 = v[i - 1], y1 = v[i], y2 = v[i + 1], den = y0 - 2 * y1 + y2, off = den ? (0.5 * (y0 - y2)) / den : 0;
      out.push({ i, x: x[i] + off * (x[i + 1] - x[i - 1]) / 2, y: y[i], prom, fwhm: Math.abs(x[b] - x[a]) });
    }
    return out;
  };

  /* ---------- demo spectra ---------- */
  SP.demo = () => {
    const r = Kit.rng(17), G = () => Kit.gauss(r), out = [];
    const lor = (x, c, w) => 1 / (1 + ((x - c) / (w / 2)) ** 2), gau = (x, c, w) => Math.exp(-(((x - c) / w) ** 2) * 2.772588722239781);
    /* UV-Vis dilution series of a dye (λmax 510 nm, ε = 41 000 L mol⁻¹ cm⁻¹) */
    const nm = []; for (let v = 350; v <= 750; v += 1) nm.push(v);
    [5, 10, 15, 20, 25].forEach((uM) => out.push({ name: `Dye ${uM} µM`, x: nm, y: nm.map((v) => 0.041 * uM * (gau(v, 510, 70) + 0.35 * gau(v, 475, 40)) + 0.004 + 0.0015 * G()), xunit: 'nm', yunit: 'absorbance', type: 'uvvis', meta: { CONC: uM + ' µM' } }));
    /* IR (transmittance) of an ester-like compound with a sloping baseline */
    const wn = []; for (let v = 4000; v >= 600; v -= 2) wn.push(v);
    const irb = [[2980, 40, 0.45], [2935, 30, 0.3], [1740, 22, 0.9], [1450, 25, 0.35], [1375, 18, 0.3], [1240, 40, 0.8], [1050, 35, 0.6], [720, 20, 0.15]];
    out.push(order({ name: 'Ethyl ester (IR)', x: wn, y: wn.map((v) => { let a = 0; irb.forEach(([c, w, h]) => (a += h * lor(v, c, w))); return Math.max(1, 100 * Math.pow(10, -a) * (0.92 + 0.00002 * (v - 600)) + 0.3 * G()); }), xunit: 'cm⁻¹', yunit: 'transmittance', type: 'ir', meta: {} }));
    /* ¹H NMR (400 MHz) of ethyl acetate: quartet 4.12, singlet 2.05, triplet 1.26 */
    const ppm = []; for (let v = -0.5; v <= 10; v += 0.001) ppm.push(+v.toFixed(3));
    const J = 7.1 / 400, nmr = [];
    [[-1.5, 1], [-0.5, 3], [0.5, 3], [1.5, 1]].forEach(([k, h]) => nmr.push([4.12 + k * J, h * 0.5, 0.0025]));
    nmr.push([2.05, 3 * 1.0, 0.0025]);
    [[-1, 1], [0, 2], [1, 1]].forEach(([k, h]) => nmr.push([1.26 + k * J, h * 0.75, 0.0025]));
    nmr.push([7.26, 0.15, 0.002], [0, 0.4, 0.002]);
    out.push({ name: 'Ethyl acetate ¹H (400 MHz)', x: ppm, y: ppm.map((v) => { let a = 0; nmr.forEach(([c, h, w]) => (a += h * lor(v, c, w))); return a + 0.004 * G(); }), xunit: 'ppm', yunit: 'intensity', type: 'nmr', meta: {} });
    return out;
  };
})();
