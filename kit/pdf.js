/* LabScale kit: vector PDF. A canvas-2D-compatible recording context (ported from the LabScale/DNAScale writer),
   JPEG image embedding, an SVG → drawing-context bridge for Kit.plot / Kit.bars figures, single-figure PDFs and a
   paginated A4 report builder (headings, paragraphs, key–value lists, tables, figures, flags). Adds Kit.PDF. */
(function () {
  'use strict';
  const Kit = globalThis.Kit;
  const SYM = { 'α': 'a', 'β': 'b', 'γ': 'g', 'δ': 'd', 'ε': 'e', 'ζ': 'z', 'η': 'h', 'θ': 'q', 'ι': 'i', 'κ': 'k', 'λ': 'l', 'μ': 'm', 'ν': 'n', 'ξ': 'x', 'π': 'p', 'ρ': 'r', 'σ': 's', 'τ': 't', 'φ': 'f', 'χ': 'c', 'ψ': 'y', 'ω': 'w', 'Γ': 'G', 'Δ': 'D', 'Θ': 'Q', 'Λ': 'L', 'Π': 'P', 'Σ': 'S', 'Φ': 'F', 'Ψ': 'Y', 'Ω': 'W', '∞': '\xA5', '≤': '\xA3', '≥': '\xB3', '≠': '\xB9', '≈': '\xBB', '→': '\xAE', '⇄': '\xAB' };
  const SYM_RE = new RegExp('[' + Object.keys(SYM).join('') + ']+|[^' + Object.keys(SYM).join('') + ']+', 'g');
  const CHARMAP = { '−': '-', '–': '–', '—': '—', '⁻': '-', '⁰': '0', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '₀': '0', '₁': '1', '₂': '2', '₃': '3', 'μ': 'µ', '…': '...', '✕': 'x', '▲': '^', '✓': 'ok', '✚': '+', '▭': '', '⬠': '', '↔': '<->', '›': '>', '‹': '<', '\u0001': ' ', '★': '*', '⚠': '!', '¹': '¹', '²': '²', '³': '³' };
  const symChar = (ch) => { const c = ch.charCodeAt(0); return ch === '\\' || ch === '(' || ch === ')' ? '\\' + ch : c > 126 ? '\\' + c.toString(8).padStart(3, '0') : ch; };
  /* WinAnsi: Unicode code points that are not at their Latin-1 position */
  const WIN = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 };
  const txt = (str) => { let o = ''; for (const ch of String(str)) { const m = CHARMAP[ch] !== undefined ? CHARMAP[ch] : ch; for (const c of m) { let code = WIN[c] || c.charCodeAt(0); if (c === '\\' || c === '(' || c === ')') o += '\\' + c; else if (code < 32) o += ' '; else if (code > 255) o += '?'; else if (code > 126) o += '\\' + code.toString(8).padStart(3, '0'); else o += c; } } return o; };
  const plain = (t) => String(t).replace(/./gu, (ch) => (SYM[ch] !== undefined ? ch : CHARMAP[ch] !== undefined ? CHARMAP[ch] : ch));
  const n = (v) => (Number.isFinite(v) ? (Math.round(v * 1000) / 1000).toString() : '0');
  function color(s) {
    s = String(s || '#000').trim(); let m;
    if ((m = s.match(/^#([0-9a-f]{3})$/i))) return [...m[1]].map((h) => parseInt(h + h, 16) / 255).concat(1);
    if ((m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i))) return [0, 2, 4].map((i) => parseInt(m[1].substr(i, 2), 16) / 255).concat(m[2] ? parseInt(m[2], 16) / 255 : 1);
    if ((m = s.match(/^rgba?\(([^)]+)\)/i))) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat); return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1]; }
    if (s === 'none' || s === 'transparent') return [0, 0, 0, 0];
    if (s === 'white' || s === '#fff') return [1, 1, 1, 1];
    return [0, 0, 0, 1];
  }
  const mc = document.createElement('canvas').getContext('2d');

  class Ctx {
    constructor(doc) { this.doc = doc; this.out = []; this.stack = []; this.path = ''; this.cur = false; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; this.font = '12px sans-serif'; this.textAlign = 'left'; this.textBaseline = 'alphabetic'; this._dash = []; }
    _o(s) { this.out.push(s); }
    save() { this.stack.push({ f: this.fillStyle, s: this.strokeStyle, w: this.lineWidth, a: this.globalAlpha, fo: this.font, ta: this.textAlign, tb: this.textBaseline, d: this._dash }); this._o('q'); }
    restore() { const s = this.stack.pop(); if (s) { this.fillStyle = s.f; this.strokeStyle = s.s; this.lineWidth = s.w; this.globalAlpha = s.a; this.font = s.fo; this.textAlign = s.ta; this.textBaseline = s.tb; this._dash = s.d; } this._o('Q'); }
    translate(x, y) { this._o(`1 0 0 1 ${n(x)} ${n(y)} cm`); }
    rotate(a) { const c = Math.cos(a), s = Math.sin(a); this._o(`${n(c)} ${n(s)} ${n(-s)} ${n(c)} 0 0 cm`); }
    scale(x, y) { this._o(`${n(x)} 0 0 ${n(y)} 0 0 cm`); }
    setLineDash(a) { this._dash = a || []; }
    beginPath() { this.path = ''; this.cur = false; }
    moveTo(x, y) { this.path += `${n(x)} ${n(y)} m `; this.cur = true; this.px = x; this.py = y; }
    lineTo(x, y) { if (!this.cur) return this.moveTo(x, y); this.path += `${n(x)} ${n(y)} l `; this.px = x; this.py = y; }
    bezierCurveTo(a, b, c, d, e, f) { if (!this.cur) this.moveTo(a, b); this.path += `${n(a)} ${n(b)} ${n(c)} ${n(d)} ${n(e)} ${n(f)} c `; this.px = e; this.py = f; }
    rect(x, y, w, h) { this.path += `${n(x)} ${n(y)} ${n(w)} ${n(h)} re `; this.cur = false; }
    closePath() { this.path += 'h '; }
    arc(cx, cy, r, a0, a1, ccw) {
      let d = a1 - a0; if (ccw) { while (d > 0) d -= 2 * Math.PI; if (d < -2 * Math.PI) d = -2 * Math.PI; } else { while (d < 0) d += 2 * Math.PI; if (d > 2 * Math.PI) d = 2 * Math.PI; }
      const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0); if (this.cur) this.path += `${n(x0)} ${n(y0)} l `; else this.moveTo(x0, y0); this.cur = true;
      const segs = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 2))), da = d / segs, k = (4 / 3) * Math.tan(da / 4);
      for (let i = 0; i < segs; i++) { const a = a0 + da * i, b = a + da, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); this.path += `${n(cx + r * (ca - k * sa))} ${n(cy + r * (sa + k * ca))} ${n(cx + r * (cb + k * sb))} ${n(cy + r * (sb - k * cb))} ${n(cx + r * cb)} ${n(cy + r * sb)} c `; }
    }
    _col(style, stroke) { const [r, g, b, a] = color(style); return { op: `${n(r)} ${n(g)} ${n(b)} ${stroke ? 'RG' : 'rg'}`, a }; }
    _gs(a) { return '/' + this.doc.gs(Math.max(0, Math.min(1, a))); }
    _paintF() { const f = this._col(this.fillStyle, false); return `${this._gs(f.a * this.globalAlpha)} gs ${f.op} `; }
    _paintS() { const s = this._col(this.strokeStyle, true), d = this._dash.length ? `[${this._dash.map(n).join(' ')}] 0 d ` : '[] 0 d '; return `${this._gs(s.a * this.globalAlpha)} gs ${s.op} ${n(this.lineWidth)} w 1 J 1 j ${d}`; }
    fill() { this._o(`q ${this._paintF()}${this.path}f Q`); }
    stroke() { this._o(`q ${this._paintS()}${this.path}S Q`); }
    clip() { this._o(`${this.path}W n`); }
    fillRect(x, y, w, h) { this._o(`q ${this._paintF()}${n(x)} ${n(y)} ${n(w)} ${n(h)} re f Q`); }
    strokeRect(x, y, w, h) { this._o(`q ${this._paintS()}${n(x)} ${n(y)} ${n(w)} ${n(h)} re S Q`); }
    clearRect() { }
    _font() { const m = this.font.match(/([\d.]+)px/), size = m ? parseFloat(m[1]) : 12, bold = /(^|\s)(600|700|800|bold)(\s|$)/.test(this.font), fam = /mono|courier|menlo/i.test(this.font) ? 'C' : 'H'; return { size, bold, fam }; }
    measureText(t) { const f = this._font(); mc.font = `${f.bold ? 'bold ' : ''}${f.size}px ${f.fam === 'C' ? '"Courier New",monospace' : 'Helvetica,Arial,sans-serif'}`; return { width: mc.measureText(plain(t)).width }; }
    fillText(t, x, y) {
      const f = this._font(), w = this.measureText(t).width, ox = this.textAlign === 'center' ? -w / 2 : this.textAlign === 'right' || this.textAlign === 'end' ? -w : 0, fn = this.doc.font(f.fam, f.bold);
      const segs = String(t).match(SYM_RE) || [''], symFn = segs.some((q) => SYM[q[0]] !== undefined) ? this.doc.font('S', false) : null;
      const body = segs.map((q) => (SYM[q[0]] !== undefined && symFn ? `/${symFn} ${n(f.size)} Tf (${[...q].map((ch) => symChar(SYM[ch] || '?')).join('')}) Tj /${fn} ${n(f.size)} Tf` : `(${txt(q)}) Tj`)).join(' ');
      const dy = this.textBaseline === 'middle' ? f.size * 0.34 : this.textBaseline === 'top' ? f.size * 0.8 : 0;
      this._o(`q ${this._paintF()}1 0 0 -1 ${n(x + ox)} ${n(y + dy)} cm BT /${fn} ${n(f.size)} Tf ${body} ET Q`);
    }
    /* raster image (canvas or image element) as JPEG */
    drawImage(src, x, y, w, h) {
      const c = src instanceof HTMLCanvasElement ? src : (() => { const k = document.createElement('canvas'); k.width = src.naturalWidth || src.width; k.height = src.naturalHeight || src.height; k.getContext('2d').drawImage(src, 0, 0); return k; })();
      if (w === undefined) { w = c.width; h = c.height; }
      const flat = document.createElement('canvas'); flat.width = c.width; flat.height = c.height; const g = flat.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(c, 0, 0);
      const name = this.doc.image(flat);
      this._o(`q ${n(w)} 0 0 ${n(-h)} ${n(x)} ${n(y + h)} cm /${name} Do Q`);
    }
    content() { return this.out.join('\n'); }
  }

  class Doc {
    constructor(title, producer) { this.pages = []; this.gsm = new Map(); this.fonts = new Map(); this.images = []; this.title = title || 'Report'; this.producer = producer || 'LabScale'; }
    gs(a) { a = Math.round(a * 100) / 100; if (!this.gsm.has(a)) this.gsm.set(a, 'GS' + this.gsm.size); return this.gsm.get(a); }
    font(fam, bold) { const key = fam + (bold ? 'B' : ''); if (!this.fonts.has(key)) { const base = { H: ['Helvetica', 'Helvetica-Bold'], C: ['Courier', 'Courier-Bold'], S: ['Symbol', 'Symbol'] }[fam][bold ? 1 : 0]; this.fonts.set(key, { name: 'F' + this.fonts.size, base }); } return this.fonts.get(key).name; }
    image(canvas) { const d = atob(canvas.toDataURL('image/jpeg', 0.93).split(',')[1]); const nm = 'Im' + this.images.length; this.images.push({ nm, w: canvas.width, h: canvas.height, d }); return nm; }
    /* a page in points with a top-left origin: draw(ctx) */
    page(pw, ph, draw) { const ctx = new Ctx(this); ctx._o(`q 1 0 0 -1 0 ${n(ph)} cm`); draw(ctx); ctx._o('Q'); this.pages.push({ pw, ph, content: ctx.content() }); }
    build() {
      const objs = [], add = (s) => { objs.push(s); return objs.length; };
      const cat = add(''), pagesObj = add(''), fontIds = {};
      this.fonts.forEach((f) => { fontIds[f.name] = add(`<< /Type /Font /Subtype /Type1 /BaseFont /${f.base}${f.base === 'Symbol' ? '' : ' /Encoding /WinAnsiEncoding'} >>`); });
      if (!this.fonts.size) fontIds.F0 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      const imgIds = {}; this.images.forEach((im) => { imgIds[im.nm] = add(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.d.length} >>\nstream\n${im.d}\nendstream`); });
      const gsEntries = [...this.gsm.entries()].map(([a, nm]) => `/${nm} << /ca ${a} /CA ${a} >>`).join(' ');
      const res = `<< /Font << ${Object.entries(fontIds).map(([k, id]) => `/${k} ${id} 0 R`).join(' ')} >> /ExtGState << ${gsEntries || '/GS_ << /ca 1 >>'} >>${this.images.length ? ` /XObject << ${Object.entries(imgIds).map(([k, id]) => `/${k} ${id} 0 R`).join(' ')} >>` : ''} >>`;
      const kids = [];
      this.pages.forEach((p) => { const cid = add(`<< /Length ${p.content.length} >>\nstream\n${p.content}\nendstream`), pid = add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${n(p.pw)} ${n(p.ph)}] /Contents ${cid} 0 R /Resources ${res} >>`); kids.push(pid); });
      objs[cat - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`; objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
      let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const offs = [];
      objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
      const xr = out.length;
      out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R /Info << /Title (${txt(this.title)}) /Producer (${txt(this.producer)}) >> >>\nstartxref\n${xr}\n%%EOF`;
      const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
      return new Blob([bytes], { type: 'application/pdf' });
    }
  }

  /* PDFs are always light: map the dark theme's token colours to the light ones */
  const TOK = ['--text', '--text-2', '--muted', '--line', '--line-2', '--panel', '--panel-2', '--bg', '--accent', '--raised'];
  const norm = (c) => { const k = color(c); return k.slice(0, 3).map((v) => Math.round(v * 255)).join(','); };
  Kit.lightColors = () => {
    const root = document.documentElement, cur = root.dataset.theme, read = () => TOK.map((t) => getComputedStyle(root).getPropertyValue(t).trim());
    if (cur !== 'dark') return null;
    const dark = read(); root.dataset.theme = 'light'; const light = read(); root.dataset.theme = cur;
    const m = {}; dark.forEach((d, i) => { if (d) m[norm(d)] = light[i]; }); return m;
  };
  /* run fn with the light theme active (no repaint happens in between); used to redraw canvases for PDFs */
  Kit.inLight = (fn) => { const root = document.documentElement, cur = root.dataset.theme; if (cur !== 'dark') return fn(); root.dataset.theme = 'light'; try { return fn(); } finally { root.dataset.theme = cur; } };
  /* ---------- SVG (as produced by Kit.plot / Kit.bars) → any canvas-like context ---------- */
  function drawSvg(svg, ctx, map) {
    const fix = (c) => (map && c && c !== 'none' && map[norm(c)]) || c;
    const num = (e, a, d) => { const v = parseFloat(e.getAttribute(a)); return Number.isFinite(v) ? v : d || 0; };
    const clips = {}; svg.querySelectorAll('clipPath').forEach((c) => { const r = c.querySelector('rect'); if (r) clips[c.id] = [num(r, 'x'), num(r, 'y'), num(r, 'width'), num(r, 'height')]; });
    const style = (e) => {
      const op = parseFloat(e.getAttribute('opacity') || '1');
      const f = e.getAttribute('fill'), s = e.getAttribute('stroke');
      return { fill: f == null ? '#000' : fix(f), stroke: fix(s), sw: num(e, 'stroke-width', 1), dash: (e.getAttribute('stroke-dasharray') || '').split(/[ ,]+/).filter(Boolean).map(Number), op };
    };
    const paint = (st) => { ctx.globalAlpha = st.op; if (st.fill && st.fill !== 'none') { ctx.fillStyle = st.fill; ctx.fill(); } if (st.stroke && st.stroke !== 'none') { ctx.strokeStyle = st.stroke; ctx.lineWidth = st.sw; ctx.setLineDash(st.dash); ctx.stroke(); ctx.setLineDash([]); } ctx.globalAlpha = 1; };
    const walk = (node) => {
      for (const e of node.children) {
        const tag = e.tagName.toLowerCase();
        if (tag === 'defs' || tag === 'title' || tag === 'clippath') continue;
        if (tag === 'g') { const cp = (e.getAttribute('clip-path') || '').match(/#([^)]+)/); ctx.save(); if (cp && clips[cp[1]]) { ctx.beginPath(); ctx.rect(...clips[cp[1]]); ctx.clip(); } walk(e); ctx.restore(); continue; }
        const st = style(e);
        if (tag === 'rect') { ctx.beginPath(); ctx.rect(num(e, 'x'), num(e, 'y'), num(e, 'width'), num(e, 'height')); paint(st); }
        else if (tag === 'line') { ctx.beginPath(); ctx.moveTo(num(e, 'x1'), num(e, 'y1')); ctx.lineTo(num(e, 'x2'), num(e, 'y2')); paint({ ...st, fill: 'none' }); }
        else if (tag === 'circle') { ctx.beginPath(); ctx.arc(num(e, 'cx'), num(e, 'cy'), num(e, 'r'), 0, 2 * Math.PI); ctx.closePath(); paint(st); }
        else if (tag === 'path') { ctx.beginPath(); pathD(ctx, e.getAttribute('d') || ''); paint(st); }
        else if (tag === 'text') {
          ctx.save(); const tr = e.getAttribute('transform') || ''; const t = tr.match(/translate\(([-\d.e]+)[ ,]+([-\d.e]+)\)/), r = tr.match(/rotate\(([-\d.e]+)\)/);
          if (t) ctx.translate(+t[1], +t[2]); if (r) ctx.rotate((+r[1] * Math.PI) / 180);
          ctx.font = `${/600|700|bold/.test(e.getAttribute('font-weight') || '') ? 'bold ' : ''}${num(e, 'font-size', 12)}px Helvetica`;
          ctx.textAlign = { middle: 'center', end: 'right' }[e.getAttribute('text-anchor')] || 'left'; ctx.textBaseline = 'alphabetic';
          ctx.fillStyle = fix(e.getAttribute('fill') || '#000'); ctx.globalAlpha = st.op; ctx.fillText(e.textContent, num(e, 'x'), num(e, 'y')); ctx.restore();
        }
      }
    };
    walk(svg);
  }
  function pathD(ctx, d) {
    const tk = d.match(/[MLHVZmlhvzC]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []; let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = 'M';
    const nx = () => parseFloat(tk[i++]);
    while (i < tk.length) {
      if (/[a-z]/i.test(tk[i])) cmd = tk[i++];
      switch (cmd) {
        case 'M': x = nx(); y = nx(); sx = x; sy = y; ctx.moveTo(x, y); cmd = 'L'; break;
        case 'm': x += nx(); y += nx(); sx = x; sy = y; ctx.moveTo(x, y); cmd = 'l'; break;
        case 'L': x = nx(); y = nx(); ctx.lineTo(x, y); break;
        case 'l': x += nx(); y += nx(); ctx.lineTo(x, y); break;
        case 'H': x = nx(); ctx.lineTo(x, y); break;
        case 'h': x += nx(); ctx.lineTo(x, y); break;
        case 'V': y = nx(); ctx.lineTo(x, y); break;
        case 'v': y += nx(); ctx.lineTo(x, y); break;
        case 'C': { const a = nx(), b = nx(), c = nx(), e = nx(); x = nx(); y = nx(); ctx.bezierCurveTo(a, b, c, e, x, y); break; }
        case 'Z': case 'z': ctx.closePath(); x = sx; y = sy; break;
        default: i++;
      }
    }
  }
  const figSize = (el) => (el instanceof SVGElement ? [+el.getAttribute('width'), +el.getAttribute('height')] : [el.width, el.height]);
  const drawFig = (ctx, el, x, y, w, h) => {
    if (el instanceof SVGElement) { const [W, H] = figSize(el); ctx.save(); ctx.translate(x, y); ctx.scale(w / W, h / H); drawSvg(el, ctx, Kit.lightColors()); ctx.restore(); }
    else ctx.drawImage(el, x, y, w, h);
  };

  /* one figure → a PDF page of the same size (1 px = 0.75 pt) */
  function figure(el, name) {
    if (!el) return Kit.toast('Nothing to export yet.');
    const [W, H] = figSize(el), k = el instanceof SVGElement ? 0.75 : Math.min(1, 720 / W) * 0.75, doc = new Doc(name, Kit.APP);
    doc.page(W * k, H * k, (ctx) => drawFig(ctx, el, 0, 0, W * k, H * k));
    Kit.download(name + '.pdf', doc.build());
  }

  /* paginated A4 report. o: {title, subtitle, file, blocks:[{h}|{p}|{kv:[[k,v]]}|{table:{head,rows,align}}|{fig:el, w (0–1 of width), caption}|{flags:[{level,text}]}|{pagebreak:true}]} */
  function report(o) {
    const PW = 595.28, PH = 841.89, M = 48, CW = PW - 2 * M, BOT = PH - 46, doc = new Doc(o.title, Kit.APP);
    const pages = []; let ops = [], y = M;
    const css = (v, d) => (getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d);
    const ACC = '#2563eb', MUTED = '#667085', LINE = '#d9dde5', TEXT = '#1c2230';
    void css;
    const newPage = () => { pages.push(ops); ops = []; y = M + 6; };
    const need = (h) => { if (y + h > BOT) newPage(); };
    const meas = (t, size, bold) => { mc.font = `${bold ? 'bold ' : ''}${size}px Helvetica,Arial,sans-serif`; return mc.measureText(plain(t)).width; };
    const wrap = (t, size, w, bold) => { const out = []; String(t).split('\n').forEach((para) => { let line = ''; para.split(/\s+/).forEach((word) => { const tryL = line ? line + ' ' + word : word; if (meas(tryL, size, bold) > w && line) { out.push(line); line = word; } else line = tryL; }); out.push(line); }); return out; };
    const clipTxt = (t, size, w, bold) => { t = String(t); if (meas(t, size, bold) <= w) return t; while (t.length > 1 && meas(t + '…', size, bold) > w) t = t.slice(0, -1); return t + '…'; };
    const text = (t, x, yy, size, opt) => ops.push((c) => { c.font = `${opt && opt.bold ? 'bold ' : ''}${size}px Helvetica`; c.fillStyle = (opt && opt.color) || TEXT; c.textAlign = (opt && opt.align) || 'left'; c.fillText(t, x, yy); });
    const rule = (yy, col) => ops.push((c) => { c.strokeStyle = col || LINE; c.lineWidth = 0.6; c.beginPath(); c.moveTo(M, yy); c.lineTo(M + CW, yy); c.stroke(); });
    const box = (x, yy, w, h, fill) => ops.push((c) => { c.fillStyle = fill; c.fillRect(x, yy, w, h); });
    /* title block */
    text(o.title, M, y + 18, 18, { bold: true }); y += 26;
    if (o.subtitle) { wrap(o.subtitle, 10, CW).forEach((l) => { text(l, M, y + 12, 10, { color: MUTED }); y += 13; }); }
    y += 6; rule(y, ACC); y += 14;
    for (const b of o.blocks) {
      if (!b) continue;
      if (b.pagebreak) { newPage(); continue; }
      if (b.h) { need(40); y += 6; text(b.h, M, y + 12, 12.5, { bold: true }); y += 20; continue; }
      if (b.p) { wrap(b.p, 9.5, CW).forEach((l) => { need(13); text(l, M, y + 10, 9.5, { color: b.muted ? MUTED : TEXT }); y += 13; }); y += 4; continue; }
      if (b.flags) { b.flags.forEach((f) => { const lines = wrap(f.text, 9, CW - 16); const h = lines.length * 12 + 6; need(h + 2); box(M, y, 3, h, f.level === 'bad' ? '#d1344a' : f.level === 'ok' ? '#15803d' : '#c2410c'); lines.forEach((l, i) => text(l, M + 10, y + 11 + i * 12, 9)); y += h + 3; }); y += 4; continue; }
      if (b.kv) { const kw = Math.min(200, Math.max(...b.kv.map((r) => meas(r[0], 9.5, true))) + 14); b.kv.forEach(([k, v]) => { const lines = wrap(v == null ? '' : v, 9.5, CW - kw); need(lines.length * 13); text(k, M, y + 10, 9.5, { color: MUTED }); lines.forEach((l, i) => text(l, M + kw, y + 10 + i * 13, 9.5)); y += lines.length * 13; }); y += 6; continue; }
      if (b.table) {
        const { head, rows } = b.table, nc = head.length, fs = rows.length > 40 || nc > 7 ? 7.5 : 8.5, rh = fs + 5.5;
        const isNum = (j) => rows.length && rows.filter((r) => r[j] !== '' && r[j] != null).every((r) => /^[\s<>≥≤~±+\-−\d.,%eE×]*$/.test(String(r[j])) || /^[\d.,eE+\-−]+\s*[–-]\s*[\d.,eE+\-−]+$/.test(String(r[j])));
        let w = head.map((h, j) => Math.max(meas(h, fs, true), ...rows.slice(0, 300).map((r) => meas(r[j] == null ? '' : r[j], fs))) + 10);
        const tot = w.reduce((a, v) => a + v, 0); if (tot > CW) { const k = CW / tot; w = w.map((v) => Math.max(26, v * k)); const t2 = w.reduce((a, v) => a + v, 0); w = w.map((v) => (v * CW) / t2); }
        const al = head.map((_, j) => (b.table.align ? b.table.align[j] : isNum(j) ? 'right' : 'left'));
        const headRow = () => { need(rh * 2); box(M, y, CW, rh + 2, '#eef2f8'); let x = M; head.forEach((h, j) => { text(clipTxt(h, fs, w[j] - 6, true), al[j] === 'right' ? x + w[j] - 4 : x + 4, y + rh - 2, fs, { bold: true, align: al[j], color: MUTED }); x += w[j]; }); y += rh + 2; };
        headRow();
        rows.forEach((r, ri) => {
          if (y + rh > BOT) { newPage(); headRow(); }
          if (ri % 2) box(M, y, CW, rh, '#f7f8fa');
          let x = M; r.forEach((cell, j) => { const s = clipTxt(cell == null ? '' : cell, fs, w[j] - 6); text(s, al[j] === 'right' ? x + w[j] - 4 : x + 4, y + rh - 3, fs, { align: al[j] }); x += w[j]; });
          y += rh;
        });
        rule(y); y += 10; continue;
      }
      if (b.fig) {
        const [W, H] = figSize(b.fig); if (!W || !H) continue;
        const fw = CW * (b.w || 1), fh = (fw * H) / W, capH = b.caption ? wrap(b.caption, 8.5, CW).length * 11 + 4 : 0;
        need(Math.min(fh, BOT - M - 20) + capH + 6);
        const sc = Math.min(1, (BOT - y - capH - 6) / fh), ww = fw * sc, hh = fh * sc, x0 = M + (CW - ww) / 2, y0 = y, el = b.fig;
        ops.push((c) => drawFig(c, el, x0, y0, ww, hh)); y += hh + 4;
        if (b.caption) { wrap(b.caption, 8.5, CW).forEach((l) => { text(l, M, y + 9, 8.5, { color: MUTED }); y += 11; }); }
        y += 8; continue;
      }
    }
    pages.push(ops);
    const dd = new Date(), date = `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, '0')}-${String(dd.getDate()).padStart(2, '0')}`;
    pages.forEach((p, i) => doc.page(PW, PH, (c) => {
      p.forEach((f) => { c.save(); f(c); c.restore(); });
      c.font = '7.5px Helvetica'; c.fillStyle = MUTED; c.textAlign = 'left'; c.fillText(`${Kit.APP} · ${o.title} · ${date}`, M, PH - 26);
      c.textAlign = 'right'; c.fillText(`Page ${i + 1} of ${pages.length}`, PW - M, PH - 26);
    }));
    Kit.download((o.file || o.title.replace(/[^\w.-]+/g, '-').toLowerCase()) + '.pdf', doc.build());
  }

  Kit.PDF = { Doc, Ctx, drawSvg, figure, report };
  /* a parsed copy of an SVG string (for figures that are not on screen) */
  Kit.svgEl = (s) => { const d = document.createElement('div'); d.innerHTML = s; return d.firstElementChild; };
})();
