/* Live set music player: Rob's own masters (src/_data/liveAudio.json, streamed from R2), shuffled
   across every release with the usual controls. The audio runs through Web Audio so the stage can
   react to the music itself (live-set.js reads `analyser`), no microphone needed. Everywhere else
   on the site the Bandcamp players stay. Exposes window.wavgenLivePlayer. */
(() => {
  const data = document.getElementById('ls-tracks');
  const ui = document.querySelector('[data-pl-ui]');
  if (!data || !ui) return;
  const tracks = JSON.parse(data.textContent);
  if (!tracks.length) return;
  const $ = s => ui.querySelector(s);
  const chip = document.querySelector('[data-pl-chip]');
  const audio = new Audio();
  audio.crossOrigin = 'anonymous';
  audio.preload = 'metadata';
  const listeners = new Set();
  let order = [], pos = -1, shuffleOn = true, ctx = null, analyser = null;

  const store = (k, v) => { try { v === undefined ? (v = localStorage.getItem('wavgen:pl-' + k)) : localStorage.setItem('wavgen:pl-' + k, v); } catch {} return v; };
  function makeOrder(keep) {
    order = tracks.map((_, i) => i);
    if (shuffleOn) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    if (keep != null) { order.splice(order.indexOf(keep), 1); order.unshift(keep); pos = 0; }
  }
  const cur = () => tracks[order[pos]];
  const fmt = s => !isFinite(s) ? '0:00' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // Web Audio graph is built on the first play (it needs a user gesture).
  function graph() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.75;
      ctx.createMediaElementSource(audio).connect(analyser);
      analyser.connect(ctx.destination);
    } catch { analyser = null; }
  }

  function load(i, autoplay = true) {
    pos = (i + order.length) % order.length;
    const t = cur();
    audio.src = t.src;
    render();
    if (autoplay) play();
  }
  function play() {
    if (pos < 0) { makeOrder(); pos = 0; audio.src = cur().src; }
    graph();
    return audio.play().catch(() => {});
  }
  const api = {
    tracks, audio,
    get analyser() { return analyser && !audio.paused ? analyser : null; },
    get playing() { return !audio.paused; },
    get current() { return pos < 0 ? null : cur(); },
    play, pause: () => audio.pause(),
    toggle() { audio.paused ? play() : audio.pause(); },
    next() { load(pos + 1); },
    prev() { if (audio.currentTime > 3) { audio.currentTime = 0; play(); } else load(pos - 1); },
    playTitle(title, release) {
      const i = tracks.findIndex(t => t.title.toLowerCase() === String(title).toLowerCase() && (!release || t.release.toLowerCase() === String(release).toLowerCase()));
      if (i < 0) return false;
      makeOrder(i); load(0); return true;
    },
    on(fn) { listeners.add(fn); },
  };
  window.wavgenLivePlayer = api;

  function render() {
    const t = pos < 0 ? null : cur();
    const playing = !audio.paused;
    ui.classList.toggle('is-playing', playing);
    $('[data-pl-title]').textContent = t ? t.title : 'Your music';
    $('[data-pl-rel]').textContent = t ? `${t.release} · The Waveform Generation` : `${tracks.length} tracks, shuffled`;
    const art = $('[data-pl-art]');
    if (t?.artwork) { art.src = t.artwork; art.hidden = false; } else art.hidden = true;
    $('[data-pl="play"]').textContent = playing ? '❚❚' : '▶';
    $('[data-pl="play"]').setAttribute('aria-label', playing ? 'Pause' : 'Play');
    $('[data-pl="shuffle"]').setAttribute('aria-pressed', String(shuffleOn));
    const bc = $('[data-pl-bandcamp]');
    if (t) { bc.href = t.page; bc.hidden = false; } else bc.hidden = true;
    if (chip) {
      chip.hidden = !t;
      chip.querySelector('[data-pl-chip-title]').textContent = t ? t.title : '';
      chip.querySelector('[data-pl-chip-rel]').textContent = t ? t.release : '';
      chip.querySelector('[data-pl="play"]').textContent = playing ? '❚❚' : '▶';
    }
    if (t && 'mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: 'The Waveform Generation', album: t.release, artwork: t.artwork ? [{ src: t.artwork, sizes: '350x350', type: 'image/jpeg' }] : [] });
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    }
    listeners.forEach(fn => fn(api));
  }
  function progress() {
    const seek = $('[data-pl-seek]');
    if (!seek.matches(':active')) seek.value = audio.duration ? audio.currentTime / audio.duration * 1000 : 0;
    $('[data-pl-time]').textContent = `${fmt(audio.currentTime)} / ${fmt(audio.duration || cur()?.seconds)}`;
  }

  audio.addEventListener('play', render);
  audio.addEventListener('pause', render);
  audio.addEventListener('ended', () => api.next());
  audio.addEventListener('timeupdate', progress);
  audio.addEventListener('loadedmetadata', progress);
  audio.addEventListener('error', () => { if (pos >= 0) setTimeout(() => api.next(), 1500); });

  document.querySelectorAll('[data-pl="play"]').forEach(b => b.addEventListener('click', () => api.toggle()));
  document.querySelectorAll('[data-pl="next"]').forEach(b => b.addEventListener('click', () => api.next()));
  document.querySelectorAll('[data-pl="prev"]').forEach(b => b.addEventListener('click', () => api.prev()));
  $('[data-pl="shuffle"]').addEventListener('click', () => {
    shuffleOn = !shuffleOn; store('shuffle', shuffleOn ? '1' : '0');
    const keep = pos < 0 ? null : order[pos]; makeOrder(keep); if (keep == null) pos = -1; render();
  });
  $('[data-pl-seek]').addEventListener('input', e => { if (audio.duration) audio.currentTime = e.target.value / 1000 * audio.duration; });
  const vol = $('[data-pl-vol]');
  vol.value = +(store('vol') ?? 0.9);
  audio.volume = +vol.value;
  vol.addEventListener('input', () => { audio.volume = +vol.value; audio.muted = false; store('vol', vol.value); render(); });
  $('[data-pl="mute"]').addEventListener('click', e => { audio.muted = !audio.muted; e.currentTarget.setAttribute('aria-pressed', String(audio.muted)); e.currentTarget.textContent = audio.muted ? '🔇' : '🔊'; });
  if ('mediaSession' in navigator) {
    const h = { play: () => play(), pause: () => audio.pause(), nexttrack: () => api.next(), previoustrack: () => api.prev(), seekto: d => { audio.currentTime = d.seekTime; } };
    for (const [k, fn] of Object.entries(h)) { try { navigator.mediaSession.setActionHandler(k, fn); } catch {} }
  }
  shuffleOn = store('shuffle') !== '0';
  makeOrder(); pos = -1;
  render(); progress();
})();
