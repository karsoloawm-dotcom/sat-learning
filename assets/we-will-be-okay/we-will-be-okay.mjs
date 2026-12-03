import { CHAPTERS, createFilm, preloadOpening } from './film.mjs';

// The soundtrack is copyrighted and never committed. It comes from the Sounds slot egg_weokay (Add songs, or sounds/
// next to the page), else the gitignored local copy beside this file, else a silent track of the same length.
const localSoundtrack = new URL('./soundtrack.m4a', import.meta.url).href;
const SOUNDTRACK_SECONDS = 336.104082;
let stylesheet;
let opening;
let activeDialog;

function loadStyles() {
  if (!stylesheet) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./player.css', import.meta.url).href;
    stylesheet = new Promise((resolve, reject) => {
      link.addEventListener('load', resolve, { once: true });
      link.addEventListener('error', () => {
        link.remove();
        stylesheet = undefined;
        reject(new Error('Could not load the music video player styles.'));
      }, { once: true });
      document.head.append(link);
    });
  }
  return stylesheet;
}

function silentTrack(seconds) {
  const rate = 8000, length = Math.ceil(seconds * rate);
  const header = new DataView(new ArrayBuffer(44));
  const text = (at, value) => [...value].forEach((c, i) => header.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); header.setUint32(4, 36 + length, true); text(8, 'WAVEfmt ');
  header.setUint32(16, 16, true); header.setUint16(20, 1, true); header.setUint16(22, 1, true);
  header.setUint32(24, rate, true); header.setUint32(28, rate, true); header.setUint16(32, 1, true); header.setUint16(34, 8, true);
  text(36, 'data'); header.setUint32(40, length, true);
  return URL.createObjectURL(new Blob([header, new Uint8Array(length).fill(128)], { type: 'audio/wav' }));
}

async function soundtracks() {
  const sound = typeof EggSound === 'undefined' ? null : EggSound;
  const list = [];
  try {
    const track = sound?.track('weokay');
    const url = track && await track.p;
    if (url) list.push({ url, volume: track.vol });
  } catch {}
  if (!sound?.hosted) list.push({ url: localSoundtrack });
  list.push({ url: silentTrack(SOUNDTRACK_SECONDS), silent: true });
  return list;
}

function formatTime(seconds) {
  const time = Math.floor(Number.isFinite(seconds) ? seconds : 0);
  return Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0');
}

function holdDayAudio() {
  const sound = typeof EggSound === 'undefined' ? null : EggSound;
  const day = sound?.dayAudio();
  if (!day) return () => {};

  const wasPlaying = !day.paused;
  const wasMuted = day.muted;
  day.pause();
  day.muted = true;
  return () => {
    day.muted = wasMuted;
    if (wasPlaying && sound.dayAudio() === day) day.play().catch(() => {});
  };
}

