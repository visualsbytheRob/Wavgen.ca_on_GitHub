/* Atlas motion: wherever a series image (/images/og/<section>/<slug>.webp or its og-640 thumbnail)
   appears, a silent 10-second clip made from it (src/_data/atlasClips.json, served from R2) plays
   over it while it is on screen. The clip sits in the same box as the image and follows its opacity,
   transform and filter every frame, so slideshow crossfades, Ken Burns pushes and hover effects keep
   working. Off screen, hidden or beyond the playing limit, the still image shows as before.
   Skipped for prefers-reduced-motion and Save-Data. The Live set (live-set.js) plays clips itself. */
(() => {
  const clips = window.wavgenAtlasClips;
  if (!clips || !('IntersectionObserver' in window)) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return;

  const KEY = /\/og(?:-640)?\/(root|music|video|art|data)\/([a-z0-9-]+)\.webp(?:[?#]|$)/i;
  const SKIP = '.ls-stage, [data-no-motion]';
  const small = matchMedia('(max-width: 767px), (pointer: coarse)').matches;
  const MAX = small ? 3 : 6;
  const items = new Map(); // img -> state

  const clipFor = img => {
    const m = KEY.exec(img.currentSrc || img.src || '');
    return m ? clips[`${m[1].toLowerCase()}/${m[2].toLowerCase()}`] : null;
  };

  const io = new IntersectionObserver(entries => {
    for (const e of entries) { const s = items.get(e.target); if (s) { s.seen = e.isIntersecting; s.area = e.intersectionRect.width * e.intersectionRect.height; } }
    schedule();
  }, { rootMargin: '120px 0px', threshold: [0, 0.25, 0.6] });

  function attach(img) {
    if (items.has(img) || img.closest(SKIP)) return;
    const clip = clipFor(img);
    if (!clip) return;
    // Clip the video wherever the image is clipped: a static parent that hides overflow becomes its box.
    const parent = img.parentElement;
    if (!parent) return;
    const ps = getComputedStyle(parent), is = getComputedStyle(img);
    if (ps.position === 'static' && is.position !== 'absolute' && is.position !== 'fixed' && (ps.overflow !== 'visible' || ps.borderRadius !== '0px')) parent.style.position = 'relative';
    const v = document.createElement('video');
    v.className = 'wg-motion';
    v.muted = v.defaultMuted = true; v.loop = true; v.playsInline = true; v.preload = 'none';
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
    v.disablePictureInPicture = true;
    v.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;margin:0;padding:0;border:0;opacity:0;pointer-events:none;background:transparent';
    img.after(v);
    const s = { img, v, clip, seen: false, area: 0, on: false, ready: false, fade: 0 };
    v.addEventListener('playing', () => { s.ready = true; });
    v.addEventListener('error', () => detach(img));
    items.set(img, s);
    io.observe(img);
  }

  function detach(img) {
    const s = items.get(img);
    if (!s) return;
    io.unobserve(img); s.v.pause(); s.v.removeAttribute('src'); s.v.load(); s.v.remove(); items.delete(img);
  }

  const visibleOpacity = el => {
    let o = 1;
    for (let n = el; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden') return 0; o *= +cs.opacity; if (o < 0.02) return 0; }
    return o;
  };

  // Pick which clips play: on screen, actually visible, largest first, up to MAX at once.
  let pending = 0;
  function schedule() { if (!pending) pending = setTimeout(choose, 120); }
  function choose() {
    pending = 0;
    if (document.hidden) { for (const s of items.values()) stop(s); return; }
    const want = [...items.values()]
      .filter(s => s.seen && s.img.isConnected && visibleOpacity(s.img) > 0.04)
      .sort((a, b) => b.area - a.area).slice(0, MAX);
    for (const s of items.values()) if (!want.includes(s)) stop(s);
    for (const s of want) start(s);
    if (want.length) loop();
  }
  function start(s) {
    if (s.on) return;
    s.on = true;
    if (!s.v.src) { s.v.poster = ''; s.v.src = s.clip.mp4; }
    s.v.play().catch(() => { s.on = false; });
  }
  function stop(s) {
    if (!s.on) return;
    s.on = false; s.ready = false; s.fade = 0; s.v.style.opacity = '0'; s.v.pause();
  }

  // Follow the image every frame while anything plays.
  let raf = 0;
  function loop() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame() {
    raf = 0;
    let any = false;
    for (const s of items.values()) {
      if (!s.on) continue;
      any = true;
      const { img, v } = s, cs = getComputedStyle(img), st = v.style;
      if (!img.isConnected || img.offsetParent === null && cs.position !== 'fixed') { stop(s); continue; }
      st.left = img.offsetLeft + 'px'; st.top = img.offsetTop + 'px';
      st.width = img.offsetWidth + 'px'; st.height = img.offsetHeight + 'px';
      st.objectFit = cs.objectFit === 'fill' ? 'cover' : cs.objectFit; st.objectPosition = cs.objectPosition;
      st.borderRadius = cs.borderRadius; st.transform = cs.transform; st.transformOrigin = cs.transformOrigin;
      st.filter = cs.filter; st.zIndex = cs.zIndex; st.mixBlendMode = cs.mixBlendMode;
      if (s.ready) s.fade = Math.min(1, s.fade + 0.06);
      st.opacity = String(+cs.opacity * s.fade);
    }
    if (any) loop();
  }

  function scan(root) {
    if (root.tagName === 'IMG') attach(root);
    else root.querySelectorAll?.('img').forEach(attach);
  }
  function init() {
    scan(document.body);
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'attributes') { const img = m.target; if (items.has(img) && items.get(img).clip !== clipFor(img)) detach(img); attach(img); schedule(); }
        else { m.addedNodes.forEach(n => n.nodeType === 1 && scan(n)); m.removedNodes.forEach(n => { if (n.nodeType === 1) for (const img of [...items.keys()]) if (!img.isConnected) detach(img); }); }
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'srcset'] });
    // Slideshows fade images in and out without moving them, so re-check which ones are showing.
    setInterval(schedule, 1000);
    document.addEventListener('visibilitychange', schedule);
    addEventListener('load', schedule);
    schedule();
  }
  // Start after the page's own slideshow scripts have shuffled and wired their images.
  const go = () => setTimeout(init, 300);
  if (document.readyState !== 'loading') go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
})();
