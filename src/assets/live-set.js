/* /live/: a full-screen visual set. Worlds crossfade every N bars at the chosen tempo; the mic (optional)
   drives a pulse, a waveform and a flash on loud hits. Keys: Space, arrows, F, B, L, M, P, T. */
(() => {
  const stage = document.querySelector('[data-ls-stage]');
  if (!stage) return;
  const all = JSON.parse(document.getElementById('ls-data').textContent);
  const $ = s => document.querySelector(s);
  const layers = [$('[data-ls-a]'), $('[data-ls-b]')];
  const third = $('[data-ls-third]'), wave = $('[data-ls-wave]'), ctx = wave.getContext('2d');
  const bpmIn = $('[data-ls-bpm]'), barsIn = $('[data-ls-bars]'), dots = [...document.querySelectorAll('.ls-beat i')];
  const note = $('[data-ls-note]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let pool = shuffle(all.slice()), idx = -1, front = 0, playing = true, beat = 0, timer = null;
  let analyser, freq, time, stream, audio, raf, level = 0, avg = 0, lastHit = 0;

  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const preload = src => { const i = new Image(); i.src = src; };

  function show(step = 1) {
    idx = (idx + step + pool.length) % pool.length;
    const it = pool[idx];
    const next = layers[1 - front], cur = layers[front];
    next.style.backgroundImage = `url("${it.src}")`;
    next.style.setProperty('--a', it.accent);
    next.classList.remove('is-on'); void next.offsetWidth;
    // Alternate the slow push direction so consecutive worlds don't drift the same way.
    next.dataset.move = ['in', 'left', 'out', 'right'][Math.floor(Math.random() * 4)];
    next.classList.add('is-on'); cur.classList.remove('is-on');
    front = 1 - front;
    $('[data-ls-sec]').textContent = { music: 'Music', video: 'Video', art: 'Art', data: 'Data & Tech' }[it.section];
    $('[data-ls-name]').textContent = it.title;
    $('[data-ls-url]').textContent = 'wavgen.ca' + it.href;
    third.style.setProperty('--a', it.accent);
    third.classList.remove('is-in'); void third.offsetWidth; third.classList.add('is-in');
    preload(pool[(idx + 1) % pool.length].src);
    send();
  }

  const beatMs = () => 60000 / Math.min(220, Math.max(40, +bpmIn.value || 120));
  function tick() {
    dots.forEach((d, i) => d.classList.toggle('on', i === beat % 4));
    stage.style.setProperty('--beat', '1');
    setTimeout(() => stage.style.setProperty('--beat', '0'), 90);
    beat++;
    if (playing && beat % (4 * +barsIn.value) === 0) show(1);
  }
  function restart() { clearInterval(timer); timer = setInterval(tick, beatMs()); }

  // Tap tempo: average the gaps of the last few taps.
  let taps = [];
  function tap() {
    const now = performance.now();
    taps = taps.filter(t => now - t < 2500).concat(now);
    if (taps.length > 1) {
      const gaps = taps.slice(1).map((t, i) => t - taps[i]);
      bpmIn.value = Math.round(60000 / (gaps.reduce((a, b) => a + b) / gaps.length));
      beat = 0; restart();
    }
  }

  // Mic: loudness drives --level (scale/brightness), a waveform and a white flash on sudden hits.
  async function mic(on) {
    if (!on) {
      cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); audio?.close();
      stream = audio = analyser = null; stage.style.setProperty('--level', 0); ctx.clearRect(0, 0, wave.width, wave.height);
      return true;
    }
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch { note.hidden = false; note.textContent = 'The microphone wasn’t allowed, so the visuals will keep time with your tempo only.'; return false; }
    note.hidden = true;
    audio = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audio.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.75;
    audio.createMediaStreamSource(stream).connect(analyser);
    freq = new Uint8Array(analyser.frequencyBinCount); time = new Uint8Array(analyser.fftSize);
    draw();
    return true;
  }
  function draw() {
    raf = requestAnimationFrame(draw);
    analyser.getByteFrequencyData(freq); analyser.getByteTimeDomainData(time);
    let bass = 0; for (let i = 1; i < 24; i++) bass += freq[i];
    const raw = Math.min(1, bass / (23 * 200));
    level += (raw - level) * 0.3; avg += (raw - avg) * 0.02;
    stage.style.setProperty('--level', level.toFixed(3));
    const now = performance.now();
    if (!reduce && raw > avg * 1.6 && raw > 0.35 && now - lastHit > 250) { lastHit = now; const f = $('[data-ls-flash]'); f.classList.remove('hit'); void f.offsetWidth; f.classList.add('hit'); }
    const w = wave.width = stage.clientWidth * devicePixelRatio, h = wave.height = stage.clientHeight * devicePixelRatio;
    const accent = getComputedStyle(layers[front]).getPropertyValue('--a').trim() || '#FEDD00';
    ctx.clearRect(0, 0, w, h); ctx.beginPath();
    for (let i = 0; i < time.length; i += 4) { const x = i / time.length * w, y = h * 0.82 + (time[i] - 128) / 128 * h * 0.12; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.strokeStyle = accent; ctx.lineWidth = 3 * devicePixelRatio; ctx.shadowColor = accent; ctx.shadowBlur = 30 * level * devicePixelRatio; ctx.globalAlpha = 0.85; ctx.stroke();
  }

  // Toggles (buttons and keys share these).
  const btn = k => document.querySelector(`[data-ls-toggle="${k}"]`);
  const actions = {
    play() { playing = !playing; btn('play').setAttribute('aria-pressed', String(!playing)); btn('play').firstChild.textContent = playing ? 'Pause ' : 'Resume '; },
    async mic() { const want = btn('mic').getAttribute('aria-pressed') !== 'true'; const ok = await mic(want); btn('mic').setAttribute('aria-pressed', String(want && ok)); },
    third() { const on = third.hidden; third.hidden = !on; btn('third').setAttribute('aria-pressed', String(on)); },
    black() { const on = stage.classList.toggle('is-black'); btn('black').setAttribute('aria-pressed', String(on)); },
    music() {
      const dock = $('[data-ls-dock]'), f = dock.querySelector('iframe');
      const on = dock.hidden; dock.hidden = !on;
      if (on && !f.src) f.src = f.dataset.src;
      if (!on) f.removeAttribute('src');
      btn('music').setAttribute('aria-pressed', String(on));
    },
  };
  document.querySelectorAll('[data-ls-toggle]').forEach(b => b.addEventListener('click', () => actions[b.dataset.lsToggle]()));

  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else (stage.requestFullscreen || stage.webkitRequestFullscreen)?.call(stage);
    stage.focus();
  }
  document.querySelectorAll('[data-ls-go]').forEach(b => b.addEventListener('click', fullscreen));
  document.addEventListener('fullscreenchange', () => stage.classList.toggle('is-full', document.fullscreenElement === stage));
  stage.addEventListener('dblclick', fullscreen);

  document.querySelectorAll('[data-ls-section]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('[data-ls-section]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    const k = b.dataset.lsSection;
    pool = shuffle(all.filter(i => k === 'all' || i.section === k)); idx = -1; show(1);
  }));
  bpmIn.addEventListener('change', restart);
  barsIn.addEventListener('change', () => { beat = 0; });
  $('[data-ls-tap]').addEventListener('click', tap);

  document.addEventListener('keydown', e => {
    if (e.target.closest('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!stage.contains(document.activeElement) && document.activeElement !== document.body && !document.fullscreenElement) return;
    const k = e.key.toLowerCase();
    const map = { ' ': 'play', m: 'mic', l: 'third', b: 'black', p: 'music' };
    if (map[k]) { e.preventDefault(); actions[map[k]](); }
    else if (k === 'arrowright') { e.preventDefault(); show(1); }
    else if (k === 'arrowleft') { e.preventDefault(); show(-1); }
    else if (k === 'f') { e.preventDefault(); fullscreen(); }
    else if (k === 't') { e.preventDefault(); tap(); }
  });

  // Hide the cursor and controls hint after a moment of stillness in full screen.
  let idle;
  stage.addEventListener('pointermove', () => { stage.classList.remove('is-idle'); clearTimeout(idle); idle = setTimeout(() => stage.classList.add('is-idle'), 2500); });

  // Keep the set going while you browse: once a set is running (music, mic or full screen), links
  // on this page open in a new tab so this tab keeps playing, and every other wavgen.ca page shows a
  // floating mini stage (assets/live-mini.js) that mirrors the visuals and can drive the set.
  let running = false;
  const markRunning = () => { running = true; send(); };
  document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) markRunning(); });
  ['music', 'mic'].forEach(k => btn(k).addEventListener('click', () => setTimeout(() => { if (btn(k).getAttribute('aria-pressed') === 'true') markRunning(); }, 0)));
  const chan = 'BroadcastChannel' in window ? new BroadcastChannel('wavgen-live') : null;
  function send() {
    if (!chan || !running || idx < 0) return;
    const it = pool[idx];
    chan.postMessage({ type: 'state', src: it.src, title: it.title, href: it.href, section: it.section, accent: it.accent, playing, music: btn('music').getAttribute('aria-pressed') === 'true', black: stage.classList.contains('is-black'), bpm: +bpmIn.value, at: Date.now() });
  }
  setInterval(send, 1500);
  window.addEventListener('pagehide', () => chan?.postMessage({ type: 'end' }));
  chan?.addEventListener('message', e => {
    const m = e.data || {};
    if (m.type === 'hello') send();
    if (m.type !== 'cmd') return;
    if (m.cmd === 'next') show(1);
    else if (m.cmd === 'prev') show(-1);
    else if (actions[m.cmd]) { actions[m.cmd](); send(); }
  });
  window.name = 'wavgen-live';

  // Browse without leaving the set: while a set is running, other pages load in a full-window frame
  // in this same tab and the stage shrinks to a floating mini window on top, so the music (whose
  // Bandcamp frame never moves in the DOM) keeps playing. The address bar follows the framed page.
  let shell = null;
  const setTitle = document.title;
  function browse(href) {
    if (document.fullscreenElement) document.exitFullscreen();
    if (!shell) {
      shell = document.createElement('iframe');
      shell.className = 'ls-shell';
      shell.title = 'wavgen.ca';
      shell.addEventListener('load', onFrame);
      document.body.append(shell);
      document.documentElement.classList.add('ls-browsing');
      stage.classList.add('is-docked');
    }
    shell.src = href;
  }
  function backToSet() {
    if (!shell) return;
    shell.remove(); shell = null; seen = '';
    document.documentElement.classList.remove('ls-browsing');
    stage.classList.remove('is-docked');
    document.title = setTitle;
    history.replaceState(null, '', '/live/');
    stage.scrollIntoView({ block: 'center' });
  }
  const hooked = new WeakSet();
  function keepInside(doc, win) {
    if (hooked.has(doc)) return;
    hooked.add(doc);
    doc.addEventListener('click', e => {
      const a = e.target.closest?.('a[href]');
      if (!a || e.defaultPrevented || e.button !== 0 || a.hasAttribute('download')) return;
      const url = new URL(a.href, win.location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === '/live/') { e.preventDefault(); backToSet(); return; }
      if (a.target === '_top' || a.target === '_parent') { e.preventDefault(); shell.contentWindow.location.href = url.href; }
    }, true);
  }
  // Follow the framed page's address and title as soon as it changes (load can wait on many images).
  let seen = '';
  setInterval(() => {
    if (!shell) return;
    try {
      const w = shell.contentWindow, here = w.location.pathname + w.location.search + w.location.hash;
      if (w.location.pathname === '/live/') { backToSet(); return; }
      if (here !== seen && w.location.href !== 'about:blank') { seen = here; history.replaceState({ lsBrowse: true }, '', here); }
      if (w.document.title && document.title !== w.document.title) document.title = w.document.title;
      if (w.document.readyState !== 'loading') keepInside(w.document, w);
    } catch {}
  }, 400);
  function onFrame() {
    let w;
    try { w = shell.contentWindow; void w.location.href; } catch { return; }
    if (w.location.pathname === '/live/') { backToSet(); return; }
    keepInside(w.document, w);
    // World pages embed their standalone world in an iframe whose links target the top window.
    w.document.querySelectorAll('iframe').forEach(f => {
      const hook = () => { try { if (f.contentDocument && f.contentWindow.location.origin === location.origin) keepInside(f.contentDocument, f.contentWindow); } catch {} };
      f.addEventListener('load', hook);
      hook();
    });
  }
  document.querySelectorAll('[data-ls-mini]').forEach(b => b.addEventListener('click', () => {
    const c = b.dataset.lsMini;
    if (c === 'back') backToSet();
    else if (c === 'next') show(1);
    else if (c === 'prev') show(-1);
    else actions[c]();
    syncMini();
  }));
  function syncMini() {
    stage.querySelector('[data-ls-mini="play"]')?.setAttribute('aria-pressed', String(!playing));
    stage.querySelector('[data-ls-mini="black"]')?.setAttribute('aria-pressed', String(stage.classList.contains('is-black')));
  }
  document.addEventListener('click', e => {
    if (!running || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download') || stage.contains(a)) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.pathname === location.pathname) return;
    e.preventDefault();
    browse(url.href);
  }, true);

  show(1); restart();
})();
