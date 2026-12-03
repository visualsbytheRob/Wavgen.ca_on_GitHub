/* Floating mini stage on every page while a Live set is running in another tab (see live-set.js).
   It mirrors the set's current world over a BroadcastChannel and can step, pause or black out the set. */
(() => {
  if (!('BroadcastChannel' in window) || location.pathname === '/live/' || window.top !== window) return;
  const chan = new BroadcastChannel('wavgen-live');
  const HIDE = 'wavgen:live-mini-hidden';
  let box, last = 0, current = '', timer;

  function build() {
    const css = document.createElement('style');
    css.textContent = `
.wg-lm{position:fixed;right:1rem;bottom:1rem;z-index:9000;width:min(340px,calc(100vw - 2rem));overflow:hidden;border:1px solid var(--a,#FEDD00);border-radius:14px;background:#07040f;color:#fff;box-shadow:0 18px 50px rgba(0,0,0,.6);font-family:inherit;animation:wg-lm-in .35s ease-out}
@keyframes wg-lm-in{from{opacity:0;transform:translateY(12px)}}
.wg-lm.is-min .wg-lm__stage{display:none}
.wg-lm__stage{position:relative;display:block;aspect-ratio:16/9;overflow:hidden;background:#000}
.wg-lm__img{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;opacity:0;transition:opacity 1.2s ease;animation:wg-lm-push 14s linear infinite alternate}
.wg-lm__img.is-on{opacity:1}
.wg-lm.is-black .wg-lm__img{opacity:0!important}
@keyframes wg-lm-push{from{transform:scale(1)}to{transform:scale(1.1)}}
.wg-lm__third{position:absolute;left:.6rem;bottom:.55rem;right:.6rem;padding:.3rem .55rem;border-left:3px solid var(--a,#FEDD00);background:linear-gradient(90deg,rgba(6,3,16,.85),rgba(6,3,16,0));font-weight:800;font-size:.95rem;line-height:1.15;text-shadow:0 1px 6px rgba(0,0,0,.8)}
.wg-lm__third small{display:block;color:var(--a,#FEDD00);font-size:.62rem;letter-spacing:.16em;text-transform:uppercase}
.wg-lm__bar{display:flex;align-items:center;gap:.25rem;padding:.4rem .5rem}
.wg-lm__live{display:inline-flex;align-items:center;gap:.35rem;margin-right:auto;color:#FEDD00;font-size:.75rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;text-decoration:none}
.wg-lm__live i{width:.45rem;height:.45rem;border-radius:50%;background:#ff3b5c;animation:wg-lm-dot 1.6s ease-in-out infinite}
@keyframes wg-lm-dot{50%{opacity:.3}}
.wg-lm__bar button{display:grid;place-items:center;width:2rem;height:2rem;border:1px solid rgba(255,255,255,.15);border-radius:8px;background:rgba(255,255,255,.04);color:#fff;font-size:.85rem;cursor:pointer}
.wg-lm__bar button:hover,.wg-lm__bar button:focus-visible{border-color:#FEDD00;color:#FEDD00}
.wg-lm__bar button[aria-pressed="true"]{background:#FEDD00;color:#1a0b3d}
@media (prefers-reduced-motion:reduce){.wg-lm__img{animation:none}.wg-lm{animation:none}}`;
    document.head.append(css);
    box = document.createElement('aside');
    box.className = 'wg-lm';
    box.setAttribute('aria-label', 'Live set playing in another tab');
    box.innerHTML = `<a class="wg-lm__stage" href="/live/" target="wavgen-live" title="Back to the live set"><img class="wg-lm__img" alt=""><img class="wg-lm__img" alt=""><span class="wg-lm__third" aria-live="polite"><small></small><span></span></span></a>
<div class="wg-lm__bar"><a class="wg-lm__live" href="/live/" target="wavgen-live"><i aria-hidden="true"></i>Live set</a>
<button type="button" data-c="prev" aria-label="Previous world">◀</button>
<button type="button" data-c="play" aria-label="Pause the set" aria-pressed="false">❚❚</button>
<button type="button" data-c="next" aria-label="Next world">▶</button>
<button type="button" data-c="black" aria-label="Blackout" aria-pressed="false">●</button>
<button type="button" data-c="min" aria-label="Minimise" aria-pressed="false">–</button>
<button type="button" data-c="hide" aria-label="Hide on this page">×</button></div>`;
    box.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => {
      const c = b.dataset.c;
      if (c === 'min') { const on = box.classList.toggle('is-min'); b.setAttribute('aria-pressed', String(on)); return; }
      if (c === 'hide') { try { sessionStorage.setItem(HIDE, '1'); } catch {} box.remove(); box = null; return; }
      chan.postMessage({ type: 'cmd', cmd: c });
    }));
    document.body.append(box);
  }

  function render(m) {
    if (!box) build();
    box.style.setProperty('--a', m.accent);
    box.classList.toggle('is-black', !!m.black);
    box.querySelector('[data-c="play"]').setAttribute('aria-pressed', String(!m.playing));
    box.querySelector('[data-c="black"]').setAttribute('aria-pressed', String(!!m.black));
    if (m.src !== current) {
      current = m.src;
      const imgs = box.querySelectorAll('.wg-lm__img');
      const next = [...imgs].find(i => !i.classList.contains('is-on')) || imgs[0];
      next.onload = () => { imgs.forEach(i => i.classList.toggle('is-on', i === next)); };
      next.src = m.src;
      box.querySelector('.wg-lm__third small').textContent = { music: 'Music', video: 'Video', art: 'Art', data: 'Data & Tech' }[m.section] || '';
      box.querySelector('.wg-lm__third span').textContent = m.title;
    }
  }

  chan.addEventListener('message', e => {
    const m = e.data || {};
    if (m.type === 'end') { box?.remove(); box = null; current = ''; return; }
    if (m.type !== 'state') return;
    try { if (sessionStorage.getItem(HIDE)) return; } catch {}
    last = Date.now();
    render(m);
  });
  // The set tab sends a heartbeat; if it stops (tab closed or crashed), take the mini stage down.
  timer = setInterval(() => { if (box && Date.now() - last > 5000) { box.remove(); box = null; current = ''; } }, 2000);
  chan.postMessage({ type: 'hello' });
})();
