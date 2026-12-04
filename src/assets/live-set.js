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
  let analyser, freq, time, stream, audio, raf, level = 0, avg = 0, lastHit = 0, punch = 0, lastCut = 0, sinceCut = 0;
  const intensityIn = $('[data-ls-intensity]');
  // Visitor switches for the music-driven effects, remembered on this device.
  const pref = (k, d) => { try { const v = localStorage.getItem('wavgen:live-' + k); return v === null ? d : v === '1'; } catch { return d; } };
  let showBars = pref('bars', true), shake = pref('shake', true);

  // YouTube frames stay invisible until they are actually playing, so its start-up and paused
  // overlays (title, big play button) never cover the visuals.
  function ytWatch(f) {
    f.classList.add('ls-yt'); f.classList.remove('is-playing');
    const hello = () => { try { f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {} };
    f.addEventListener('load', () => { hello(); setTimeout(hello, 700); }, { once: true });
    clearTimeout(f._ytFallback);
    f._ytFallback = setTimeout(() => f.classList.add('is-playing'), 9000);
  }
  addEventListener('message', e => {
    let host = ''; try { host = new URL(e.origin).hostname; } catch {}
    if (!/(^|\.)youtube(-nocookie)?\.com$/.test(host)) return;
    let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    const state = d?.event === 'onStateChange' ? d.info : d?.info?.playerState;
    if (typeof state !== 'number') return;
    const f = [...document.querySelectorAll('iframe.ls-yt')].find(x => x.contentWindow === e.source);
    if (!f) return;
    clearTimeout(f._ytFallback);
    if (state === 1) f.classList.add('is-playing');
    else if (state === 2 || state === 0 || state === 5) f.classList.remove('is-playing');
  });

  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const preload = src => { const i = new Image(); i.src = src; };

  function show(step = 1) {
    // While a YouTube pick fills the stage, previous and next move through the jukebox instead.
    if (bigVideo()) { jbPlay(jbCur + step); return; }
    sinceCut = 0;
    idx = (idx + step + pool.length) % pool.length;
    const it = pool[idx];
    const next = layers[1 - front], cur = layers[front];
    next.style.backgroundImage = `url("${it.src}")`;
    // Video clips play muted as visuals (the music comes from the set's own player).
    // Series worlds play their silent atlas clip (the music comes from the set's own player).
    next.innerHTML = !it.video && it.clip && !reduce ? `<video class="ls-clip" src="${it.clip}" muted autoplay loop playsinline disablepictureinpicture aria-hidden="true" tabindex="-1"></video>` : it.video ? `<iframe title="${it.title.replace(/"/g, '&quot;')}" tabindex="-1" allow="autoplay; encrypted-media" src="https://www.youtube-nocookie.com/embed/${it.video}?autoplay=1&mute=1&controls=0&loop=1&playlist=${it.video}&modestbranding=1&playsinline=1&rel=0&iv_load_policy=3&enablejsapi=1&origin=${encodeURIComponent(location.origin)}&start=${10 + Math.floor(Math.random() * 40)}"></iframe>` : '';
    next.querySelectorAll('iframe').forEach(ytWatch);
    setTimeout(() => { if (layers[front] !== cur) cur.innerHTML = ''; }, 1800);
    next.style.setProperty('--a', it.accent);
    next.classList.remove('is-on'); void next.offsetWidth;
    // Alternate the slow push direction so consecutive worlds don't drift the same way.
    next.dataset.move = ['in', 'left', 'out', 'right'][Math.floor(Math.random() * 4)];
    next.classList.add('is-on'); cur.classList.remove('is-on');
    front = 1 - front;
    $('[data-ls-sec]').textContent = { music: 'Music', video: 'Video', art: 'Art', data: 'Data & Tech', clips: 'Video clip' }[it.section];
    $('[data-ls-name]').textContent = it.title;
    $('[data-ls-url]').textContent = it.video ? 'youtube.com/watch?v=' + it.video : 'wavgen.ca' + it.href;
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
    // Video clips hold four times longer than stills so they have time to play.
    const hold = 4 * +barsIn.value * (pool[idx]?.video ? 4 : 1);
    sinceCut++;
    if (playing && sinceCut >= hold && !bigVideo()) show(1);
  }
  const bigVideo = () => stage.classList.contains('has-bigvideo');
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
      cancelAnimationFrame(raf); raf = 0; stream?.getTracks().forEach(t => t.stop()); audio?.close();
      stream = audio = analyser = null; stage.style.setProperty('--level', 0); ctx.clearRect(0, 0, wave.width, wave.height);
      kick();
      return true;
    }
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch { note.hidden = false; note.textContent = 'The microphone wasn’t allowed, so the visuals will keep time with your tempo only.'; return false; }
    note.hidden = true;
    audio = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audio.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.75;
    audio.createMediaStreamSource(stream).connect(analyser);
    cancelAnimationFrame(raf); raf = 0; kick();
    return true;
  }
  // The site music player (assets/live-player.js) drives the stage on its own; the mic wins when on.
  const player = () => window.wavgenLivePlayer;
  function kick() { if (!raf) draw(); }
  function draw() {
    const an = analyser || player()?.analyser;
    if (!an) { raf = 0; stage.style.setProperty('--level', 0); stage.style.setProperty('--punch', 0); ctx.clearRect(0, 0, wave.width, wave.height); return; }
    raf = requestAnimationFrame(draw);
    if (!freq || freq.length !== an.frequencyBinCount) { freq = new Uint8Array(an.frequencyBinCount); time = new Uint8Array(an.fftSize); }
    an.getByteFrequencyData(freq); an.getByteTimeDomainData(time);
    const k = +intensityIn.value || 1;
    let bass = 0; for (let i = 1; i < 24; i++) bass += freq[i];
    let highs = 0; for (let i = 120; i < 400; i++) highs += freq[i];
    const raw = Math.min(1, bass / (23 * 200)), air = Math.min(1, highs / (280 * 140));
    level += (raw - level) * 0.35; avg += (raw - avg) * 0.02;
    const now = performance.now();
    // A hit is a sudden jump in bass energy over its recent average.
    if (raw > avg * 1.45 && raw > 0.3 && now - lastHit > 180) {
      lastHit = now; punch = 1;
      stage.style.setProperty('--sx', ((Math.random() - .5) * 2).toFixed(2));
      stage.style.setProperty('--sy', ((Math.random() - .5) * 2).toFixed(2));
      if (!reduce && shake) { const f = $('[data-ls-flash]'); f.classList.remove('hit'); void f.offsetWidth; f.classList.add('hit'); }
      // Big drops cut straight to the next world (at most every 1.2 s).
      if (btn('drops').getAttribute('aria-pressed') === 'true' && playing && raw > avg * 1.9 && now - lastCut > 1200 && !pool[idx]?.video && !bigVideo()) { lastCut = now; show(1); }
    }
    punch *= 0.86;
    const p = reduce || !shake ? 0 : punch;
    stage.style.setProperty('--level', level.toFixed(3));
    stage.style.setProperty('--punch', p.toFixed(3));
    stage.style.setProperty('--air', air.toFixed(3));
    stage.style.setProperty('--k', k);
    if (!showBars) { if (wave.width) wave.width = 0; return; }
    const w = wave.width = stage.clientWidth * devicePixelRatio, h = wave.height = stage.clientHeight * devicePixelRatio;
    const accent = getComputedStyle(layers[front]).getPropertyValue('--a').trim() || '#FEDD00';
    ctx.clearRect(0, 0, w, h);
    // Spectrum bars rising from the floor.
    const bars = 64, bw = w / bars;
    ctx.globalAlpha = 0.35 + 0.4 * level; ctx.fillStyle = accent; ctx.shadowColor = accent; ctx.shadowBlur = 20 * devicePixelRatio * level;
    for (let i = 0; i < bars; i++) {
      const v = freq[Math.floor(Math.pow(i / bars, 1.7) * 380) + 1] / 255;
      const bh = v * v * h * 0.32 * Math.min(1.6, k);
      ctx.fillRect(i * bw + bw * 0.15, h - bh, bw * 0.7, bh);
    }
    ctx.globalAlpha = 1;
  }

  // Toggles (buttons and keys share these).
  const btn = k => document.querySelector(`[data-ls-toggle="${k}"]`);
  const actions = {
    play() { playing = !playing; btn('play').setAttribute('aria-pressed', String(!playing)); btn('play').firstChild.textContent = playing ? 'Pause ' : 'Resume '; },
    async mic() { const want = btn('mic').getAttribute('aria-pressed') !== 'true'; const ok = await mic(want); btn('mic').setAttribute('aria-pressed', String(want && ok)); },
    third() { const on = third.hidden; third.hidden = !on; btn('third').setAttribute('aria-pressed', String(on)); },
    black() { const on = stage.classList.toggle('is-black'); btn('black').setAttribute('aria-pressed', String(on)); },
    drops() { const on = btn('drops').getAttribute('aria-pressed') !== 'true'; btn('drops').setAttribute('aria-pressed', String(on)); },
    music() {
      if (player()) { closeDock(); player().toggle(); return; }
      const dock = $('[data-ls-dock]'), f = dock.querySelector('iframe');
      const on = dock.hidden; dock.hidden = !on;
      if (on && !f.src) jbPlay(jbCur < 0 ? 0 : jbCur);
      if (!on) { f.removeAttribute('src'); jbMark(); }
      btn('music').setAttribute('aria-pressed', String(on));
      jbStage();
    },
    // Tuck the music player out of sight; it keeps playing (the frame stays loaded where it is).
    tuck() { const on = !stage.classList.contains('is-tuck'); stage.classList.toggle('is-tuck', on); btn('tuck').setAttribute('aria-pressed', String(on)); try { localStorage.setItem('wavgen:live-tuck', on ? '1' : ''); } catch {} },
    bars() { showBars = !showBars; btn('bars').setAttribute('aria-pressed', String(showBars)); if (!showBars) ctx.clearRect(0, 0, wave.width, wave.height); try { localStorage.setItem('wavgen:live-bars', showBars ? '1' : '0'); } catch {} },
    shake() { shake = !shake; btn('shake').setAttribute('aria-pressed', String(shake)); stage.classList.toggle('no-shake', !shake); try { localStorage.setItem('wavgen:live-shake', shake ? '1' : '0'); } catch {} },
    bigvideo() { const on = btn('bigvideo').getAttribute('aria-pressed') !== 'true'; btn('bigvideo').setAttribute('aria-pressed', String(on)); jbStage(); },
  };

  // Jukebox: every Bandcamp track, SoundCloud track and YouTube upload, played in the stage's dock
  // (the same frame keeps playing while you browse the site).
  const jb = JSON.parse(document.getElementById('ls-jukebox')?.textContent || '[]');
  const jbList = $('[data-jb-list]'), jbNow = $('[data-jb-now]');
  let jbTab = 'bandcamp', jbCur = -1;
  const jbName = { bandcamp: 'Bandcamp', soundcloud: 'SoundCloud', youtube: 'YouTube' };
  function jbRender() {
    jbList.innerHTML = '';
    let group = null;
    jb.forEach((it, i) => {
      if (it.kind !== jbTab) return;
      if (it.kind === 'bandcamp' && it.group !== group) {
        group = it.group;
        const h = document.createElement('li'); h.className = 'ls-jb__group'; h.textContent = group; jbList.append(h);
      }
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.jbI = i; b.textContent = b.title = it.title;
      b.addEventListener('click', () => jbPlay(i));
      li.append(b); jbList.append(li);
    });
    jbMark();
  }
  function jbMark() {
    const playingNow = !$('[data-ls-dock]').hidden, pc = player()?.current;
    jbList.querySelectorAll('[data-jb-i]').forEach(b => {
      const it = jb[+b.dataset.jbI];
      const on = pc && it.kind === 'bandcamp' ? it.title === pc.title && it.group === pc.release : playingNow && +b.dataset.jbI === jbCur;
      b.setAttribute('aria-current', String(!!on));
    });
  }
  function closeDock() {
    const dock = $('[data-ls-dock]');
    if (dock.hidden) return;
    dock.hidden = true; dock.querySelector('iframe').removeAttribute('src'); jbMark(); jbStage();
  }
  // Bandcamp picks play from the masters in the site player; anything without a master uses Bandcamp.
  player()?.on(p => {
    btn('music').setAttribute('aria-pressed', String(p.playing || !$('[data-ls-dock]').hidden));
    if (p.playing) { closeDock(); markRunning(); }
    const c = p.current;
    if (c && p.playing) { jbNow.innerHTML = ''; jbNow.append('Now playing: ', Object.assign(document.createElement('strong'), { textContent: c.title }), ` (${c.release}, from the masters) `); jbNow.append(Object.assign(document.createElement('a'), { href: c.page, target: '_blank', rel: 'noopener', textContent: 'Open on Bandcamp ↗' })); }
    jbMark(); kick(); send();
  });
  function jbPlay(i) {
    if (!jb.length) return;
    jbCur = (i + jb.length) % jb.length;
    const it = jb[jbCur], dock = $('[data-ls-dock]'), f = dock.querySelector('iframe');
    if (it.kind === 'bandcamp' && player()?.playTitle(it.title, it.group)) { if (jbTab !== 'bandcamp') { jbTab = 'bandcamp'; jbTabs(); jbRender(); } return; }
    player()?.pause();
    dock.dataset.kind = it.kind;
    f.title = `${it.title} on ${jbName[it.kind]}`;
    if (it.kind === 'youtube') { f.src = it.src + '&controls=0&iv_load_policy=3&playsinline=1&enablejsapi=1&origin=' + encodeURIComponent(location.origin); ytWatch(f); }
    else { f.src = it.src; f.classList.remove('ls-yt', 'is-playing'); clearTimeout(f._ytFallback); }
    dock.hidden = false;
    btn('music').setAttribute('aria-pressed', 'true');
    jbNow.innerHTML = '';
    jbNow.append('Now playing: ', Object.assign(document.createElement('strong'), { textContent: it.title }), ` (${it.kind === 'bandcamp' ? it.group + ', ' : ''}${jbName[it.kind]}) `);
    jbNow.append(Object.assign(document.createElement('a'), { href: it.page, target: '_blank', rel: 'noopener', textContent: `Open on ${jbName[it.kind]} ↗` }));
    if (it.kind !== jbTab) { jbTab = it.kind; jbTabs(); jbRender(); } else jbMark();
    jbStage();
    markRunning();
  }
  // A YouTube pick fills the stage (the same frame, only restyled, so playback never restarts) and the
  // worlds hold behind it; the stage's music reaction still punches the video.
  function jbStage() {
    const dock = $('[data-ls-dock]'), was = bigVideo();
    const big = !dock.hidden && dock.dataset.kind === 'youtube' && btn('bigvideo')?.getAttribute('aria-pressed') === 'true';
    dock.classList.toggle('is-big', big); stage.classList.toggle('has-bigvideo', big);
    if (big) {
      const it = jb[jbCur];
      layers.forEach(l => { l.innerHTML = ''; });
      $('[data-ls-sec]').textContent = 'Now playing'; $('[data-ls-name]').textContent = it.title; $('[data-ls-url]').textContent = it.page.replace('https://www.', '');
      third.style.setProperty('--a', '#ff3b5c'); third.classList.remove('is-in'); void third.offsetWidth; third.classList.add('is-in');
    } else if (was) show(1);
  }
  function jbTabs() { document.querySelectorAll('[data-jb-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.jbTab === jbTab))); }
  document.querySelectorAll('[data-jb-tab]').forEach(b => b.addEventListener('click', () => { jbTab = b.dataset.jbTab; jbTabs(); jbRender(); }));
  $('[data-jb="next"]')?.addEventListener('click', () => jbPlay(jbCur + 1));
  $('[data-jb="prev"]')?.addEventListener('click', () => jbPlay(jbCur - 1));
  $('[data-jb="shuffle"]')?.addEventListener('click', () => jbPlay(Math.floor(Math.random() * jb.length)));
  document.querySelectorAll('[data-jb-count]').forEach(s => { s.textContent = jb.filter(it => it.kind === s.dataset.jbCount).length; });
  if (jbList) jbRender();
  try { if (localStorage.getItem('wavgen:live-tuck')) actions.tuck(); } catch {}
  btn('bars').setAttribute('aria-pressed', String(showBars));
  btn('shake').setAttribute('aria-pressed', String(shake));
  stage.classList.toggle('no-shake', !shake);
  document.querySelectorAll('[data-ls-toggle]').forEach(b => b.addEventListener('click', () => actions[b.dataset.lsToggle]()));

  // iPhone Safari has no Fullscreen API for anything but a <video>, so there (and wherever the real
  // request fails) the stage fills the window instead and a close button takes it back out.
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const canFs = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(stage.requestFullscreen || stage.webkitRequestFullscreen);
  function pseudo(on) {
    stage.classList.toggle('is-pseudo', on);
    stage.classList.toggle('is-full', on);
    document.documentElement.classList.toggle('ls-pseudo', on);
    if (on) { markRunning(); scrollTo(0, 0); }
    else stage.scrollIntoView({ block: 'center' });
  }
  function fullscreen() {
    if (stage.classList.contains('is-pseudo')) pseudo(false);
    else if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else if (!canFs()) pseudo(true);
    else {
      try {
        const r = (stage.requestFullscreen || stage.webkitRequestFullscreen).call(stage);
        if (r && r.catch) r.catch(() => pseudo(true));
      } catch { pseudo(true); }
    }
    stage.focus({ preventScroll: true });
  }
  document.querySelectorAll('[data-ls-go]').forEach(b => b.addEventListener('click', fullscreen));
  // iPhone and iPad: explain the home-screen app, or, when opened from it, note that it is running there.
  const ios = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  if (standalone) document.documentElement.classList.add('ls-app');
  if (ios && !standalone) { const h = $('[data-ls-ios]'); if (h) h.hidden = false; }
  $('[data-ls-exit]')?.addEventListener('click', e => { e.stopPropagation(); fullscreen(); });
  const fsSync = () => stage.classList.toggle('is-full', fsEl() === stage || stage.classList.contains('is-pseudo'));
  document.addEventListener('fullscreenchange', fsSync);
  document.addEventListener('webkitfullscreenchange', fsSync);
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
    if (!stage.contains(document.activeElement) && document.activeElement !== document.body && !fsEl() && !stage.classList.contains('is-pseudo')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && stage.classList.contains('is-pseudo')) { e.preventDefault(); pseudo(false); return; }
    const map = { ' ': 'play', m: 'mic', l: 'third', b: 'black', p: 'music', h: 'tuck', v: 'bars', s: 'shake' };
    if (map[k]) { e.preventDefault(); actions[map[k]](); }
    else if (k === 'arrowright') { e.preventDefault(); show(1); }
    else if (k === 'arrowleft') { e.preventDefault(); show(-1); }
    else if (k === 'f') { e.preventDefault(); fullscreen(); }
    else if (k === 't') { e.preventDefault(); tap(); }
  });

  // Hide the cursor and controls hint after a moment of stillness in full screen.
  let idle;
  const wake = () => { stage.classList.remove('is-idle'); clearTimeout(idle); idle = setTimeout(() => stage.classList.add('is-idle'), 2500); };
  stage.addEventListener('pointermove', wake);
  stage.addEventListener('pointerdown', wake);

  // Keep the set going while you browse: once a set is running (music, mic or full screen), links
  // on this page open in a new tab so this tab keeps playing, and every other wavgen.ca page shows a
  // floating mini stage (assets/live-mini.js) that mirrors the visuals and can drive the set.
  let running = false;
  const markRunning = () => { running = true; send(); };
  document.addEventListener('fullscreenchange', () => { if (fsEl()) markRunning(); });
  ['music', 'mic'].forEach(k => btn(k).addEventListener('click', () => setTimeout(() => { if (btn(k).getAttribute('aria-pressed') === 'true') markRunning(); }, 0)));
  const chan = 'BroadcastChannel' in window ? new BroadcastChannel('wavgen-live') : null;
  function send() {
    if (!chan || !running || idx < 0) return;
    const it = pool[idx];
    chan.postMessage({ type: 'state', src: it.src, title: it.title, href: it.href, section: it.section, accent: it.accent, playing, music: btn('music').getAttribute('aria-pressed') === 'true' || !!player()?.playing, black: stage.classList.contains('is-black'), bpm: +bpmIn.value, at: Date.now() });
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
    if (stage.classList.contains('is-pseudo')) pseudo(false);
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
