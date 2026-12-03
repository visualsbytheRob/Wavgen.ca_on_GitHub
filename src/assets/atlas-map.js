/* /atlas/ pan and zoom: drag, wheel, pinch, buttons, keyboard; focus glides to the focused card. */
(() => {
  const map = document.querySelector('[data-atlas]');
  if (!map) return;
  const plane = map.querySelector('[data-atlas-plane]');
  const clusters = JSON.parse(plane.dataset.clusters);
  const minX = +plane.dataset.minX, minY = +plane.dataset.minY;
  const W = plane.offsetWidth, H = plane.offsetHeight;
  let x = 0, y = 0, k = 1, touched = false;
  const MIN = () => Math.min(map.clientWidth / W, map.clientHeight / H) * 0.6, MAX = 2.4;

  function apply(glide, auto) {
    if (!auto) touched = true;
    plane.classList.toggle('is-gliding', !!glide);
    plane.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
  }
  function clampK(v) { return Math.min(MAX, Math.max(MIN(), v)); }
  function zoomAt(factor, cx, cy, glide) {
    const nk = clampK(k * factor);
    x = cx - (cx - x) * (nk / k); y = cy - (cy - y) * (nk / k); k = nk; apply(glide);
  }
  function frame(left, top, width, height, glide) {
    const pad = 40;
    k = clampK(Math.min((map.clientWidth - pad * 2) / width, (map.clientHeight - pad * 2) / height));
    x = map.clientWidth / 2 - (left + width / 2) * k; y = map.clientHeight / 2 - (top + height / 2) * k; apply(glide);
  }
  const fit = (glide, auto) => { frame(0, 0, W, H, glide); if (auto) touched = false; };
  function zoomToCluster(key) {
    const cards = [...plane.querySelectorAll(`a[data-section="${key}"]`)].map(a => a.parentElement);
    const ls = cards.map(c => c.offsetLeft), ts = cards.map(c => c.offsetTop);
    const rs = cards.map(c => c.offsetLeft + c.offsetWidth), bs = cards.map(c => c.offsetTop + c.offsetHeight);
    const l = Math.min(...ls), t = Math.min(...ts) - 300;
    frame(l, t, Math.max(...rs) - l, Math.max(...bs) - t, true);
  }

  // Drag to pan (a short drag never counts as a click on a card).
  const pointers = new Map();
  let start = null, moved = false, pinch = null;
  map.addEventListener('pointerdown', e => {
    if (e.target.closest('.atlas__controls')) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) { start = { px: e.clientX, py: e.clientY, x, y }; moved = false; }
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k };
    }
  });
  map.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const rect = map.getBoundingClientRect();
    if (pointers.size === 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((pinch.k * d / pinch.d) / k, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
      moved = true; return;
    }
    if (!start) return;
    const dx = e.clientX - start.px, dy = e.clientY - start.py;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    if (!moved) { moved = true; map.classList.add('is-dragging'); map.setPointerCapture(e.pointerId); }
    x = start.x + dx; y = start.y + dy; apply();
  });
  const end = e => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!pointers.size) { start = null; map.classList.remove('is-dragging'); }
  };
  map.addEventListener('pointerup', end);
  map.addEventListener('pointercancel', end);
  map.addEventListener('click', e => { if (moved && e.target.closest('a')) { e.preventDefault(); moved = false; } }, true);

  map.addEventListener('wheel', e => {
    e.preventDefault();
    const rect = map.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - rect.left, e.clientY - rect.top);
  }, { passive: false });

  const centre = () => [map.clientWidth / 2, map.clientHeight / 2];
  document.querySelectorAll('[data-atlas-in]').forEach(b => b.addEventListener('click', () => zoomAt(1.35, ...centre(), true)));
  document.querySelectorAll('[data-atlas-out]').forEach(b => b.addEventListener('click', () => zoomAt(1 / 1.35, ...centre(), true)));
  document.querySelectorAll('[data-atlas-fit]').forEach(b => b.addEventListener('click', () => fit(true)));
  document.querySelectorAll('[data-atlas-zoom]').forEach(b => b.addEventListener('click', () => zoomToCluster(b.dataset.atlasZoom)));

  // Keyboard: focusing a card glides it into view; arrows pan, +/- zoom when the map has focus.
  plane.addEventListener('focusin', e => {
    const li = e.target.closest('.atlas__card');
    if (!li) return;
    map.scrollTop = map.scrollLeft = 0;
    const tk = Math.max(k, 0.9);
    k = clampK(tk);
    x = map.clientWidth / 2 - (li.offsetLeft + li.offsetWidth / 2) * k;
    y = map.clientHeight / 2 - (li.offsetTop + li.offsetHeight / 2) * k;
    apply(true);
  });
  map.addEventListener('keydown', e => {
    const step = 80;
    const keys = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (keys[e.key] && !e.target.closest('a')) { x += keys[e.key][0]; y += keys[e.key][1]; apply(true); e.preventDefault(); }
    if (e.key === '+' || e.key === '=') { zoomAt(1.25, ...centre(), true); e.preventDefault(); }
    if (e.key === '-') { zoomAt(0.8, ...centre(), true); e.preventDefault(); }
  });

  // Start on the whole map, or on a section from #music, #video, #art, #data.
  const hash = location.hash.slice(1);
  if (clusters.some(c => c.key === hash)) { fit(false); requestAnimationFrame(() => zoomToCluster(hash)); }
  else fit(false, true);
  new ResizeObserver(() => { if (!touched) fit(false, true); }).observe(map);
})();
