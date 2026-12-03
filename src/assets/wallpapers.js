/* /wallpapers/: compose desktop and phone wallpapers and share cards from a world's series image, in a canvas. */
(() => {
  const grid = document.querySelector('[data-wp-grid]');
  if (!grid) return;
  const dlg = document.querySelector('[data-wp-dialog]');
  const preview = dlg.querySelector('[data-wp-preview]'), status = dlg.querySelector('[data-wp-status]');
  const dl = dlg.querySelector('[data-wp-download]'), shareBtn = dlg.querySelector('[data-wp-share]'), visit = dlg.querySelector('[data-wp-visit]');
  const SIZES = { desktop: [2560, 1440], phone: [1170, 2532], card: [1200, 630] };
  const cache = new Map();
  let tile = null, format = 'desktop', blob = null, url = null, job = 0;

  // Section filter.
  document.querySelectorAll('[data-wp-filter]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('[data-wp-filter]').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    const k = b.dataset.wpFilter;
    grid.querySelectorAll('.wp-tile').forEach(t => { t.hidden = k !== 'all' && t.dataset.section !== k; });
  }));

  const loadImg = src => {
    if (!cache.has(src)) cache.set(src, new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src; }));
    return cache.get(src);
  };
  const fontReady = document.fonts ? document.fonts.ready : Promise.resolve();

  function rounded(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
  function cover(ctx, img, w, h, blur) {
    const s = Math.max(w / img.width, h / img.height) * (blur ? 1.15 : 1);
    ctx.save();
    if (blur) ctx.filter = `blur(${blur}px) saturate(1.2) brightness(.55)`;
    ctx.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
    ctx.restore();
  }
  function fit(ctx, text, max, size, weight) {
    let s = size;
    do { ctx.font = `${weight} ${s}px Roboto, system-ui, sans-serif`; s -= 2; } while (ctx.measureText(text).width > max && s > 12);
  }
  function framed(ctx, img, x, y, w, accent) {
    const h = w * img.height / img.width, r = Math.round(w * 0.02);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = w * 0.05; ctx.shadowOffsetY = w * 0.015;
    rounded(ctx, x, y, w, h, r); ctx.fillStyle = '#000'; ctx.fill(); ctx.restore();
    ctx.save(); rounded(ctx, x, y, w, h, r); ctx.clip(); ctx.drawImage(img, x, y, w, h); ctx.restore();
    ctx.save(); rounded(ctx, x, y, w, h, r); ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = Math.max(2, w * 0.0015); ctx.stroke(); ctx.restore();
    ctx.fillStyle = accent; ctx.fillRect(x + r, y - Math.max(4, w * 0.004), w * 0.3, Math.max(4, w * 0.004));
    return h;
  }

  async function compose(t, kind) {
    const [W, H] = SIZES[kind];
    const img = await loadImg(t.dataset.full);
    await fontReady;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const accent = t.dataset.accent, title = t.dataset.title, section = t.dataset.sectionName.toUpperCase();
    ctx.fillStyle = '#0b0618'; ctx.fillRect(0, 0, W, H);
    if (kind === 'card') {
      cover(ctx, img, W, H, 0);
      const g = ctx.createLinearGradient(0, H * 0.35, 0, H); g.addColorStop(0, 'rgba(6,3,16,0)'); g.addColorStop(1, 'rgba(6,3,16,.92)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = accent; ctx.fillRect(0, 0, W * 0.36, 8);
      ctx.fillStyle = '#FEDD00'; ctx.font = '800 24px Roboto, system-ui, sans-serif'; ctx.fillText(section + '  ·  WAVGEN.CA', 56, H - 128);
      ctx.fillStyle = '#fff'; fit(ctx, title, W - 112, 64, 800); ctx.fillText(title, 56, H - 60);
    } else if (kind === 'desktop') {
      cover(ctx, img, W, H, 60);
      const w = W * 0.62, h = w * img.height / img.width, x = (W - w) / 2, y = (H - h) / 2 - H * 0.04;
      framed(ctx, img, x, y, w, accent);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff'; fit(ctx, title, W * 0.6, 54, 800); ctx.fillText(title, W / 2, y + h + 104);
      ctx.fillStyle = '#FEDD00'; ctx.font = '700 22px Roboto, system-ui, sans-serif'; ctx.fillText(section + '  ·  THE WAVEFORM GENERATION  ·  WAVGEN.CA', W / 2, y + h + 150);
    } else {
      cover(ctx, img, W, H, 50);
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(6,3,16,.15)'); g.addColorStop(.5, 'rgba(6,3,16,0)'); g.addColorStop(1, 'rgba(6,3,16,.6)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const w = W * 0.86, x = (W - w) / 2, y = H * 0.44;
      const h = framed(ctx, img, x, y, w, accent);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff'; fit(ctx, title, W * 0.84, 72, 800); ctx.fillText(title, W / 2, y + h + 120);
      ctx.fillStyle = '#FEDD00'; ctx.font = '700 30px Roboto, system-ui, sans-serif'; ctx.fillText(section + '  ·  WAVGEN.CA', W / 2, y + h + 180);
    }
    return new Promise(res => c.toBlob(res, 'image/jpeg', 0.92));
  }

  const fileName = () => `wavgen-${(tile.dataset.href.replace(/^\/|\/$/g, '') || 'home').replace(/\//g, '-')}-${format}.jpg`;

  async function render() {
    const my = ++job;
    dlg.querySelectorAll('[data-wp-format]').forEach(b => b.setAttribute('aria-pressed', b.dataset.wpFormat === format ? 'true' : 'false'));
    dlg.dataset.format = format;
    status.hidden = false; status.textContent = 'Making it…'; preview.hidden = true; dl.removeAttribute('href');
    try {
      const b = await compose(tile, format);
      if (my !== job) return;
      if (!b) throw new Error('empty');
      blob = b;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(b);
      preview.src = url; preview.alt = `${tile.dataset.title}, ${format} preview`; preview.hidden = false; status.hidden = true;
      dl.href = url; dl.download = fileName();
    } catch {
      if (my !== job) return;
      status.textContent = 'This image couldn’t be prepared here. Try again on wavgen.ca.';
    }
  }

  function open(t, kind) {
    tile = t; format = kind;
    dlg.querySelector('h2').textContent = t.dataset.title;
    dlg.style.setProperty('--a', t.dataset.accent);
    visit.href = t.dataset.href;
    dlg.showModal();
    render();
  }

  grid.addEventListener('click', e => {
    const b = e.target.closest('[data-wp-make]');
    if (b) open(b.closest('.wp-tile'), b.dataset.wpMake);
  });
  dlg.querySelectorAll('[data-wp-format]').forEach(b => b.addEventListener('click', () => { format = b.dataset.wpFormat; render(); }));
  dlg.querySelector('[data-wp-close]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

  shareBtn.addEventListener('click', async () => {
    const link = new URL(tile.dataset.href, location.origin).href;
    const text = `${tile.dataset.title} on The Waveform Generation`;
    try {
      const file = blob && new File([blob], fileName(), { type: 'image/jpeg' });
      if (file && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: tile.dataset.title, text, url: link }); return; }
      if (navigator.share) { await navigator.share({ title: tile.dataset.title, text, url: link }); return; }
      await navigator.clipboard.writeText(link);
      shareBtn.textContent = 'Link copied ✓'; setTimeout(() => { shareBtn.textContent = 'Share'; }, 2000);
    } catch (err) { if (err?.name !== 'AbortError') { shareBtn.textContent = 'Copy failed'; setTimeout(() => { shareBtn.textContent = 'Share'; }, 2000); } }
  });

  // /wallpapers/#music filters to a section; /wallpapers/#w-music-ableton opens that world.
  const hash = decodeURIComponent(location.hash.slice(1));
  if (hash) {
    const f = document.querySelector(`[data-wp-filter="${CSS.escape(hash)}"]`);
    if (f) f.click();
    const t = document.getElementById(hash);
    if (t?.classList.contains('wp-tile')) { t.scrollIntoView({ block: 'center' }); t.classList.add('is-target'); }
  }
})();
