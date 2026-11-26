/* LabScale shell: the pieces every LabScale tool shares in its top bar.
   - Tool switcher on the brand (icon + name + chevron) listing all tools and the LabScale home page.
   - Settings popover behind a gear icon: appearance (system / light / dark), reduce motion, the tool's own
     settings and the data the tool keeps in this browser.
   - One appearance setting for all tools (localStorage "labscale.settings"), applied before first paint.
   Load it in <head> after any theme script of the host app: <script src="../kit/shell.js"></script>.
   The newer tools mount it from Kit.init; the older ones are mounted by the adapters below. Global: LabShell. */
(function () {
  'use strict';
  /* inlined into labscale-standalone.html there is no script URL: link the tools on labscale.org instead */
  const me = document.currentScript, SRC = me && me.src, ROOT = SRC ? new URL('..', SRC).href : 'https://labscale.org/';
  if (SRC && !document.querySelector('[data-lsx]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('shell.css', SRC).href; l.dataset.lsx = '1'; document.head.appendChild(l); }

  const TOOLS = [
    { id: 'graphscale', name: 'GraphScale', href: 'app.html', icon: 'graphscale.svg', tag: 'Data analysis and graphing' },
    { id: 'assayscale', name: 'AssayScale', href: 'assayscale/', tag: 'Plate assays and qPCR' },
    { id: 'gelscale', name: 'GelScale', href: 'gelscale/', tag: 'Gels and western blots' },
    { id: 'flowscale', name: 'FlowScale', href: 'flowscale/', tag: 'Flow cytometry' },
    { id: 'spectrascale', name: 'SpectraScale', href: 'spectrascale/', tag: 'Spectra: UV-Vis, IR, Raman, NMR, MS' },
    { id: 'dnascale', name: 'DNAScale', href: 'dnascale/', tag: 'Sequences and Sanger traces' },
    { id: 'qualityscale', name: 'QualityScale', href: 'qualityscale/', tag: 'Sequencing quality control' },
    { id: 'moleculescale', name: 'MoleculeScale', href: 'moleculescale/', tag: '3D molecules, proteins and crystals' },
    { id: 'docscale', name: 'DocScale', href: 'docscale/', tag: 'Lab books, reports and papers' },
    { id: 'calcscale', name: 'CalcScale', href: 'calcscale/', tag: 'Lab calculators' },
  ];
  TOOLS.forEach((t) => { t.url = ROOT + t.href; t.img = SRC ? ROOT + (t.icon || t.href + 'favicon.svg') : ''; });
  const here = (() => { const p = location.pathname; const t = TOOLS.find((x) => x.id !== 'graphscale' && p.includes('/' + x.id + '/')); return t ? t.id : /app\.html$|labscale-standalone/.test(p) ? 'graphscale' : ''; })();

  /* ---------- preferences ---------- */
  const KEY = 'labscale.settings';
  /* per-tool theme keys of the older tools: read once to migrate, then kept in sync because those tools still read them */
  const LEGACY = { graphscale: 'labanalysis.theme', dnascale: 'bw-theme', qualityscale: 'qs-theme', moleculescale: 'ms-theme' };
  const OBSOLETE = { assayscale: 'as-theme', gelscale: 'gs-theme', flowscale: 'fs-theme', spectrascale: 'sp-theme', calcscale: 'cs-theme' };
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } } };
  let prefs = { theme: 'system', motion: 'system' };
  try { const s = JSON.parse(ls.get(KEY) || 'null'); if (s) prefs = Object.assign(prefs, s); else { const old = ls.get(LEGACY[here] || OBSOLETE[here]); if (old === 'light' || old === 'dark') prefs.theme = old; } } catch (e) { }
  if (OBSOLETE[here]) ls.del(OBSOLETE[here]);
  const saveP = () => ls.set(KEY, JSON.stringify(prefs));
  const mqDark = matchMedia('(prefers-color-scheme: dark)'), mqMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const resolved = () => (prefs.theme === 'system' ? (mqDark.matches ? 'dark' : 'light') : prefs.theme);
  const root = document.documentElement;
  function writeLegacy() {
    const k = LEGACY[here]; if (k) { if (prefs.theme === 'system' && here === 'graphscale') ls.del(k); else ls.set(k, resolved()); }
    if (here === 'docscale') { try { const s = JSON.parse(ls.get('ds.settings') || '{}'); s.theme = prefs.theme === 'system' ? 'auto' : prefs.theme; ls.set('ds.settings', JSON.stringify(s)); } catch (e) { } }
  }
  const applyMotion = () => { if (prefs.motion === 'reduce') root.dataset.motion = 'reduce'; else delete root.dataset.motion; };
  root.dataset.theme = resolved(); applyMotion(); writeLegacy();

  /* tell the host app; older apps are switched through their own toggle so their canvases redraw */
  const hooks = [];
  function applyTheme() {
    const t = resolved(); writeLegacy();
    const ad = ADAPT[here];
    if (ad && ad.toggle && root.dataset.theme !== t) { const b = document.querySelector(ad.toggle); if (b) b.click(); }
    if (ad && ad.apply) ad.apply(t);
    root.dataset.theme = t;
    hooks.forEach((f) => { try { f(t); } catch (e) { console.error(e); } });
    window.dispatchEvent(new CustomEvent('labscale:theme', { detail: t }));
  }
  const onSys = () => { if (prefs.theme === 'system') applyTheme(); };
  mqDark.addEventListener ? mqDark.addEventListener('change', onSys) : mqDark.addListener(onSys);
  /* another tab changed the setting */
  addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) { try { prefs = Object.assign(prefs, JSON.parse(e.newValue)); applyTheme(); applyMotion(); } catch (x) { } } });

  /* ---------- small helpers ---------- */
  const el = (h) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstElementChild; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SVG = {
    chev: '<svg class="lsx-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    help: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5M12 17.5h.01"/></svg>',
    sys: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  };

  /* ---------- popovers ---------- */
  let pop = null, popAnchor = null;
  function closePop() { if (pop) { pop.remove(); pop = null; } if (popAnchor) { popAnchor.setAttribute('aria-expanded', 'false'); popAnchor.focus({ preventScroll: true }); popAnchor = null; } }
  function openPop(anchor, node, align) {
    const again = popAnchor === anchor; closePop(); if (again) return;
    document.body.appendChild(node); pop = node; popAnchor = anchor; anchor.setAttribute('aria-expanded', 'true');
    const r = anchor.getBoundingClientRect(), w = node.offsetWidth;
    node.style.top = Math.round(r.bottom + 6) + 'px';
    node.style.left = Math.round(Math.max(8, Math.min(align === 'right' ? r.right - w : r.left, innerWidth - w - 8))) + 'px';
    const f = node.querySelector('[aria-current], a, button, input'); if (f) f.focus({ preventScroll: true });
  }
  document.addEventListener('mousedown', (e) => { if (pop && !pop.contains(e.target) && !(popAnchor && popAnchor.contains(e.target))) closePop(); }, true);
  addEventListener('keydown', (e) => {
    if (!pop) return;
    if (e.key === 'Escape') { e.stopPropagation(); closePop(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const items = [...pop.querySelectorAll('.lsx-app, .lsx-foot a')]; if (!items.length) return; e.preventDefault(); const i = items.indexOf(document.activeElement); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); }
  }, true);
  addEventListener('resize', closePop);

  function appsPop() {
    return el(`<div class="lsx-pop lsx-apps" role="menu" aria-label="LabScale tools"><div class="lsx-h"><h4>LabScale tools</h4></div>
      ${TOOLS.map((t) => `<a class="lsx-app ${t.id === here ? 'cur' : ''}" role="menuitem" href="${t.url}" ${t.id === here ? 'aria-current="page"' : ''}>${t.img ? `<img src="${t.img}" alt="">` : `<i>${t.name[0]}</i>`}<div><b>${t.name}</b><span>${esc(t.tag)}</span></div>${t.id === here ? '<em>Open</em>' : ''}</a>`).join('')}
      <div class="lsx-foot"><a href="${ROOT}index.html">LabScale home</a><a href="${ROOT}imprint.html#imprint">Imprint</a><a href="${ROOT}imprint.html#privacy">Privacy</a></div></div>`);
  }
  function dataKeys(prefixes) { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (prefixes.some((p) => k.startsWith(p))) out.push(k); } } catch (e) { } return out; }
  function settingsPop(o) {
    const name = o.name || (TOOLS.find((t) => t.id === here) || {}).name || 'This tool';
    const keys = dataKeys(o.data || []);
    const n = el(`<div class="lsx-pop lsx-set" role="dialog" aria-label="Settings">
      <div class="lsx-title">Settings<span>all LabScale tools</span></div>
      <div class="lsx-sec"><h4>Appearance</h4><div class="lsx-seg" role="group" aria-label="Appearance">
        <button data-th="system" aria-pressed="${prefs.theme === 'system'}">${SVG.sys}System</button><button data-th="light" aria-pressed="${prefs.theme === 'light'}">${SVG.sun}Light</button><button data-th="dark" aria-pressed="${prefs.theme === 'dark'}">${SVG.moon}Dark</button></div></div>
      <div class="lsx-sec"><h4>Motion</h4><label class="lsx-row"><input type="checkbox" id="lsxMotion" ${prefs.motion === 'reduce' || (prefs.motion === 'system' && mqMotion.matches) ? 'checked' : ''}> Reduce motion</label></div>
      ${o.settings && (!o.settings.when || o.settings.when()) ? `<div class="lsx-sec"><h4>${esc(name)}</h4><button class="lsx-btn" id="lsxApp">${esc(o.settings.label)}</button></div>` : ''}
      <div class="lsx-sec"><h4>Data on this device</h4><p class="lsx-note">${esc(name)} never uploads your files. ${keys.length ? `It keeps ${keys.length} item${keys.length > 1 ? 's' : ''} (settings${o.dataNote ? ', ' + esc(o.dataNote) : ''}) in this browser.` : 'It has nothing stored in this browser.'}</p>
        ${keys.length ? `<button class="lsx-btn danger" id="lsxDel">Delete ${esc(name)} data…</button>` : ''}</div></div>`);
    n.querySelectorAll('[data-th]').forEach((b) => (b.onclick = () => { prefs.theme = b.dataset.th; saveP(); n.querySelectorAll('[data-th]').forEach((x) => x.setAttribute('aria-pressed', x === b)); applyTheme(); }));
    n.querySelector('#lsxMotion').onchange = (e) => { prefs.motion = e.target.checked ? 'reduce' : 'off'; saveP(); applyMotion(); };
    const ab = n.querySelector('#lsxApp'); if (ab) ab.onclick = () => { closePop(); o.settings.run(); };
    const db = n.querySelector('#lsxDel'); if (db) db.onclick = () => { closePop(); confirmDelete(name, keys, o.dataNote); };
    return n;
  }
  function confirmDelete(name, keys, note) {
    const d = el(`<dialog class="lsx-dlg"><h3>Delete ${esc(name)} data?</h3><p>This permanently removes ${keys.length} item${keys.length > 1 ? 's' : ''} that ${esc(name)} saved in this browser${note ? ' (' + esc(note) + ')' : ''}. Files on your computer are not touched. The appearance setting for all tools is kept.</p><div class="lsx-acts"><button class="lsx-btn" value="cancel">Cancel</button><button class="lsx-btn primary danger" value="ok" style="background:var(--lsx-bad);border-color:var(--lsx-bad)">Delete and reload</button></div></dialog>`);
    document.body.appendChild(d);
    d.querySelectorAll('button').forEach((b) => (b.onclick = () => { if (b.value === 'ok') { keys.forEach((k) => ls.del(k)); location.reload(); } d.close(); }));
    d.addEventListener('close', () => d.remove());
    d.showModal(); d.querySelector('button').focus();
  }

  /* ---------- mounting ---------- */
  function mount(o) {
    if (o.onTheme) hooks.push(o.onTheme);
    const brands = [].concat(o.brand || []), bar = o.bar;
    brands.forEach((b) => {
      if (!b || b.dataset.lsx) return; b.dataset.lsx = '1';
      b.classList.add('lsx-brand'); b.setAttribute('role', 'button'); b.tabIndex = 0;
      b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false'); b.title = 'Switch LabScale tool';
      b.insertAdjacentHTML('beforeend', SVG.chev);
      const open = (e) => { e.preventDefault(); e.stopPropagation(); openPop(b, appsPop(), 'left'); };
      b.addEventListener('click', open, true);
      b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') open(e); });
    });
    (o.hide || []).forEach((s) => document.querySelectorAll(s).forEach((x) => x.classList.add('lsx-hidden')));
    if (bar && !bar.querySelector('.lsx-gear')) {
      if (o.help) { const h = el(`<button class="lsx-icon lsx-help" type="button" title="Help and keyboard shortcuts (?)" aria-label="Help and keyboard shortcuts">${SVG.help}</button>`); h.onclick = o.help; bar.appendChild(h); }
      const g = el(`<button class="lsx-icon lsx-gear" type="button" title="Settings" aria-label="Settings" aria-haspopup="dialog" aria-expanded="false">${SVG.gear}</button>`);
      g.onclick = () => openPop(g, settingsPop(o), 'right');
      bar.appendChild(g);
    }
  }

  /* adapters for the tools that predate the kit */
  const ADAPT = {
    graphscale: { brand: '#top .brand', bar: '#top', hide: ['#bSet'], data: ['labanalysis.', 'la_'], dataNote: 'your last project',
      apply: () => { if (typeof window.redrawGraph === 'function') try { window.redrawGraph(); } catch (e) { } },
      settings: { label: 'Workspace and report format…', run: () => { if (typeof window.workspaceDialog === 'function') window.workspaceDialog(); } } },
    dnascale: { brand: '.topbar .brand', bar: '.topbar', toggle: '#btnTheme', hide: ['#btnTheme'], data: ['bw-'] },
    qualityscale: { brand: '.topbar .brand', bar: '.topbar', toggle: '#btnTheme', hide: ['#btnTheme'], data: ['qs-'],
      settings: { label: 'Thresholds and read limit…', run: () => { const t = document.querySelector('[data-t="settings"]'); if (t) t.click(); } } },
    moleculescale: { brand: '.topbar .brand', bar: '.topbar', toggle: '#btnTheme', hide: ['#btnTheme'], data: ['ms-'], dataNote: 'your last structure' },
    docscale: { brand: ['#dtop .brand', '#top .brand'], bar: ['#dtop', '#top'], hide: ['#dTheme', '#bSet'], data: ['ds.'], dataNote: 'all projects',
      /* DocScale keeps its settings in a top-level const ST (shared global scope, not a window property) */
      apply: (t) => { try { if (typeof ST !== 'undefined' && typeof window.applyTheme === 'function') { ST.theme = prefs.theme === 'system' ? 'auto' : prefs.theme; if (typeof window.saveSettings === 'function') window.saveSettings(); window.applyTheme(); } } catch (e) { } root.dataset.theme = t; },
      settings: { label: 'Editor and paper settings…', when: () => { const a = document.getElementById('app'); return a && !a.classList.contains('hide'); }, run: () => { const b = document.getElementById('bSet'); if (b) b.click(); } } },
  };
  function mountAdapter() {
    const ad = ADAPT[here]; if (!ad) return;
    const bars = [].concat(ad.bar).map((s) => document.querySelector(s)).filter(Boolean);
    [].concat(ad.brand).forEach((s, i) => { const b = document.querySelector(s), bar = bars.find((x) => x.contains(b)) || bars[i]; if (b && !b.dataset.lsx) mount({ ...ad, brand: b, bar, onTheme: null }); });
    (ad.hide || []).forEach((s) => document.querySelectorAll(s).forEach((x) => x.classList.add('lsx-hidden')));
  }
  if (ADAPT[here]) {
    const go = () => { mountAdapter(); applyTheme(); new MutationObserver(() => { cancelAnimationFrame(go.r); go.r = requestAnimationFrame(mountAdapter); }).observe(document.body, { childList: true, subtree: true }); };
    if (document.readyState === 'complete') setTimeout(go, 0); else addEventListener('load', () => setTimeout(go, 0));
  }

  window.LabShell = { mount, TOOLS, here, prefs: () => ({ ...prefs }), resolved, setTheme: (t) => { prefs.theme = t; saveP(); applyTheme(); }, root: ROOT };
})();
