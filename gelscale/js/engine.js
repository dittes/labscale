/* GelScale engine: image → grey matrix, lane detection, lane profiles, background, band finding, ladder calibration, densitometry. */
(function () {
  'use strict';
  const GS = (globalThis.GS = {});

  /* ImageData → Float32Array of intensities 0..1 (luminance). invert: dark bands on light background become bright. */
  GS.toGrey = (img, invert) => {
    const { width: w, height: h, data } = img, g = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) { const v = (0.2126 * data[4 * i] + 0.7152 * data[4 * i + 1] + 0.0722 * data[4 * i + 2]) / 255; g[i] = invert ? 1 - v : v; }
    return { w, h, g };
  };
  /* guess whether bands are dark on light (typical blots, Coomassie) */
  GS.guessInvert = (img) => { let s = 0; const d = img.data; for (let i = 0; i < d.length; i += 4 * 7) s += d[i + 1]; return s / (d.length / 28) > 128; };

  const smooth = (a, r) => { const o = new Float64Array(a.length); for (let i = 0; i < a.length; i++) { let s = 0, n = 0; for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) { s += a[j]; n++; } o[i] = s / n; } return o; };
  GS.smooth = smooth;

  /* lanes: column projection, peaks of the smoothed profile. Returns [{x0,x1}] */
  GS.detectLanes = (G, n) => {
    const { w, h, g } = G, col = new Float64Array(w);
    for (let x = 0; x < w; x++) { let s = 0; for (let y = 0; y < h; y++) s += g[y * w + x]; col[x] = s / h; }
    const sm = smooth(col, Math.max(2, Math.round(w / 120)));
    const lo = Math.min(...sm), hi = Math.max(...sm), thr = lo + (hi - lo) * 0.25;
    /* contiguous runs above threshold = lanes */
    let runs = []; let s0 = -1;
    for (let x = 0; x <= w; x++) { const on = x < w && sm[x] > thr; if (on && s0 < 0) s0 = x; if (!on && s0 >= 0) { if (x - s0 > w / 200) runs.push({ x0: s0, x1: x - 1 }); s0 = -1; } }
    if (n && runs.length !== n) { /* fall back to equal spacing across the occupied width */
      const a = runs.length ? runs[0].x0 : 0, b = runs.length ? runs[runs.length - 1].x1 : w - 1, lw = (b - a + 1) / n;
      runs = Array.from({ length: n }, (_, i) => ({ x0: Math.round(a + i * lw + lw * 0.1), x1: Math.round(a + (i + 1) * lw - lw * 0.1) }));
    }
    return { lanes: runs, profile: Array.from(sm) };
  };

  /* vertical intensity profile for a lane (mean over the central 70 % of its width) */
  GS.laneProfile = (G, lane, y0, y1) => {
    const { w, g } = G, m = Math.round((lane.x1 - lane.x0) * 0.15), a = lane.x0 + m, b = Math.max(a, lane.x1 - m), out = [];
    for (let y = y0; y <= y1; y++) { let s = 0; for (let x = a; x <= b; x++) s += g[y * w + x]; out.push(s / (b - a + 1)); }
    return out;
  };
  /* rolling-ball-like background: rolling minimum then rolling mean (radius r, in pixels) */
  GS.background = (p, r) => {
    const n = p.length, mn = new Float64Array(n);
    for (let i = 0; i < n; i++) { let m = Infinity; for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) if (p[j] < m) m = p[j]; mn[i] = m; }
    const mx = new Float64Array(n); for (let i = 0; i < n; i++) { let m = -Infinity; for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) if (mn[j] > m) m = mn[j]; mx[i] = m; }
    return Array.from(smooth(mx, Math.round(r / 2)));
  };
  /* bands: local maxima of the background-subtracted profile with prominence ≥ minProm (fraction of lane max). Integration bounds go out to the half-way valley. */
  GS.findBands = (p, bg, minProm) => {
    const s = smooth(p.map((v, i) => v - bg[i]), 1), n = s.length, mx = Math.max(...s, 1e-9), out = [];
    for (let i = 1; i < n - 1; i++) {
      if (!(s[i] >= s[i - 1] && s[i] > s[i + 1])) continue;
      let l = i; while (l > 0 && s[l - 1] <= s[l] && s[l - 1] > 0.05 * s[i]) l--;
      let r = i; while (r < n - 1 && s[r + 1] <= s[r] && s[r + 1] > 0.05 * s[i]) r++;
      const prom = s[i] - Math.max(s[l], s[r]);
      if (prom < minProm * mx) continue;
      out.push({ y: i, a: l, b: r, h: s[i] });
    }
    return out;
  };
  GS.integrate = (p, bg, a, b) => { let s = 0; for (let i = a; i <= b; i++) s += Math.max(0, p[i] - bg[i]); return s; };

  /* ladder calibration: log10(size) vs migration distance; cubic when ≥ 5 points, else linear */
  GS.LADDERS = {
    '1 kb DNA ladder': [10000, 8000, 6000, 5000, 4000, 3000, 2000, 1500, 1000, 500],
    '100 bp DNA ladder': [1500, 1000, 900, 800, 700, 600, 500, 400, 300, 200, 100],
    'Protein ladder (10–250 kDa)': [250, 150, 100, 75, 50, 37, 25, 20, 15, 10],
  };
  GS.calibrate = (pts) => { /* pts [{y, size}] */
    const X = pts.map((p) => p.y), Y = pts.map((p) => Math.log10(p.size)), deg = pts.length >= 5 ? 3 : 1;
    const A = Array.from({ length: deg + 1 }, () => new Array(deg + 1).fill(0)), b = new Array(deg + 1).fill(0);
    const xm = Kit.mean(X), xs = Kit.sd(X) || 1, xn = X.map((x) => (x - xm) / xs);
    xn.forEach((x, i) => { for (let r = 0; r <= deg; r++) { b[r] += Y[i] * x ** r; for (let c = 0; c <= deg; c++) A[r][c] += x ** (r + c); } });
    const c = Kit.solve(A, b) || [Kit.mean(Y), 0, 0, 0];
    const f = (y) => { const x = (y - xm) / xs; let v = 0; c.forEach((k, i) => (v += k * x ** i)); return Math.pow(10, v); };
    let ss = 0, st = 0; const ym = Kit.mean(Y); Y.forEach((y, i) => { ss += (y - Math.log10(f(X[i]))) ** 2; st += (y - ym) ** 2; });
    return { f, deg, r2: 1 - ss / st, ymin: Math.min(...X), ymax: Math.max(...X) };
  };

  /* demo: synthetic western blot (dark bands on light membrane), 8 lanes: ladder + 6 samples + 1 empty-ish; second strip = loading control */
  GS.demo = () => {
    const W = 720, H = 460, c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data, r = Kit.rng(3);
    const val = new Float32Array(W * H).fill(0);
    const lanes = 8, lw = 64, gap = 22, x0 = 40;
    const band = (lane, y, amp, th) => { const cx = x0 + lane * (lw + gap) + lw / 2; for (let yy = Math.max(0, y - 30); yy < Math.min(H, y + 30); yy++) for (let x = cx - lw / 2; x < cx + lw / 2; x++) { const ex = Math.abs(x - cx) / (lw / 2); const edge = ex > 0.85 ? Math.max(0, 1 - (ex - 0.85) / 0.15) : 1; val[yy * W + Math.round(x)] += amp * edge * Math.exp(-((yy - y) ** 2) / (2 * th * th)); } };
    /* ladder lane 0: protein ladder at fixed positions */
    const ladY = [40, 70, 102, 128, 170, 205, 248, 272, 300, 330]; ladY.forEach((y) => band(0, y, 0.5, 3));
    /* target band ~50 kDa (y≈170) with dose-dependent intensity; loading control ~37 kDa strip at y≈ 395 */
    const amp = [0.25, 0.42, 0.6, 0.78, 0.92, 0.55, 0.05];
    for (let L = 1; L < lanes; L++) { band(L, 168 + Math.round(r() * 3), amp[L - 1], 5); band(L, 252, 0.12, 3.5); band(L, 398, 0.62 + 0.1 * (r() - 0.5), 6); }
    band(0, 398, 0, 1);
    for (let i = 0; i < W * H; i++) { const y = Math.floor(i / W), bgv = 0.06 + 0.05 * (y / H) + 0.015 * Kit.gauss(r); const v = Math.min(1, val[i] + bgv); const g = Math.round(255 * (1 - v)); d[4 * i] = g; d[4 * i + 1] = g; d[4 * i + 2] = g; d[4 * i + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 352, W, 12);
    return { canvas: c, ladderY: ladY, ladder: 'Protein ladder (10–250 kDa)', names: ['Ladder', '0 h', '1 h', '2 h', '4 h', '8 h', '+ inhibitor', 'Mock'] };
  };
})();