function showPlayer(onClose) {
  const previousFocus = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'wwbo-film';
  dialog.setAttribute('aria-labelledby', 'wwbo-film-title');
  dialog.innerHTML = `
    <div class="wwbo-stage" tabindex="-1">
      <canvas aria-hidden="true"></canvas>
    </div>
    <header class="wwbo-top wwbo-chrome">
      <div>
        <h2 id="wwbo-film-title">We will be okay</h2>
        <p>RADWIMPS · Daijoubu</p>
      </div>
      <button class="wwbo-icon wwbo-close" type="button" aria-label="Close film" title="Close film (Esc)" autofocus></button>
    </header>
    <p class="wwbo-note" role="status" hidden>Soundtrack missing. Add <b>we-will-be-okay.m4a</b> under <b>Sounds → Add songs</b>.</p>
    <div class="wwbo-center">
      <p class="wwbo-status" role="status"></p>
      <button class="wwbo-cta" type="button" hidden>
        <span class="wwbo-icon wwbo-play" aria-hidden="true"></span>
        <span class="wwbo-cta-text">Play film</span>
      </button>
    </div>
    <div class="wwbo-bottom wwbo-chrome" role="group" aria-label="Playback controls">
      <div class="wwbo-scrub">
        <input class="wwbo-seek" type="range" min="0" max="1" step="any" value="0" aria-label="Seek through film" disabled>
        <div class="wwbo-chapters" role="group" aria-label="Film chapters"></div>
      </div>
      <div class="wwbo-transport">
        <button class="wwbo-icon wwbo-play wwbo-toggle" type="button" aria-label="Play" title="Play (Space)" disabled></button>
        <button class="wwbo-icon wwbo-audio" type="button" aria-label="Mute" title="Mute (M)" aria-pressed="false">
          <span aria-hidden="true"></span>
        </button>
        <div class="wwbo-clock" aria-hidden="true">0:00 / 0:00</div>
        <div class="wwbo-chapter" aria-hidden="true"></div>
        <button class="wwbo-swap" type="button" hidden title="Swap the rain and the sun (or move the pointer across the film)">⇄ Swap weather</button>
        <button class="wwbo-swap wwbo-explore" type="button">Explore the rooftop</button>
        <select class="wwbo-quality" aria-label="Film rendering quality" title="Film rendering quality">
          <option value="auto">Auto</option>
          <option value="4k">4K Ultra</option>
        </select>
      </div>
    </div>
  `;

  const get = selector => dialog.querySelector(selector);
  const stage = get('.wwbo-stage');
  const canvas = get('canvas');
  const closeButton = get('.wwbo-close');
  const toggleButton = get('.wwbo-toggle');
  const muteButton = get('.wwbo-audio');
  const centerButton = get('.wwbo-cta');
  const centerButtonText = get('.wwbo-cta-text');
  const status = get('.wwbo-status');
  const note = get('.wwbo-note');
  const seek = get('.wwbo-seek');
  const chapterList = get('.wwbo-chapters');
  const chapterName = get('.wwbo-chapter');
  const clock = get('.wwbo-clock');
  const quality = get('.wwbo-quality');
  const swapButton = get('.wwbo-swap');
  const audio = new Audio();
  audio.preload = 'auto';

  let film;
  let restoreDay;
  let resizeObserver;
  let frameRequest = 0;
  let chromeTimer;
  let lastFrameTime = -1;
  let lastClock = '';
  let lastChapter = '';
  let lastDuration;
  let visReady = false;
  let closed = false;
  let sources = [];
  let sourceIndex = 0;

  function useSource(index) {
    sourceIndex = index;
    const source = sources[index];
    audio.src = source.url;
    audio.volume = Math.max(0, Math.min(1, source.volume ?? 1));
    note.hidden = !source.silent; // in the modal, where the page's own toast would be hidden behind it
  }

  function state(name, message = '') {
    dialog.dataset.state = name;
    status.textContent = message;
    status.hidden = !message;
    centerButton.hidden = !['paused', 'ended', 'audio-error'].includes(name);
    centerButton.disabled = !visReady;
    centerButtonText.textContent = name === 'ended' ? 'Replay film' : name === 'audio-error' ? 'Retry audio' : 'Play film';
    toggleButton.classList.toggle('wwbo-pause', name === 'playing' || name === 'starting');
    const label = name === 'ended' ? 'Replay' : toggleButton.classList.contains('wwbo-pause') ? 'Pause' : 'Play';
    toggleButton.setAttribute('aria-label', label);
    toggleButton.title = label + ' (Space)';
    toggleButton.disabled = !visReady;
  }

  function wakeChrome() {
    delete dialog.dataset.dimmed;
    clearTimeout(chromeTimer);
    if (dialog.dataset.state === 'playing') {
      chromeTimer = setTimeout(() => { dialog.dataset.dimmed = 'true'; }, 2400);
    }
  }

  function updateTime() {
    const now = audio.currentTime;
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    if (duration !== lastDuration) {
      lastDuration = duration;
      seek.disabled = !duration;
      seek.max = duration || 1;
      chapterList.replaceChildren();
      if (duration) {
        for (const chapter of CHAPTERS) {
          if (chapter.time >= duration) continue;
          const marker = document.createElement('button');
          marker.type = 'button';
          marker.style.left = (chapter.time / duration * 100) + '%';
          marker.title = chapter.title + ' · ' + formatTime(chapter.time);
          marker.setAttribute('aria-label', 'Seek to ' + marker.title);
          marker.addEventListener('click', () => goTo(chapter.time));
          chapterList.append(marker);
        }
      }
    }

    seek.value = now;
    seek.style.setProperty('--wwbo-progress', (duration ? now / duration * 100 : 0) + '%');
    const newClock = formatTime(now) + ' / ' + formatTime(duration);
    if (newClock !== lastClock) {
      lastClock = newClock;
      clock.textContent = newClock;
      seek.setAttribute('aria-valuetext', formatTime(now) + ' of ' + formatTime(duration));
    }
    swapButton.hidden = !film?.splitAt(now);
    const title = CHAPTERS.findLast(chapter => chapter.time <= now)?.title || '';
    if (title !== lastChapter) {
      lastChapter = title;
      chapterName.textContent = title;
    }
  }

  let clockAudio = -1, clockAt = 0, clockShown = 0;
  function filmTime() {
    const now = performance.now(), heard = audio.currentTime;
    if (audio.paused || audio.seeking) {
      clockAudio = -1;
      return (clockShown = heard);
    }
    if (heard !== clockAudio) {
      clockAudio = heard;
      clockAt = now;
    }
    const steady = clockAudio + Math.min(.3, (now - clockAt) / 1000 * audio.playbackRate);
    // Follow the steady clock; if the audio jumps (a seek), go with it.
    clockShown = Math.abs(steady - clockShown) > .5 ? steady : Math.max(clockShown, steady);
    return clockShown;
  }

  function render(force = false) {
    if (!film || closed) return;
    const time = filmTime();
    if (force || time !== lastFrameTime) {
      film.draw(time);
      lastFrameTime = time;
    }
  }

  function stopFrames() {
    cancelAnimationFrame(frameRequest);
    frameRequest = 0;
  }

  function tick() {
    frameRequest = 0;
    if (closed || audio.paused) return;
    render();
    frameRequest = requestAnimationFrame(tick);
  }

  function goTo(time) {
    if (!Number.isFinite(audio.duration)) return;
    audio.currentTime = Math.max(0, Math.min(time, audio.duration));
    updateTime();
    render(true);
    wakeChrome();
  }

  function failAudio() {
    if (closed) return;
    if (sourceIndex + 1 < sources.length) {
      if (!audio.error) return; // a second report of a source we already left
      useSource(sourceIndex + 1);
      if (visReady) play();
      return;
    }
    stopFrames();
    state('audio-error', 'The soundtrack could not load.');
    wakeChrome();
  }

  async function play() {
    if (closed || !visReady) return;
    if (audio.ended) goTo(0);
    if (dialog.dataset.state === 'audio-error') audio.load();
    state('starting', 'Starting soundtrack…');
    try {
      await audio.play();
    } catch (error) {
      if (closed || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') {
        state('paused');
        if (document.activeElement === closeButton) centerButton.focus();
      } else {
        failAudio();
      }
    }
  }

  function toggle() {
    if (audio.paused || audio.ended) play();
    else audio.pause();
    wakeChrome();
  }

  function toggleMute() {
    audio.muted = !audio.muted;
    muteButton.setAttribute('aria-pressed', String(audio.muted));
    muteButton.title = (audio.muted ? 'Unmute' : 'Mute') + ' (M)';
    wakeChrome();
  }

  function resize() {
    if (closed) return;
    film.resize();
    render(true);
  }

  function close() {
    if (closed) return;
    closed = true;
    stopFrames();
    clearTimeout(chromeTimer);
    resizeObserver?.disconnect();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    for (const source of sources) if (source.silent) URL.revokeObjectURL(source.url);
    if (dialog.open) dialog.close();
    dialog.remove();
    film?.dispose();
    document.documentElement.classList.remove('wwbo-film-open');
    activeDialog = undefined;
    restoreDay?.();
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
      previousFocus.focus({ preventScroll: true });
    }
    onClose?.();
  }

  get('.wwbo-explore').addEventListener('click', async () => {
    try {
      const {openRooftop} = await import('./rooftop-explore.mjs');
      if (closed) return;
      const tier = quality.value;
      close();
      openRooftop({quality: tier});
    } catch { status.textContent = 'The rooftop could not load.'; }
  });
  closeButton.addEventListener('click', close);
  toggleButton.addEventListener('click', toggle);
  muteButton.addEventListener('click', toggleMute);
  centerButton.addEventListener('click', play);
  seek.addEventListener('input', () => goTo(seek.valueAsNumber));
  quality.addEventListener('change', () => {
    film.setQuality(quality.value);
    wakeChrome();
  });
  stage.addEventListener('click', toggle);
  // The weather splits: the pointer moves the seam, the button trades the sides. Paused frames redraw to follow.
  stage.addEventListener('pointermove', event => {
    if (!film?.splitAt(audio.currentTime)) return;
    const box = canvas.getBoundingClientRect();
    film.pointer((event.clientX - box.left) / box.width);
    if (audio.paused) render(true);
  }, { passive: true });
  swapButton.addEventListener('click', () => {
    film.swap(!audio.paused);
    render(true);
    wakeChrome();
  });
  dialog.addEventListener('pointermove', wakeChrome, { passive: true });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('close', close);
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    wakeChrome();
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === ' ' && event.target !== seek && event.target !== quality && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      toggle();
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && event.target !== seek && event.target !== quality) {
      event.preventDefault();
      goTo(audio.currentTime + (event.key === 'ArrowLeft' ? -5 : 5));
    } else if (event.key.toLowerCase() === 'm' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      toggleMute();
    }
  });

  for (const event of ['durationchange', 'timeupdate', 'loadedmetadata']) {
    audio.addEventListener(event, updateTime);
  }
  audio.addEventListener('seeked', () => render(true));
  audio.addEventListener('playing', () => {
    if (closed) return;
    if (document.activeElement === closeButton || document.activeElement === centerButton) stage.focus({ preventScroll: true });
    state('playing');
    wakeChrome();
    if (!frameRequest) tick();
  });
  audio.addEventListener('waiting', () => stopFrames());
  audio.addEventListener('pause', () => {
    if (closed || audio.ended || !visReady || audio.error) return;
    stopFrames();
    state('paused');
    film.clearSwapFlash();
    render(true);
    wakeChrome();
  });
  audio.addEventListener('ended', () => {
    if (closed) return;
    stopFrames();
    state('ended');
    updateTime();
    render(true);
    wakeChrome();
  });
  audio.addEventListener('error', failAudio);

  state('loading', 'Opening the film…');
  document.body.append(dialog);
  try {
    dialog.showModal();
    activeDialog = dialog;
    document.documentElement.classList.add('wwbo-film-open');
    restoreDay = holdDayAudio();
    film = createFilm(canvas);
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(stage);
    resize();
  } catch (error) {
    close();
    throw error;
  }

  const sourcesReady = soundtracks().then(list => {
    if (closed) return;
    sources = list;
    useSource(0);
  });
  // Start on the soundtrack alone. The rooftop still covers the opening load and later 3D shots have 2D versions.
  Promise.resolve(film.ready).then(() => { if (!closed) render(true); });
  sourcesReady.then(() => {
    if (closed) return;
    visReady = true;
    render(true);
    if (audio.error) failAudio();
    else play();
  }).catch(error => {
    if (closed) return;
    console.warn('Could not prepare the music video', error);
    state('film-error', 'The film could not load.');
  });
}

export async function openWeWillBeOkay({ onClose, wanted } = {}) {
  if (activeDialog) return;
  if (!opening) {
    preloadOpening();
    // wanted() rechecks the Search box once the stylesheet has loaded: the viewer may have typed on by then.
    opening = loadStyles().then(() => {
      if (wanted && !wanted()) return onClose?.();
      return showPlayer(onClose);
    }).finally(() => { opening = undefined; });
  }
  return opening;
}
