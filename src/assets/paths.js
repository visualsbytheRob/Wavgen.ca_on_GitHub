/* Learning paths: progress in localStorage, path pages, and a "next world" bar on step pages. */
(() => {
  const KEY = 'wavgen:paths';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
  const state = load();
  const doneOf = slug => new Set(state[slug]?.done || []);
  function setDone(slug, url, value) {
    const done = doneOf(slug);
    value ? done.add(url) : done.delete(url);
    state[slug] = { ...(state[slug] || {}), done: [...done], started: state[slug]?.started || Date.now() };
    state.active = slug;
    save(state);
  }

  // Path list: show progress on each card.
  document.querySelectorAll('[data-path-card]').forEach(card => {
    const n = doneOf(card.dataset.pathCard).size, total = +card.dataset.pathTotal;
    const el = card.querySelector('[data-path-progress]');
    if (n) el.textContent = n >= total ? '★ Complete' : `${n} of ${total} done`;
  });

  // A path page: checkboxes, progress bar, badge.
  const progress = document.querySelector('[data-path]');
  if (progress) {
    const slug = progress.dataset.path, total = +progress.dataset.pathTotal;
    const render = () => {
      const done = doneOf(slug);
      document.querySelectorAll('[data-path-check]').forEach(box => {
        box.checked = done.has(box.dataset.pathCheck);
        box.closest('.path-step').classList.toggle('is-done', box.checked);
      });
      progress.querySelector('[data-path-fill]').style.width = (done.size / total * 100) + '%';
      progress.querySelector('[data-path-text]').textContent = done.size === 0 ? `${total} worlds · not started` : done.size >= total ? `All ${total} worlds done` : `${done.size} of ${total} worlds done`;
      document.querySelector('[data-path-badge]').hidden = done.size < total;
    };
    document.querySelectorAll('[data-path-check]').forEach(box => box.addEventListener('change', () => { setDone(slug, box.dataset.pathCheck, box.checked); render(); }));
    document.querySelectorAll('.path-step a').forEach(a => a.addEventListener('click', () => { state.active = slug; save(state); }));
    render();
    return;
  }

  // Any other page: if it's a step of the path you're on (or arrived with ?path=), show the trail bar.
  const params = new URLSearchParams(location.search);
  const slug = params.get('path') || state.active;
  if (!slug) return;
  fetch('/js/paths-data.json').then(r => r.json()).then(paths => {
    const path = paths.find(p => p.slug === slug);
    if (!path) return;
    const i = path.steps.findIndex(s => s.url === location.pathname);
    if (i < 0) return;
    state.active = slug; save(state);
    const next = path.steps[i + 1];
    const css = document.createElement('style');
    css.textContent = `.wg-trail{position:fixed;left:50%;bottom:1rem;transform:translateX(-50%);z-index:55;display:flex;align-items:center;gap:.75rem;max-width:calc(100vw - 2rem);padding:.55rem .6rem .55rem 1rem;border:1px solid rgba(254,221,0,.4);border-radius:999px;background:rgba(18,10,36,.92);color:#efe9ff;font-size:.85rem;box-shadow:0 14px 40px rgba(0,0,0,.5);backdrop-filter:blur(6px)}
.wg-trail a{color:#fedd00;font-weight:700;text-decoration:none;white-space:nowrap}.wg-trail p{margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wg-trail button{padding:.4rem .85rem;border:0;border-radius:999px;background:#fedd00;color:#1a0b3d;font-weight:800;cursor:pointer;white-space:nowrap}
.wg-trail .wg-trail__x{padding:.2rem .5rem;background:transparent;color:#fff;font-size:1.1rem}`;
    document.head.append(css);
    const bar = document.createElement('aside');
    bar.className = 'wg-trail';
    bar.setAttribute('aria-label', 'Learning path');
    const p = document.createElement('p');
    p.innerHTML = `<a href="/paths/${path.slug}/"></a> · world ${i + 1} of ${path.steps.length}`;
    p.querySelector('a').textContent = path.title;
    const go = document.createElement('button');
    go.type = 'button';
    go.textContent = next ? 'Done · next world →' : 'Done · finish path ★';
    go.addEventListener('click', () => { setDone(path.slug, location.pathname, true); location.href = next ? next.url + '?path=' + path.slug : '/paths/' + path.slug + '/'; });
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'wg-trail__x'; x.setAttribute('aria-label', 'Hide the path bar'); x.textContent = '×';
    x.addEventListener('click', () => { delete state.active; save(state); bar.remove(); });
    bar.append(p, go, x);
    document.body.append(bar);
  }).catch(() => {});
})();
