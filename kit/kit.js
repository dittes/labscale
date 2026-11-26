/* LabScale app kit: shell (menus, dialogs, theme, legal), SVG plots, least-squares fitting and statistics.
   Shared by AssayScale, CloneScale, GelScale, FlowScale and SpectraScale. Exposes one global: Kit. */
(function () {
  'use strict';
  const Kit = (globalThis.Kit = {});
  const $ = (Kit.$ = (s, r) => (r || document).querySelector(s));
  Kit.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (Kit.esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));
  /* number formatting: d decimals, or significant digits when d is omitted */
  Kit.f = (x, d) => {
    if (x == null || !Number.isFinite(x)) return '–';
    if (d !== undefined) return x.toFixed(d);
    const a = Math.abs(x);
    if (a === 0) return '0';
    if (a >= 1e5 || a < 1e-3) return x.toExponential(3);
    return Number(x.toPrecision(4)).toString();
  };
  /* true while the user types in a field (keyboard shortcuts must not fire) */
  Kit.typing = (e) => !!(e.target && e.target.closest && e.target.closest('input,textarea,select,[contenteditable]'));
  Kit.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  Kit.PAL = ['#2563eb', '#e8590c', '#2f9e44', '#c2255c', '#7048e8', '#0c8599', '#e67700', '#5c940d', '#862e9c', '#495057'];
  Kit.rng = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Kit.gauss = (r) => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  /* ---------- files ---------- */
  Kit.download = (name, data, type) => {
    const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  Kit.readText = (file) => file.text();
  Kit.readBuf = (file) => file.arrayBuffer();
  Kit.csv = (rows) => rows.map((r) => r.map((c) => { const s = c == null ? '' : String(c); return /[",\n\t]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
  /* parse delimited text into rows of strings (auto-detects tab, semicolon or comma) */
  Kit.parseTable = (txt) => {
    txt = txt.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    const lines = txt.split('\n').filter((l) => l.trim() !== '');
    const sample = lines.slice(0, 20).join('\n');
    const cnt = (c) => (sample.match(new RegExp(c === '\t' ? '\t' : '\\' + c, 'g')) || []).length;
    const d = cnt('\t') >= Math.max(cnt(','), cnt(';')) && cnt('\t') > 0 ? '\t' : cnt(';') > cnt(',') ? ';' : ',';
    return lines.map((l) => {
      const out = []; let cur = '', q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (q) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
        else if (ch === '"') q = true; else if (ch === d) { out.push(cur.trim()); cur = ''; } else cur += ch;
      }
      out.push(cur.trim()); return out;
    });
  };
  /* minimal ZIP reader (stored + deflate) using the browser's DecompressionStream. Returns {name: Uint8Array}. */
  Kit.unzip = async (buf) => {
    const u = new Uint8Array(buf), dv = new DataView(buf), out = {};
    let e = u.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Not a ZIP file');
    let p = dv.getUint32(e + 16, true); const cnt = dv.getUint16(e + 10, true);
    for (let i = 0; i < cnt; i++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      const ds = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = u.subarray(ds, ds + csize);
      if (method === 0) out[name] = data;
      else if (method === 8) out[name] = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    }
    return out;
  };
  /* "1,5" (decimal comma) → 1.5 when no other comma semantics apply */
  Kit.num = (s) => { if (typeof s === 'number') return s; if (s == null) return NaN; s = String(s).trim(); if (s === '') return NaN; if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.'); const v = Number(s); return Number.isFinite(v) ? v : NaN; };

  /* ---------- shell ---------- */
  let menuEl = null;
  Kit.closeMenu = () => { if (menuEl) { menuEl.remove(); menuEl = null; Kit.$$('.menubar button.open').forEach((b) => b.classList.remove('open')); } };
  Kit.menu = (items, x, y) => {
    Kit.closeMenu();
    const m = document.createElement('div'); m.className = 'menu'; m.setAttribute('role', 'menu');
    items.forEach((it) => {
      if (it === '-') { m.appendChild(document.createElement('hr')); return; }
      const b = document.createElement('button'); b.setAttribute('role', 'menuitem');
      b.innerHTML = esc(it.l) + (it.h ? `<span>${esc(it.h)}</span>` : '');
      b.onclick = () => { Kit.closeMenu(); it.f(); };
      m.appendChild(b);
    });
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 6)) + 'px';
    m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 6)) + 'px';
    menuEl = m; const f = m.querySelector('button'); if (f) f.focus();
    m.addEventListener('keydown', (e) => {
      const bs = Kit.$$('button', m), i = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
      if (e.key === 'Escape') Kit.closeMenu();
    });
    return m;
  };
  document.addEventListener('mousedown', (e) => { if (menuEl && !menuEl.contains(e.target) && !e.target.closest('.menubar')) Kit.closeMenu(); });

  Kit.dlg = (o) => {
    const d = document.createElement('dialog');
    d.style.width = (o.width || 520) + 'px';
    d.innerHTML = `<div class="dh">${esc(o.title)}<span class="spacer"></span><button class="btn ghost sm" data-x aria-label="Close">✕</button></div><div class="db">${o.body || ''}</div>` +
      (o.ok ? `<div class="df"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>${esc(o.okLabel || 'OK')}</button></div>` : '');
    document.body.appendChild(d);
    d.addEventListener('close', () => d.remove());
    Kit.$$('[data-x]', d).forEach((b) => (b.onclick = () => d.close()));
    if (o.ok) $('[data-ok]', d).onclick = () => { if (o.ok(d) !== false) d.close(); };
    d.showModal(); if (o.onOpen) o.onOpen(d);
    return d;
  };
  Kit.toast = (msg, ms) => {
    let t = $('#toasts'); if (!t) { t = document.createElement('div'); t.id = 'toasts'; document.body.appendChild(t); }
    const e = document.createElement('div'); e.className = 'toast'; e.textContent = msg; t.appendChild(e);
    setTimeout(() => e.remove(), ms || 2600);
  };
  Kit.status = (html) => { const s = $('#statusL'); if (s) s.innerHTML = html; };

  const LEG = { name: 'Andreas Dittes', street: 'Bautzener Str. 35', city: '10829 Berlin', country: 'Germany', mail: 'labscale@dittes.info' };
  Kit.legalHtml = (app, tab) => {
    const S = tab === 'imprint' ? [
      ['Legal notice (Imprint)', [`Information pursuant to § 5 DDG (German Digital Services Act)\n<b>LabScale</b>\nc/o ${LEG.name}\n${LEG.street}\n${LEG.city}\n${LEG.country}`, `Contact\nE-mail: ${LEG.mail}`, `Responsible for content pursuant to § 18(2) MStV\n${LEG.name}, address as above`]],
      ['Liability for content', ['As a service provider I am responsible for my own content under the general laws (§ 7(1) DDG). Under §§ 8–10 DDG I am not obliged to monitor transmitted or stored third-party information or to investigate circumstances indicating illegal activity.']],
      ['Copyright', ['Content and works created by the operator (source code, texts, sample data, graphics) are subject to German copyright law.']],
      ['Notice on results', [`${app} computes results from the data you provide. The demo data are synthetic and were generated in your browser. No warranty is given for correctness or fitness for a particular purpose; verify results independently before using them for decisions.`]],
    ] : [
      ['Privacy notice', [`Controller (Art. 4(7) GDPR)\nLabScale, c/o ${LEG.name}, ${LEG.street}, ${LEG.city}, e-mail: ${LEG.mail}`]],
      ['Local processing', [`${app} runs entirely in your browser once loaded from this site. Your files are read locally and never uploaded. Only settings (such as the theme) and your last session are kept in your browser’s local storage, which never leaves your device and can be deleted with your browser’s site-data controls.`]],
      ['No external services', ['The app does not load scripts, fonts or data from third parties and makes no network requests after loading.']],
      ['Hosting and server log files', ['This site is hosted on GitHub Pages, a service of GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, USA. When you open the site, GitHub processes technically necessary access data (IP address, date and time, requested file, browser type) in server logs to deliver the pages and to ensure security and stability (Art. 6(1)(f) GDPR).']],
      ['Your rights', ['You have the right of access (Art. 15), rectification (16), erasure (17), restriction (18), data portability (20) and objection (21 GDPR), and the right to lodge a complaint with a supervisory authority, e.g. the Berlin Commissioner for Data Protection and Freedom of Information, Alt-Moabit 59–61, 10555 Berlin, Germany.']],
    ];
    return S.map(([h, ps]) => `<h4>${esc(h)}</h4>` + ps.map((p) => `<p>${p.split('\n').map((l, i, a) => (l.startsWith('<b>') ? l : i === 0 && a.length > 1 ? `<b>${esc(l)}</b>` : esc(l))).join('<br>')}</p>`).join('')).join('');
  };
  Kit.legal = (app, tab) => Kit.dlg({ title: tab === 'imprint' ? 'Imprint' : 'Privacy', width: 640, body: `<div class="legal">${Kit.legalHtml(app, tab)}</div>` });

  /* Builds the top bar, footer, theme handling and drag & drop.
     o: {app, key, menus:{Name: () => items}, onFiles(files), accept, drop: 'text'} */
  Kit.init = (o) => {
    Kit.APP = o.app;
    /* appearance comes from the shared LabScale settings (kit/shell.js) */
    if (!window.LabShell) document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    const bar = $('.topbar');
    const [a, b] = [o.app.replace(/Scale$/, ''), 'Scale'];
    bar.innerHTML = `<div class="brand"><img src="${o.icon || 'favicon.svg'}" alt=""><b>${esc(a)}<span>${b}</span></b></div><nav class="menubar" id="menubar"></nav><span class="spacer"></span>` +
      `<button class="btn ghost hide-sm" id="kPal" title="Search commands (⌘K)"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>Search commands</span><kbd>⌘K</kbd></button>` +
      (o.accept ? `<button class="btn hide-sm" id="kOpen" title="Open files (⌘O)"><svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>Open</button>` : '') +
      (o.report ? `<button class="btn primary" id="kReport" title="Download a PDF report"><svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg><span class="hide-sm">PDF report</span></button>` : '') +
      '';
    const appHelp = o.menus.Help;
    o.menus.Help = () => [...(appHelp ? appHelp() : []), ...(appHelp ? ['-'] : []), { l: 'Keyboard shortcuts', h: '?', f: Kit.shortcuts }, { l: 'Search commands', h: '⌘K', f: Kit.palette }, '-', { l: 'Imprint', f: () => Kit.legal(o.app, 'imprint') }, { l: 'Privacy', f: () => Kit.legal(o.app, 'privacy') }];
    Kit.MENUS = o.menus; Kit.KEYS = [['⌘K / Ctrl+K', 'Search all commands'], ...(o.accept ? [['⌘O / Ctrl+O', 'Open files']] : []), ...(o.report ? [['⌘P / Ctrl+P', 'PDF report']] : []), ['?', 'Keyboard shortcuts'], ['Esc', 'Close menus and dialogs, cancel a tool'], ...(o.keys || [])];
    const mb = $('#menubar');
    Object.keys(o.menus).forEach((name) => {
      const btn = document.createElement('button'); btn.textContent = name;
      btn.onclick = () => { const r = btn.getBoundingClientRect(); const open = btn.classList.contains('open'); Kit.closeMenu(); if (open) return; Kit.menu(o.menus[name](), r.left, r.bottom + 4); btn.classList.add('open'); };
      mb.appendChild(btn);
    });
    if (window.LabShell) LabShell.mount({ brand: $('.topbar .brand'), bar, name: o.app, help: () => Kit.shortcuts(), onTheme: () => o.onTheme && o.onTheme(), data: [o.key + '-'], dataNote: o.dataNote, settings: o.settings });
    const ft = $('#status');
    ft.innerHTML = `<span id="statusL"></span><span class="spacer"></span><a href="#" data-legal="imprint">Imprint</a><a href="#" data-legal="privacy">Privacy</a>`;
    ft.addEventListener('click', (e) => { const l = e.target.closest('[data-legal]'); if (l) { e.preventDefault(); Kit.legal(o.app, l.dataset.legal); } });
    if (o.accept) {
      const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.hidden = true; inp.accept = o.accept; document.body.appendChild(inp);
      Kit.openFiles = () => { inp.value = ''; inp.click(); };
      inp.onchange = () => { if (inp.files.length) o.onFiles(Array.from(inp.files)); };
      $('#kOpen').onclick = Kit.openFiles;
      const dz = document.createElement('div'); dz.id = 'drop'; dz.textContent = o.dropText || 'Drop files to open'; document.body.appendChild(dz);
      let n = 0;
      addEventListener('dragenter', (e) => { if (e.dataTransfer.types.includes('Files')) { n++; dz.classList.add('on'); } });
      addEventListener('dragleave', () => { if (--n <= 0) { n = 0; dz.classList.remove('on'); } });
      addEventListener('dragover', (e) => e.preventDefault());
      addEventListener('drop', (e) => { e.preventDefault(); n = 0; dz.classList.remove('on'); if (e.dataTransfer.files.length) o.onFiles(Array.from(e.dataTransfer.files)); });
    }
    $('#kPal').onclick = Kit.palette;
    if (o.report) { Kit.report = o.report; $('#kReport').onclick = () => Kit.safe(o.report); }
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape') Kit.closeMenu();
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (mod && k === 'o' && Kit.openFiles) { e.preventDefault(); Kit.openFiles(); }
      if (mod && k === 'k') { e.preventDefault(); Kit.palette(); }
      if (mod && k === 'p' && o.report) { e.preventDefault(); Kit.safe(o.report); }
      if (e.key === '?' && !Kit.typing(e) && !document.querySelector('dialog[open]')) Kit.shortcuts();
    });
  };
  /* run an export, reporting errors instead of failing silently */
  Kit.safe = (fn) => { try { const r = fn(); if (r && r.catch) r.catch((e) => Kit.toast('Export failed: ' + e.message, 5000)); } catch (e) { console.error(e); Kit.toast('Export failed: ' + e.message, 5000); } };
  Kit.shortcuts = () => Kit.dlg({ title: 'Keyboard shortcuts', width: 460, body: `<table class="t">${Kit.KEYS.map(([k, d]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(d)}</td></tr>`).join('')}</table>` });
  /* command palette over every menu item */
  Kit.palette = () => {
    const items = []; Object.keys(Kit.MENUS).forEach((m) => Kit.MENUS[m]().forEach((it) => { if (it !== '-' && it.f) items.push({ ...it, l: it.l.replace(/^[✓ ]+/, ''), m }); }));
    const d = Kit.dlg({ title: 'Search commands', width: 520, body: `<input id="kq" placeholder="Type a command…" style="width:100%" autocomplete="off"><div class="list" id="kl" style="margin-top:8px;max-height:340px;overflow:auto"></div>` });
    let sel = 0, cur = items;
    const draw = () => { $('#kl', d).innerHTML = cur.map((it, i) => `<div class="it ${i === sel ? 'on' : ''}" data-i="${i}"><span>${esc(it.l)}</span><span class="muted" style="margin-left:auto;font-size:11.5px">${esc(it.m)}${it.h ? ' · ' + esc(it.h) : ''}</span></div>`).join('') || '<p class="note">No matching command.</p>'; };
    const run = (it) => { d.close(); if (it) it.f(); };
    $('#kq', d).oninput = (e) => { const q = e.target.value.toLowerCase().split(/\s+/).filter(Boolean); cur = items.filter((it) => q.every((w) => (it.l + ' ' + it.m).toLowerCase().includes(w))); sel = 0; draw(); };
    $('#kq', d).onkeydown = (e) => { if (e.key === 'ArrowDown') { sel = Math.min(cur.length - 1, sel + 1); draw(); e.preventDefault(); } if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); } if (e.key === 'Enter') run(cur[sel]); };
    $('#kl', d).onclick = (e) => { const r = e.target.closest('[data-i]'); if (r) run(cur[+r.dataset.i]); };
    draw(); $('#kq', d).focus();
  };
  /* text input dialog (replaces window.prompt); resolves to the string or null */
  Kit.ask = (title, label, value) => new Promise((res) => {
    let done = false;
    const d = Kit.dlg({ title, width: 420, okLabel: 'OK', body: `<label class="f">${esc(label)}<input id="kask" value="${esc(value || '')}" style="width:100%"></label>`, ok: (dd) => { done = true; res($('#kask', dd).value.trim()); } });
    d.addEventListener('close', () => { if (!done) res(null); });
    const i = $('#kask', d); i.focus(); i.select(); i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('[data-ok]', d).click(); } };
  });
  /* PNG / SVG / PDF buttons for the figure (svg or canvas) inside #id */
  Kit.figExport = (id, name, fmt) => {
    const box = document.getElementById(id), el = box && (box.querySelector('svg.plot') || box.querySelector('svg') || box.querySelector('canvas'));
    if (!el) return Kit.toast('Nothing to export yet.');
    if (fmt === 'pdf') return Kit.safe(() => Kit.PDF.figure(el, name));
    if (el.tagName.toLowerCase() === 'canvas') { if (fmt === 'svg') return Kit.toast('This figure is a bitmap; use PNG or PDF.'); return el.toBlob((b) => Kit.download(name + '.png', b)); }
    return fmt === 'svg' ? Kit.exportSvg(el, name) : Kit.exportPng(el, name);
  };
  Kit.figButtons = (id, name, noSvg) => `<span class="spacer"></span><span class="figbtns"><button class="btn sm" onclick="Kit.figExport('${id}','${name}','png')">PNG</button>${noSvg ? '' : `<button class="btn sm" onclick="Kit.figExport('${id}','${name}','svg')">SVG</button>`}<button class="btn sm" onclick="Kit.figExport('${id}','${name}','pdf')">PDF</button></span>`;
  Kit.save = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { } };
  Kit.load = (key) => { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : null; } catch (e) { return null; } };

  /* ---------- SVG plots ---------- */
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  Kit.ticks = (a, b, n) => {
    if (!(b > a)) { b = a + 1; }
    const span = b - a, step0 = span / (n || 6), mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= (n || 6)) || 10 * mag;
    const out = []; for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return out;
  };
  const logTicks = (a, b) => { const out = []; for (let e = Math.floor(a); e <= Math.ceil(b); e++) if (e >= a - 1e-9 && e <= b + 1e-9) out.push(e); return out; };
  const tfmt = (v, log) => { if (log) { const x = Math.pow(10, v); return x >= 1e4 || x < 1e-2 ? '1e' + v : Kit.f(x); } return Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(1) : String(Number(v.toPrecision(6))); };
  /* o: {w, h, series:[{x,y,type,color,name,err,size,dash,width,fill}], xlab, ylab, logx, logy, xlim, ylim, xrev, vlines, hlines, legend, texts, title, bars} */
  Kit.plot = (o) => {
    const W = o.w || 640, H = o.h || 360;
    const C = { text: css('--text') || '#1c2230', muted: css('--muted') || '#667085', line: css('--line') || '#d9dde5', bg: css('--panel') || '#fff' };
    const m = { l: o.ml || 62, r: o.mr || 16, t: o.title ? 30 : 14, b: o.mb || 44 };
    const T = (v, log) => (log ? (v > 0 ? Math.log10(v) : NaN) : v);
    let xs = [], ys = [];
    o.series.forEach((s) => s.x.forEach((x, i) => { const X = T(x, o.logx), Y = T(s.y[i], o.logy); if (Number.isFinite(X) && Number.isFinite(Y)) { xs.push(X); ys.push(Y); if (s.err && Number.isFinite(s.err[i])) { ys.push(T(s.y[i] + s.err[i], o.logy)); ys.push(T(s.y[i] - s.err[i], o.logy)); } } }));
    ys = ys.filter(Number.isFinite);
    let [x0, x1] = o.xlim ? o.xlim.map((v) => T(v, o.logx)) : [Math.min(...xs), Math.max(...xs)];
    let [y0, y1] = o.ylim ? o.ylim.map((v) => T(v, o.logy)) : [Math.min(...ys), Math.max(...ys)];
    if (!Number.isFinite(x0)) { x0 = 0; x1 = 1; } if (!Number.isFinite(y0)) { y0 = 0; y1 = 1; }
    if (x0 === x1) { x0 -= 1; x1 += 1; } if (y0 === y1) { y0 -= 1; y1 += 1; }
    if (!o.ylim) { const p = (y1 - y0) * 0.06; y1 += p; if (!(o.y0zero && y0 >= 0)) y0 -= p; else y0 = Math.min(0, y0); }
    if (!o.xlim && o.series.some((s) => s.type === 'scatter' || s.type === 'bar')) { const p = (x1 - x0) * 0.04; x0 -= p; x1 += p; }
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const sx = (x) => { const X = T(x, o.logx); const f = (X - x0) / (x1 - x0); return m.l + (o.xrev ? 1 - f : f) * pw; };
    const sy = (y) => m.t + (1 - (T(y, o.logy) - y0) / (y1 - y0)) * ph;
    const P = [];
    P.push(`<svg xmlns="http://www.w3.org/2000/svg" class="plot" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="max-width:100%;height:auto" font-family="-apple-system,Segoe UI,Roboto,sans-serif">`);
    P.push(`<rect width="${W}" height="${H}" fill="${C.bg}"/>`);
    if (o.title) P.push(`<text x="${m.l}" y="19" font-size="13" font-weight="600" fill="${C.text}">${esc(o.title)}</text>`);
    const xt = o.logx ? logTicks(x0, x1) : Kit.ticks(x0, x1, Math.max(3, Math.floor(pw / 80)));
    const yt = o.logy ? logTicks(y0, y1) : Kit.ticks(y0, y1, Math.max(3, Math.floor(ph / 45)));
    xt.forEach((v) => { const X = m.l + (o.xrev ? 1 - (v - x0) / (x1 - x0) : (v - x0) / (x1 - x0)) * pw; P.push(`<line x1="${X}" x2="${X}" y1="${m.t}" y2="${m.t + ph}" stroke="${C.line}" stroke-width=".7"/><text x="${X}" y="${m.t + ph + 15}" font-size="11" text-anchor="middle" fill="${C.muted}">${tfmt(v, o.logx)}</text>`); });
    yt.forEach((v) => { const Y = m.t + (1 - (v - y0) / (y1 - y0)) * ph; P.push(`<line x1="${m.l}" x2="${m.l + pw}" y1="${Y}" y2="${Y}" stroke="${C.line}" stroke-width=".7"/><text x="${m.l - 6}" y="${Y + 4}" font-size="11" text-anchor="end" fill="${C.muted}">${tfmt(v, o.logy)}</text>`); });
    P.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${C.muted}" stroke-width=".8"/>`);
    if (o.xlab) P.push(`<text x="${m.l + pw / 2}" y="${H - 8}" font-size="12" text-anchor="middle" fill="${C.text}">${esc(o.xlab)}</text>`);
    if (o.ylab) P.push(`<text transform="translate(14 ${m.t + ph / 2}) rotate(-90)" font-size="12" text-anchor="middle" fill="${C.text}">${esc(o.ylab)}</text>`);
    P.push(`<defs><clipPath id="cp${W}x${H}"><rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}"/></clipPath></defs><g clip-path="url(#cp${W}x${H})">`);
    (o.bands || []).forEach((b) => P.push(`<rect x="${Math.min(sx(b.x0), sx(b.x1))}" y="${m.t}" width="${Math.abs(sx(b.x1) - sx(b.x0))}" height="${ph}" fill="${b.color || C.line}" opacity="${b.op || 0.35}"/>`));
    o.series.forEach((s, si) => {
      const col = s.color || Kit.PAL[si % Kit.PAL.length];
      const pts = []; s.x.forEach((x, i) => { const X = sx(x), Y = sy(s.y[i]); if (Number.isFinite(X) && Number.isFinite(Y)) pts.push([X, Y, i]); });
      if (s.type === 'bar') {
        const bw = s.bw ? Math.abs(sx(s.x[0] + s.bw) - sx(s.x[0])) : Math.max(2, (pw / Math.max(1, pts.length)) * 0.7);
        const base = sy(o.logy ? Math.pow(10, y0) : Math.max(y0, 0));
        pts.forEach(([X, Y]) => P.push(`<rect x="${X - bw / 2}" y="${Math.min(Y, base)}" width="${bw}" height="${Math.abs(base - Y)}" fill="${col}" opacity=".85"/>`));
      } else if (s.type === 'scatter') {
        const r = s.size || 3.2;
        pts.forEach(([X, Y, i]) => P.push(`<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${r}" fill="${s.hollow ? 'none' : col}" stroke="${col}" stroke-width="1.2" opacity="${s.op || 0.9}"/>`));
      } else {
        if (!pts.length) return;
        let d = '';
        if (s.type === 'step') pts.forEach(([X, Y], i) => { d += i ? `H${X.toFixed(1)}V${Y.toFixed(1)}` : `M${X.toFixed(1)} ${Y.toFixed(1)}`; });
        else pts.forEach(([X, Y], i) => { d += (i ? 'L' : 'M') + X.toFixed(1) + ' ' + Y.toFixed(1); });
        if (s.fill) P.push(`<path d="${d}L${pts[pts.length - 1][0].toFixed(1)} ${m.t + ph}L${pts[0][0].toFixed(1)} ${m.t + ph}Z" fill="${col}" opacity="${s.fill}"/>`);
        P.push(`<path d="${d}" fill="none" stroke="${col}" stroke-width="${s.width || 1.6}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round"/>`);
      }
      if (s.err) pts.forEach(([X, Y, i]) => { const e = s.err[i]; if (!Number.isFinite(e) || !e) return; const a = sy(s.y[i] + e), b = sy(s.y[i] - e); P.push(`<path d="M${X} ${a}V${b}M${X - 4} ${a}h8M${X - 4} ${b}h8" stroke="${col}" stroke-width="1.1" fill="none"/>`); });
    });
    (o.vlines || []).forEach((v) => { const X = sx(v.x); P.push(`<line x1="${X}" x2="${X}" y1="${m.t}" y2="${m.t + ph}" stroke="${v.color || C.muted}" stroke-dasharray="${v.dash || '4 3'}" stroke-width="1.1"/>` + (v.label ? `<text x="${X + 4}" y="${m.t + 12}" font-size="10.5" fill="${v.color || C.muted}">${esc(v.label)}</text>` : '')); });
    (o.hlines || []).forEach((v) => { const Y = sy(v.y); P.push(`<line x1="${m.l}" x2="${m.l + pw}" y1="${Y}" y2="${Y}" stroke="${v.color || C.muted}" stroke-dasharray="${v.dash || '4 3'}" stroke-width="1.1"/>` + (v.label ? `<text x="${m.l + 4}" y="${Y - 4}" font-size="10.5" fill="${v.color || C.muted}">${esc(v.label)}</text>` : '')); });
    (o.texts || []).forEach((t) => P.push(`<text x="${sx(t.x)}" y="${sy(t.y) - (t.dy || 6)}" font-size="${t.size || 10.5}" text-anchor="middle" fill="${t.color || C.text}">${esc(t.text)}</text>`));
    P.push('</g>');
    const named = o.series.filter((s) => s.name && !s.nolegend);
    if (o.legend !== false && named.length > 1 || (o.legend === true && named.length)) {
      let ly = m.t + 8; const lx = m.l + pw - 8;
      const lw = Math.min(220, 18 + Math.max(...named.map((s) => s.name.length)) * 6.4);
      P.push(`<rect x="${lx - lw}" y="${m.t + 2}" width="${lw}" height="${named.length * 16 + 8}" rx="5" fill="${C.bg}" opacity=".88" stroke="${C.line}"/>`);
      named.forEach((s) => { const col = s.color || Kit.PAL[o.series.indexOf(s) % Kit.PAL.length]; P.push(`<rect x="${lx - lw + 7}" y="${ly + 1}" width="10" height="10" rx="2" fill="${col}"/><text x="${lx - lw + 22}" y="${ly + 10}" font-size="11" fill="${C.text}">${esc(s.name.slice(0, 30))}</text>`); ly += 16; });
    }
    P.push('</svg>');
    return P.join('');
  };
  /* grouped bar chart. o: {cats:[], groups:[{name, vals:[], lo:[], hi:[], color}], ylab, w, h, hline, log2} */
  Kit.bars = (o) => {
    const W = o.w || 640, H = o.h || 320, m = { l: 62, r: 14, t: 14, b: 58 };
    const C = { text: css('--text'), muted: css('--muted'), line: css('--line'), bg: css('--panel') };
    let vals = []; o.groups.forEach((g) => g.vals.forEach((v, i) => { vals.push(v); if (g.hi && Number.isFinite(g.hi[i])) vals.push(g.hi[i]); if (g.lo && Number.isFinite(g.lo[i])) vals.push(g.lo[i]); }));
    vals = vals.filter(Number.isFinite); let y0 = Math.min(0, ...vals), y1 = Math.max(0, ...vals); if (o.hline != null) { y0 = Math.min(y0, o.hline); y1 = Math.max(y1, o.hline); }
    if (y0 === y1) y1 = y0 + 1; const pad = (y1 - y0) * 0.08; y1 += pad; if (y0 < 0) y0 -= pad;
    const pw = W - m.l - m.r, ph = H - m.t - m.b, sy = (v) => m.t + (1 - (v - y0) / (y1 - y0)) * ph;
    const P = [`<svg xmlns="http://www.w3.org/2000/svg" class="plot" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="max-width:100%;height:auto" font-family="-apple-system,Segoe UI,Roboto,sans-serif"><rect width="${W}" height="${H}" fill="${C.bg}"/>`];
    Kit.ticks(y0, y1, 6).forEach((v) => P.push(`<line x1="${m.l}" x2="${m.l + pw}" y1="${sy(v)}" y2="${sy(v)}" stroke="${C.line}" stroke-width=".7"/><text x="${m.l - 6}" y="${sy(v) + 4}" font-size="11" text-anchor="end" fill="${C.muted}">${tfmt(v)}</text>`));
    const nc = o.cats.length, ng = o.groups.length, cw = pw / Math.max(1, nc), bw = Math.min(46, (cw * 0.78) / ng);
    o.cats.forEach((c, ci) => {
      const cx = m.l + cw * (ci + 0.5);
      P.push(`<text x="${cx}" y="${m.t + ph + 16}" font-size="11.5" text-anchor="middle" fill="${C.text}">${esc(String(c).slice(0, 18))}</text>`);
      o.groups.forEach((g, gi) => {
        const v = g.vals[ci]; if (!Number.isFinite(v)) return;
        const x = cx - (ng * bw) / 2 + gi * bw, col = g.color || Kit.PAL[gi % Kit.PAL.length];
        P.push(`<rect x="${x + 1}" y="${Math.min(sy(v), sy(0))}" width="${bw - 2}" height="${Math.abs(sy(v) - sy(0))}" fill="${col}" opacity=".85" rx="2"><title>${esc(g.name)} · ${esc(c)}: ${Kit.f(v)}</title></rect>`);
        if (g.lo && Number.isFinite(g.lo[ci])) { const X = x + bw / 2, a = sy(g.hi[ci]), b = sy(g.lo[ci]); P.push(`<path d="M${X} ${a}V${b}M${X - 4} ${a}h8M${X - 4} ${b}h8" stroke="${C.text}" stroke-width="1.1" fill="none"/>`); }
        if (g.marks && g.marks[ci]) P.push(`<text x="${x + bw / 2}" y="${Math.min(sy(v), sy(g.hi ? g.hi[ci] : v)) - 4}" font-size="12" text-anchor="middle" fill="${C.text}">${esc(g.marks[ci])}</text>`);
      });
    });
    P.push(`<line x1="${m.l}" x2="${m.l + pw}" y1="${sy(0)}" y2="${sy(0)}" stroke="${C.muted}"/>`);
    if (o.hline != null) P.push(`<line x1="${m.l}" x2="${m.l + pw}" y1="${sy(o.hline)}" y2="${sy(o.hline)}" stroke="${C.muted}" stroke-dasharray="4 3"/>`);
    if (o.ylab) P.push(`<text transform="translate(14 ${m.t + ph / 2}) rotate(-90)" font-size="12" text-anchor="middle" fill="${C.text}">${esc(o.ylab)}</text>`);
    if (ng > 1) { let lx = m.l; o.groups.forEach((g, gi) => { P.push(`<rect x="${lx}" y="${H - 16}" width="10" height="10" rx="2" fill="${g.color || Kit.PAL[gi % Kit.PAL.length]}"/><text x="${lx + 14}" y="${H - 7}" font-size="11" fill="${C.text}">${esc(g.name)}</text>`); lx += 30 + g.name.length * 6.5; }); }
    P.push('</svg>'); return P.join('');
  };
  /* export an inline <svg> element as SVG or PNG */
  Kit.exportSvg = (svg, name) => Kit.download(name + '.svg', new XMLSerializer().serializeToString(svg), 'image/svg+xml');
  Kit.exportPng = (svg, name, scale) => {
    const s = new XMLSerializer().serializeToString(svg), img = new Image();
    const w = +svg.getAttribute('width'), h = +svg.getAttribute('height'), k = scale || 2;
    img.onload = () => { const c = document.createElement('canvas'); c.width = w * k; c.height = h * k; const g = c.getContext('2d'); g.scale(k, k); g.drawImage(img, 0, 0); c.toBlob((b) => Kit.download(name + '.png', b)); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  };

  /* ---------- statistics ---------- */
  Kit.mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  Kit.sd = (a) => { if (a.length < 2) return NaN; const m = Kit.mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1)); };
  Kit.median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
  Kit.quantile = (s, p) => { if (!s.length) return NaN; const i = (s.length - 1) * p, a = Math.floor(i); return s[a] + (s[Math.min(a + 1, s.length - 1)] - s[a]) * (i - a); };
  const gln = (x) => { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (let j = 0; j < 6; j++) s += c[j] / ++y; return -t + Math.log(2.5066282746310005 * s / x); };
  Kit.gammaln = gln;
  const betacf = (a, b, x) => { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d; for (let m = 1; m <= 300; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c; aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-12) break; } return h; };
  Kit.ibeta = (x, a, b) => { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(gln(a + b) - gln(a) - gln(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; };
  Kit.tcdf = (t, df) => { const x = df / (df + t * t), p = 0.5 * Kit.ibeta(x, df / 2, 0.5); return t > 0 ? 1 - p : p; };
  Kit.tp2 = (t, df) => Kit.ibeta(df / (df + t * t), df / 2, 0.5); /* two-sided p */
  Kit.tinv = (p, df) => { let lo = -1e3, hi = 1e3; for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (Kit.tcdf(mid, df) < p) lo = mid; else hi = mid; } return (lo + hi) / 2; };
  Kit.fcdf = (f, d1, d2) => (f <= 0 ? 0 : Kit.ibeta(d1 * f / (d1 * f + d2), d1 / 2, d2 / 2));
  const gser = (a, x) => { let sum = 1 / a, del = sum, ap = a; for (let n = 0; n < 500; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-14) break; } return sum * Math.exp(-x + a * Math.log(x) - gln(a)); };
  const gcf = (a, x) => { let b = x + 1 - a, c = 1e300, d = 1 / b, h = d; for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break; } return Math.exp(-x + a * Math.log(x) - gln(a)) * h; };
  Kit.gammaP = (a, x) => (x <= 0 ? 0 : x < a + 1 ? gser(a, x) : 1 - gcf(a, x));
  Kit.chi2cdf = (x, k) => Kit.gammaP(k / 2, x / 2);
  Kit.ncdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989422804014327 * Math.exp(-z * z / 2), p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; };
  Kit.ninv = (p) => { const a = [-39.69683028665376, 220.9460984245205, -275.928510446969, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416]; const pl = 0.02425; let q, r; if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); } if (p <= 1 - pl) { q = p - 0.5; r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); } q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); };
  /* Welch two-sample t-test */
  Kit.welch = (a, b) => {
    const ma = Kit.mean(a), mb = Kit.mean(b), va = Kit.sd(a) ** 2 / a.length, vb = Kit.sd(b) ** 2 / b.length;
    const t = (ma - mb) / Math.sqrt(va + vb), df = (va + vb) ** 2 / (va * va / (a.length - 1) + vb * vb / (b.length - 1));
    return { t, df, p: Kit.tp2(t, df), diff: ma - mb };
  };
  /* one-way ANOVA */
  Kit.anova1 = (groups) => {
    const all = groups.flat(), gm = Kit.mean(all), k = groups.length, N = all.length;
    let ssb = 0, ssw = 0; groups.forEach((g) => { const m = Kit.mean(g); ssb += g.length * (m - gm) ** 2; g.forEach((v) => (ssw += (v - m) ** 2)); });
    const dfb = k - 1, dfw = N - k, F = (ssb / dfb) / (ssw / dfw);
    return { F, dfb, dfw, p: 1 - Kit.fcdf(F, dfb, dfw), msw: ssw / dfw };
  };

  /* ---------- linear algebra & fitting ---------- */
  Kit.solve = (A, b) => { /* Gaussian elimination with partial pivoting; returns null when singular */
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-300) return null;[M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  };
  Kit.inv = (A) => { const n = A.length, out = A.map(() => new Array(n)); for (let j = 0; j < n; j++) { const e = new Array(n).fill(0); e[j] = 1; const x = Kit.solve(A, e); if (!x) return null; for (let i = 0; i < n; i++) out[i][j] = x[i]; } return out; };
  /* Levenberg–Marquardt. f(x, p) → y. w: optional weights (1/σ²). fixed: boolean per parameter. */
  Kit.lm = (f, p0, X, Y, o) => {
    o = o || {}; const n = X.length, W = o.w || X.map(() => 1), fixed = o.fixed || p0.map(() => false);
    const free = p0.map((_, i) => i).filter((i) => !fixed[i]);
    let p = [...p0], lam = 1e-3;
    const chi = (q) => { let s = 0; for (let i = 0; i < n; i++) { const r = Y[i] - f(X[i], q); s += W[i] * r * r; } return s; };
    let c = chi(p), J;
    const jac = (q) => X.map((x) => { const y0 = f(x, q); return free.map((j) => { const h = Math.abs(q[j]) * 1e-6 + 1e-9, qq = [...q]; qq[j] += h; return (f(x, qq) - y0) / h; }); });
    for (let it = 0; it < (o.iter || 200); it++) {
      J = jac(p); const m = free.length;
      const A = Array.from({ length: m }, () => new Array(m).fill(0)), g = new Array(m).fill(0);
      for (let i = 0; i < n; i++) { const r = Y[i] - f(X[i], p); for (let a = 0; a < m; a++) { g[a] += W[i] * J[i][a] * r; for (let b = 0; b <= a; b++) A[a][b] += W[i] * J[i][a] * J[i][b]; } }
      for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) A[a][b] = A[b][a];
      let improved = false;
      for (let tries = 0; tries < 12; tries++) {
        const Al = A.map((r, i) => r.map((v, j) => (i === j ? v * (1 + lam) : v)));
        const d = Kit.solve(Al, g); if (!d) { lam *= 10; continue; }
        const q = [...p]; free.forEach((j, a) => (q[j] += d[a]));
        if (o.bounds) o.bounds.forEach((bd, j) => { if (bd) q[j] = Kit.clamp(q[j], bd[0], bd[1]); });
        const cq = chi(q);
        if (Number.isFinite(cq) && cq <= c) { const rel = (c - cq) / (c || 1); p = q; c = cq; lam = Math.max(lam / 10, 1e-12); improved = true; if (rel < 1e-10) it = 1e9; break; }
        lam *= 10;
      }
      if (!improved) break;
    }
    J = jac(p); const m = free.length, dof = Math.max(1, n - m);
    const A = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let i = 0; i < n; i++) for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) A[a][b] += W[i] * J[i][a] * J[i][b];
    const cov = Kit.inv(A), s2 = c / dof, se = p.map(() => 0);
    if (cov) free.forEach((j, a) => (se[j] = Math.sqrt(Math.abs(cov[a][a] * (o.w ? 1 : s2)))));
    const my = Kit.mean(Y); let sst = 0; Y.forEach((y) => (sst += (y - my) ** 2));
    let ssr = 0; Y.forEach((y, i) => (ssr += (y - f(X[i], p)) ** 2));
    return { p, se, chi2: c, dof, r2: 1 - ssr / sst, rmse: Math.sqrt(ssr / dof), n };
  };
  /* ordinary least squares y = a + b x */
  Kit.linfit = (x, y) => {
    const n = x.length, mx = Kit.mean(x), my = Kit.mean(y); let sxx = 0, sxy = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); syy += (y[i] - my) ** 2; }
    const b = sxy / sxx, a = my - b * mx, sse = syy - b * sxy, s = Math.sqrt(Math.max(0, sse) / (n - 2));
    return { a, b, r2: sxy * sxy / (sxx * syy), seB: s / Math.sqrt(sxx), seA: s * Math.sqrt(1 / n + mx * mx / sxx), s, n, mx, sxx };
  };
})();
