/* Site search palette: Ctrl/Cmd+K, "/", or any [data-cmdk-open] button. Searches every page, album,
   track, video and learning path (/js/search-index.json, built by src/js/search-index.njk) plus a few
   actions. Music and video results play in the on-site player (media-lightbox.js). */
(() => {
  const RECENT = 'wavgen:recent';
  const KIND = { action: 'Actions', recent: 'Recent', page: 'Pages', path: 'Learning paths', music: 'Music', video: 'Videos' };
  const ORDER = ['action', 'recent', 'path', 'page', 'music', 'video'];
  const ICON = { page: '◆', path: '➜', music: '♪', video: '▶', action: '✦', recent: '↺' };
  let index = null, loading = null, items = [], active = 0, opener = null;

  const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT)) || []; } catch { return []; } };
  // Remember this page as a recent visit (not the home page).
  if (location.pathname !== '/') {
    try { localStorage.setItem(RECENT, JSON.stringify([location.pathname, ...readRecent().filter(u => u !== location.pathname)].slice(0, 6))); } catch {}
  }

  function load() {
    loading ||= fetch('/js/search-index.json').then(r => r.json()).then(list => {
      const byHref = new Map();
      for (const it of list) if (!byHref.has(it.href) || it.kind !== 'page') byHref.set(it.href, it);
      index = [...byHref.values()].map(it => ({ ...it, hay: norm([it.title, it.keys, it.sub, it.section].join(' ')), t: norm(it.title) }));
      return index;
    }).catch(() => (index = []));
    return loading;
  }
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  function actions(q) {
    const list = [
      { kind: 'action', title: 'Open the Atlas', sub: 'Every world as one zoomable map', href: '/atlas/' },
      { kind: 'action', title: 'Follow a learning path', sub: 'Guided routes through the worlds', href: '/paths/' },
      { kind: 'action', title: 'Surprise me', sub: 'Jump to a random world', run: () => { const w = index.filter(i => i.kind === 'page' && i.href.split('/').length > 3); location.href = w[Math.floor(Math.random() * w.length)].href; } },
      { kind: 'action', title: 'Book a project', sub: 'Live visuals, mapping, music, art, workshops', href: '/bookings/' },
      { kind: 'action', title: 'Join the mailing list', sub: 'New music and worlds by email', run: () => { const f = document.getElementById('wg-news-email'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } else location.href = '/#wg-news-title'; } },
      { kind: 'action', title: 'Live set mode', sub: 'Full-screen visuals on the beat, for a projector or stream', href: '/live/' },
      { kind: 'action', title: 'Listen mode', sub: 'Play the latest album and let the home page react', href: '/#listen' },
    ];
    const music = index.find(i => i.kind === 'music');
    if (music) list.push({ kind: 'action', title: `Play “${music.title}”`, sub: 'Latest album, in the on-site player', href: music.href, play: true });
    if (q) list.push({ kind: 'action', title: `Search the store for “${q}”`, sub: 'wavgen.myshopify.com', href: 'https://wavgen.myshopify.com/search?q=' + encodeURIComponent(q) });
    return q ? list.filter(a => a.title.startsWith('Search the store') || norm(a.title + ' ' + a.sub).includes(norm(q))) : list;
  }

  function score(it, words) {
    let s = 0;
    for (const w of words) {
      if (!it.hay.includes(w)) return -1;
      if (it.t.startsWith(w)) s += 12; else if (new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(it.t)) s += 8; else if (it.t.includes(w)) s += 5; else s += 1;
    }
    return s + (it.kind === 'path' ? 2 : 0) - it.title.length / 200;
  }

  function search(q) {
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) {
      const recent = readRecent().map(u => index.find(i => i.href === u)).filter(Boolean).map(i => ({ ...i, kind: 'recent', base: i.kind }));
      return [...actions(''), ...recent.slice(0, 5), ...index.filter(i => i.kind === 'path')];
    }
    const hits = index.map(it => [it, score(it, words)]).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1]).map(([it]) => it);
    const capped = ORDER.flatMap(k => hits.filter(h => h.kind === k).slice(0, k === 'page' ? 8 : 5));
    return [...actions(q).filter(a => !a.title.startsWith('Search the store')), ...capped, ...actions(q).filter(a => a.title.startsWith('Search the store'))];
  }

  function mark(text, q) {
    const span = document.createElement('span');
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) { span.textContent = text; return span; }
    const n = norm(text);
    const hits = new Array(text.length).fill(false);
    for (const w of words) { let i = n.indexOf(w); while (i >= 0) { hits.fill(true, i, i + w.length); i = n.indexOf(w, i + w.length); } }
    let buf = '', on = false;
    const flush = () => { if (!buf) return; const el = on ? document.createElement('mark') : document.createTextNode(buf); if (on) el.textContent = buf; span.append(el); buf = ''; };
    [...text].forEach((ch, i) => { if (hits[i] !== on) { flush(); on = hits[i]; } buf += ch; });
    flush();
    return span;
  }

  // Markup: reuse #cmdk from base.njk if it's there (home.js's hint opens it), otherwise build it.
  function ensure() {
    let d = document.getElementById('cmdk');
    if (!d) {
      d = document.createElement('div');
      d.id = 'cmdk'; d.className = 'hidden';
      document.body.append(d);
    }
    if (d.dataset.ready) return d;
    d.dataset.ready = '1';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Search the site');
    d.classList.add('wg-cmdk');
    d.innerHTML = `<div class="wg-cmdk__backdrop" id="cmdk-backdrop"></div>
<div class="wg-cmdk__panel">
  <div class="wg-cmdk__field"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>
    <input id="cmdk-input" type="text" role="combobox" aria-expanded="true" aria-controls="cmdk-results" aria-autocomplete="list" aria-label="Search the site" placeholder="Search worlds, music, videos, paths…" autocomplete="off" spellcheck="false">
    <kbd>Esc</kbd></div>
  <div id="cmdk-results" class="wg-cmdk__results" role="listbox" aria-label="Results"></div>
  <p class="wg-cmdk__foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Ctrl</kbd><kbd>K</kbd> or <kbd>/</kbd> anywhere</span></p>
</div>`;
    if (!document.querySelector('link[href^="/assets/command-palette.css"]')) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/assets/command-palette.css?v=1'; document.head.append(l);
    }
    const input = d.querySelector('input');
    input.addEventListener('input', () => { active = 0; render(); });
    d.querySelector('.wg-cmdk__backdrop').addEventListener('click', close);
    d.addEventListener('keydown', onKey);
    new MutationObserver(() => { if (!d.classList.contains('hidden') && !d.contains(document.activeElement)) { opener ||= document.activeElement; show(); } }).observe(d, { attributes: true, attributeFilter: ['class'] });
    return d;
  }

  function render() {
    const d = ensure(), input = d.querySelector('input'), box = d.querySelector('#cmdk-results');
    const q = input.value.trim();
    box.replaceChildren();
    if (!index) { box.innerHTML = '<p class="wg-cmdk__empty">Loading…</p>'; return; }
    items = search(q);
    if (!items.length) { box.innerHTML = '<p class="wg-cmdk__empty">Nothing matches that. Try fewer words.</p>'; return; }
    active = Math.min(active, items.length - 1);
    let group = null;
    items.forEach((it, i) => {
      if (it.kind !== group) {
        group = it.kind;
        const h = document.createElement('p'); h.className = 'wg-cmdk__group'; h.textContent = KIND[group]; h.setAttribute('role', 'presentation'); box.append(h);
      }
      const a = document.createElement('a');
      a.id = 'cmdk-opt-' + i; a.className = 'wg-cmdk__item'; a.setAttribute('role', 'option'); a.tabIndex = -1;
      a.href = it.href || '#';
      a.dataset.kind = it.base || it.kind;
      const thumb = document.createElement('span'); thumb.className = 'wg-cmdk__thumb';
      if (it.thumb) { const img = new Image(); img.src = it.thumb; img.alt = ''; img.loading = 'lazy'; thumb.append(img); } else thumb.textContent = ICON[it.base || it.kind];
      const text = document.createElement('span'); text.className = 'wg-cmdk__text';
      const t = mark(it.title, q); t.className = 'wg-cmdk__title';
      const s = document.createElement('span'); s.className = 'wg-cmdk__sub'; s.textContent = it.sub || it.href;
      text.append(t, s);
      const tag = document.createElement('span'); tag.className = 'wg-cmdk__tag';
      const kind = it.base || it.kind;
      tag.textContent = it.play || kind === 'music' || kind === 'video' ? 'Play' : /^https?:/.test(it.href || '') ? 'Open ↗' : 'Go';
      a.append(thumb, text, tag);
      a.addEventListener('mousemove', () => { if (active !== i) { active = i; highlight(); } });
      a.addEventListener('click', e => { e.preventDefault(); choose(i, e); });
      box.append(a);
    });
    highlight();
  }

  function highlight() {
    const d = ensure();
    d.querySelectorAll('.wg-cmdk__item').forEach((el, i) => el.setAttribute('aria-selected', i === active ? 'true' : 'false'));
    const el = d.querySelector('#cmdk-opt-' + active);
    d.querySelector('input').setAttribute('aria-activedescendant', el ? el.id : '');
    el?.scrollIntoView({ block: 'nearest' });
  }

  function choose(i, e) {
    const it = items[i];
    if (!it) return;
    const kind = it.base || it.kind;
    if (it.run) { close(); it.run(); return; }
    if ((it.play || kind === 'music' || kind === 'video') && window.wavgenPlayMedia) {
      close(); if (window.wavgenPlayMedia(it.href, it.title)) return;
    }
    if (/^https?:/.test(it.href)) { window.open(it.href, '_blank', 'noopener'); close(); return; }
    if (e && (e.ctrlKey || e.metaKey)) { window.open(it.href, '_blank'); return; }
    location.href = it.href;
    if (it.href.startsWith('/#') && location.pathname === '/') { close(); window.dispatchEvent(new HashChangeEvent('hashchange')); }
  }

  function onKey(e) {
    const d = ensure();
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; highlight(); return;
    }
    if (e.key === 'Enter' && document.activeElement === d.querySelector('input')) { e.preventDefault(); choose(active, e); return; }
    if (e.key === 'Tab') { e.preventDefault(); d.querySelector('input').focus(); }
  }

  function show() {
    const d = ensure(), input = d.querySelector('input');
    document.documentElement.classList.add('wg-cmdk-open');
    render(); input.focus(); input.select();
    if (!index) load().then(render);
  }
  function open() {
    const d = ensure();
    opener = document.activeElement;
    d.classList.remove('hidden');
    show();
  }
  function close() {
    const d = ensure();
    d.classList.add('hidden');
    document.documentElement.classList.remove('wg-cmdk-open');
    const o = opener; opener = null; o?.focus?.();
  }
  const isOpen = () => !ensure().classList.contains('hidden');

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); isOpen() ? close() : open(); return; }
    if (e.key === '/' && !isOpen() && !e.target.closest('input, textarea, select, [contenteditable]')) { e.preventDefault(); open(); }
  });
  document.addEventListener('click', e => { const b = e.target.closest('[data-cmdk-open]'); if (b) { e.preventDefault(); open(); } });
  // Warm the index when the visitor shows intent.
  document.addEventListener('pointerover', e => { if (e.target.closest?.('[data-cmdk-open]')) load(); }, { passive: true });
  const init = () => ensure();
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
  window.wavgenSearch = { open, close };
})();
