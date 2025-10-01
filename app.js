// High-level app wiring for audio playback, analysis, random sound selection, and UI.

// Production error tracking
window.addEventListener('error', (e) => {
  console.error('Global error:', e.error);
  if (typeof gtag !== 'undefined') {
    gtag('event', 'exception', {
      description: e.error?.message || 'Unknown error',
      fatal: false
    });
  }
});

window.addEventListener('unhandledrejection', (e) => {
  console.error('Unhandled promise rejection:', e.reason);
  if (typeof gtag !== 'undefined') {
    gtag('event', 'exception', {
      description: e.reason?.message || 'Unhandled promise rejection',
      fatal: false
    });
  }
});

const overlay = document.getElementById('overlay');
const beginBtn = document.getElementById('beginBtn');
const toggleSources = document.getElementById('toggleSources');
const sourcesPanel = document.getElementById('sources');
const canvas = document.getElementById('waveform');
const statusEl = document.getElementById('status');
const creditEl = document.getElementById('credit');
const playBtn = document.getElementById('playBtn');
const pauseBtn = document.getElementById('pauseBtn');
const stopBtn = document.getElementById('stopBtn');
const skipBtn = document.getElementById('skipBtn');
const form = document.getElementById('responseForm');
const input = document.getElementById('responseInput');
// Optional volume control
const volumeRange = document.getElementById('volumeRange');
const seekRange = document.getElementById('seekRange');
const timeCurrent = document.getElementById('timeCurrent');
const timeTotal = document.getElementById('timeTotal');
const fsTokenInput = document.getElementById('fsToken');
const muteBtn = document.getElementById('muteBtn');
const biasBtn = document.getElementById('biasBtn');
const historyBtn = document.getElementById('historyBtn');
const historyOverlay = document.getElementById('historyOverlay');
const historyList = document.getElementById('historyList');
const copyHistoryBtn = document.getElementById('copyHistoryBtn');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');
const closeHistoryBtn = document.getElementById('closeHistoryBtn');

/**
 * Curated list of ambiguous, speech-like sounds hosted with permissive licenses (CC0 or similar).
 * Note: Remote hosts must allow CORS. This starter list uses sample CC0 files from GitHub raw and freesound direct files where CORS is permitted.
 * Replace or expand with your own CC0-set or a small proxy if needed.
 */
const SOUND_POOL = [
  // CORS-friendly samples
  {
    title: 'MDN: Viper sample',
    url: 'https://mdn.github.io/webaudio-examples/audio-analyser/viper.mp3',
    source: 'MDN GitHub Pages (CC0)'
  },
  {
    title: 'MDN: T‑Rex roar',
    url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-audio/t-rex-roar.mp3',
    source: 'MDN Interactive Examples (CC0)'
  }
];

// Shuffled playlist so the first sound varies on every load
let playlist = [];
let playlistIndex = -1;

function shufflePlaylist() {
  playlist = [...SOUND_POOL];
  for (let i = playlist.length - 1; i > 0; i--) {
    let j;
    if (window.crypto?.getRandomValues) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      j = buf[0] % (i + 1);
    } else {
      j = Math.floor(Math.random() * (i + 1));
    }
    [playlist[i], playlist[j]] = [playlist[j], playlist[i]];
  }
  playlistIndex = -1;
}

let audioContext;
let mediaElement;
let trackSource;
let graphConnected = false;
let analyser;
let rafId;
let currentSound = null;
let debugListenersAttached = false;
let playTimeoutId = null;
let windowStartSec = 0;
let windowDurationSec = 10;
const responses = [];

// Simple audio FX nodes (speech-bias filter)
let fxFilter = null; // bandpass
let fxReverb = null; // convolver stub (optional)
let gainNode = null; // master gain for volume smoothing
let biasEnabled = false;

const AUDIO_READY_STATE = {
  0: 'HAVE_NOTHING',
  1: 'HAVE_METADATA',
  2: 'HAVE_CURRENT_DATA',
  3: 'HAVE_FUTURE_DATA',
  4: 'HAVE_ENOUGH_DATA',
};

const AUDIO_NETWORK_STATE = {
  0: 'NETWORK_EMPTY',
  1: 'NETWORK_IDLE',
  2: 'NETWORK_LOADING',
  3: 'NETWORK_NO_SOURCE',
};

const MEDIA_ERROR = {
  1: 'MEDIA_ERR_ABORTED',
  2: 'MEDIA_ERR_NETWORK',
  3: 'MEDIA_ERR_DECODE',
  4: 'MEDIA_ERR_SRC_NOT_SUPPORTED',
  5: 'MEDIA_ERR_ENCRYPTED',
};

function debugSnapshot(label, extra = {}) {
  try {
    const snapshot = {
      label,
      now: new Date().toISOString(),
      locationProtocol: window.location.protocol,
      audioContextState: audioContext?.state,
      media: mediaElement ? {
        src: mediaElement.currentSrc || mediaElement.src || null,
        crossOrigin: mediaElement.crossOrigin || null,
        readyState: `${mediaElement.readyState} (${AUDIO_READY_STATE[mediaElement.readyState] || 'unknown'})`,
        networkState: `${mediaElement.networkState} (${AUDIO_NETWORK_STATE[mediaElement.networkState] || 'unknown'})`,
        currentTime: mediaElement.currentTime,
        duration: isFinite(mediaElement.duration) ? mediaElement.duration : null,
        paused: mediaElement.paused,
        muted: mediaElement.muted,
        volume: mediaElement.volume,
        ended: mediaElement.ended,
      } : null,
      analyser: Boolean(analyser),
      trackSource: Boolean(trackSource),
      ...extra,
    };
    console.groupCollapsed(`[AudioDebug] ${label}`);
    console.table(snapshot);
    console.groupEnd();
  } catch (e) {
    console.log('[AudioDebug]', label, extra);
  }
}

function ensureAudioContext() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
}

function setupAnalyser() {
  analyser = audioContext.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.85;
}

function connectGraph() {
  if (graphConnected) return;
  // Create the MediaElementSource only once per media element.
  if (!trackSource) {
    try {
      trackSource = audioContext.createMediaElementSource(mediaElement);
      console.log('[AudioDebug] Created MediaElementSource');
    } catch (err) {
      console.error('[AudioDebug] Failed to create MediaElementSource (is this element already connected?)', err);
      return;
    }
  }
  // Build FX chain: media -> gain -> (filter?) -> analyser -> destination
  gainNode = gainNode || audioContext.createGain();
  gainNode.gain.value = 1;

  try { trackSource.connect(gainNode); } catch {}

  // Initialize filter but connect based on toggle
  fxFilter = fxFilter || audioContext.createBiquadFilter();
  fxFilter.type = 'bandpass';
  fxFilter.frequency.value = 1600; // speech band center
  fxFilter.Q.value = 0.7;

  const sourceOut = biasEnabled ? fxFilter : gainNode;
  if (biasEnabled) {
    try { gainNode.connect(fxFilter); } catch {}
  } else {
    try { gainNode.disconnect(); } catch {}
  }

  try { sourceOut.connect(analyser); } catch {}
  try { analyser.connect(audioContext.destination); } catch {}
  graphConnected = true;
  debugSnapshot('connectGraph');
}

function pickRandomSound() {
  const index = Math.floor(Math.random() * SOUND_POOL.length);
  return SOUND_POOL[index];
}

function setStatus(text) {
  statusEl.textContent = text || '';
}

function setCredit(sound) {
  if (!sound) { creditEl.innerHTML = ''; return; }
  const safeTitle = sound.title || 'Sound';
  const safeUrl = sound.url;
  const safeSource = sound.source || 'Source';
  creditEl.innerHTML = `${safeTitle} — <a href="${safeUrl}" target="_blank" rel="noopener noreferrer">open</a> · ${safeSource}`;
}

function loadSound(sound) {
  if (!mediaElement) {
    mediaElement = new Audio();
    mediaElement.crossOrigin = 'anonymous';
    mediaElement.preload = 'auto';
    mediaElement.setAttribute('playsinline', '');
    mediaElement.setAttribute('crossorigin', 'anonymous');
  }
  try { mediaElement.pause(); } catch {}
  // Reset the element to avoid stalled states, then set new src
  try { mediaElement.removeAttribute('src'); } catch {}
  try { mediaElement.load(); } catch {}
  mediaElement.src = sound.url;
  try { mediaElement.load(); } catch {}
  setCredit(sound);
  currentSound = sound;
  if (pauseBtn) pauseBtn.disabled = true;
  if (stopBtn) stopBtn.disabled = true;
  debugSnapshot('loadSound', { picked: sound });
  // Reset seek UI
  windowStartSec = 0;
  windowDurationSec = 10;
  if (seekRange) { seekRange.value = 0; seekRange.max = 10; }
  if (timeCurrent) timeCurrent.textContent = formatTime(0);
  if (timeTotal) timeTotal.textContent = '0:10';
  setStatus('Loading…');
}

function playCurrent() {
  if (!currentSound) return;
  ensureAudioContext();
  if (!analyser) setupAnalyser();
  if (!graphConnected) connectGraph();
  audioContext.resume();
  // If at end, restart at current segment start
  if (mediaElement.ended) mediaElement.currentTime = windowStartSec;
  debugSnapshot('before play()', { userGestureLikely: 'Click' });
  mediaElement.play().then(() => {
    debugSnapshot('play() resolved');
    setStatus('Playing…');
    if (pauseBtn) pauseBtn.disabled = false;
    // Enforce ~10s cap
    clearTimeout(playTimeoutId);
    playTimeoutId = setTimeout(() => {
      try { mediaElement.pause(); } catch {}
      setStatus('Paused (10s cap). Replay or Next.');
    }, 10000);
    if (stopBtn) stopBtn.disabled = false;
  }).catch((err) => {
    console.error('[AudioDebug] play() rejected', err);
    debugSnapshot('play() rejected');
    setStatus('Playback blocked or failed. See console logs.');
  });
}

function drawWaveform() {
  const ctx = canvas.getContext('2d');
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.clearRect(0, 0, width, height);

  // Ambient gridlines
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  if (!analyser) {
    // Idle shimmer
    const t = performance.now() * 0.0015;
    const mid = height / 2;
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(139,92,246,0.35)';
    ctx.lineWidth = 2;
    for (let x = 0; x < width; x++) {
      const y = mid + Math.sin((x * 0.01) + t) * 12 * Math.sin(t * 0.7);
      if (x === 0) ctx.moveTo(0, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    rafId = requestAnimationFrame(drawWaveform);
    return;
  }

  const bufferLength = analyser.fftSize;
  const dataArray = new Uint8Array(bufferLength);
  analyser.getByteTimeDomainData(dataArray);

  const mid = height / 2;
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(34,211,238,0.75)';
  ctx.lineWidth = 2;
  const slice = width / bufferLength;
  for (let i = 0; i < bufferLength; i++) {
    const v = (dataArray[i] - 128) / 128; // -1..1
    const x = i * slice;
    const y = mid + v * (height * 0.35);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Glow overlay
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(139,92,246,0.2)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';

  rafId = requestAnimationFrame(drawWaveform);
}

function onResize() {
  // Trigger a redraw on next frame.
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(drawWaveform);
}

function nextSound() {
  if (playlist.length === 0) shufflePlaylist();
  playlistIndex = (playlistIndex + 1) % playlist.length;
  const s = playlist[playlistIndex];
  loadSound(s);
  setStatus('Ready. Press Play.');
  console.log('[AudioDebug] Next sound selected:', s);
}

function init() {
  // Canvas render loop
  drawWaveform();

  // Wire UI
  beginBtn?.addEventListener('click', async () => {
    overlay.classList.remove('visible');
    ensureAudioContext();
    setupAnalyser();
    if (!mediaElement) mediaElement = new Audio();
    mediaElement.crossOrigin = 'anonymous';
    mediaElement.preload = 'auto';
    connectGraph();
    // Optionally augment with Freesound results
    try {
      dynamicPool = await fetchFreesoundIfTokenProvided();
    } catch {}
    shufflePlaylist();
    nextSound();
    debugSnapshot('Begin clicked');
  });

  // Toggle sources panel in overlay
  toggleSources?.addEventListener('click', (e) => {
    e.preventDefault();
    const isHidden = sourcesPanel.hasAttribute('hidden');
    if (isHidden) {
      sourcesPanel.removeAttribute('hidden');
      toggleSources.setAttribute('aria-expanded', 'true');
    } else {
      sourcesPanel.setAttribute('hidden', '');
      toggleSources.setAttribute('aria-expanded', 'false');
    }
  });

  playBtn.addEventListener('click', () => {
    if (!currentSound) nextSound();
    playCurrent();
  });

  skipBtn.addEventListener('click', () => {
    nextSound();
  });

  if (pauseBtn) {
    pauseBtn.addEventListener('click', () => {
      clearTimeout(playTimeoutId);
      try { mediaElement.pause(); } catch {}
      setStatus('Paused.');
    });
  }

  if (biasBtn) {
    biasBtn.addEventListener('click', () => {
      biasEnabled = !biasEnabled;
      // Rebuild connections for bias toggle
      graphConnected = false;
      connectGraph();
      setStatus(biasEnabled ? 'Speech-bias on' : 'Speech-bias off');
    });
  }

  if (stopBtn) {
    stopBtn.addEventListener('click', () => {
      clearTimeout(playTimeoutId);
      try { mediaElement.pause(); } catch {}
      try { mediaElement.currentTime = 0; } catch {}
      setStatus('Stopped.');
    });
  }

  if (volumeRange) {
    volumeRange.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      if (Number.isFinite(v) && mediaElement) {
        mediaElement.volume = Math.min(1, Math.max(0, v));
      }
    });
  }

  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      if (!mediaElement) return;
      mediaElement.muted = !mediaElement.muted;
      muteBtn.title = mediaElement.muted ? 'Unmute' : 'Mute';
      setStatus(mediaElement.muted ? 'Muted' : 'Unmuted');
    });
  }

  if (seekRange) {
    seekRange.addEventListener('input', (e) => {
      const t = Number(e.target.value);
      if (Number.isFinite(t)) {
        mediaElement.currentTime = windowStartSec + t;
      }
    });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) {
      setStatus('Try typing what you heard.');
      input.focus();
      return;
    }
    // For demo, just acknowledge. Hook up to your backend or local storage if desired.
    setStatus(`Noted: “${text}”. Try another sound!`);
    responses.push({ text, sound: currentSound?.title || 'Unknown', url: currentSound?.url || '' });
    input.value = '';
    nextSound();
  });

  window.addEventListener('resize', onResize);
  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (mediaElement.paused) playCurrent(); else { try { mediaElement.pause(); } catch {} }
    }
    if (e.key.toLowerCase() === 'n') nextSound();
    if (e.key.toLowerCase() === 's') { try { mediaElement.pause(); mediaElement.currentTime = windowStartSec; } catch {} }
    if (e.key === 'ArrowRight') { mediaElement.currentTime = Math.min(windowStartSec + windowDurationSec, mediaElement.currentTime + 1); }
    if (e.key === 'ArrowLeft') { mediaElement.currentTime = Math.max(windowStartSec, mediaElement.currentTime - 1); }
  });

  // History overlay handlers
  historyBtn?.addEventListener('click', (ev) => { ev.preventDefault(); renderHistory(); historyOverlay.classList.add('visible'); });
  closeHistoryBtn?.addEventListener('click', () => historyOverlay.classList.remove('visible'));
  clearHistoryBtn?.addEventListener('click', () => { responses.length = 0; renderHistory(); });
  copyHistoryBtn?.addEventListener('click', async () => {
    const lines = responses.map((r, i) => `${i + 1}. ${r.text} — ${r.sound} (${r.url})`).join('\n');
    try { await navigator.clipboard.writeText(lines); setStatus('History copied'); } catch { setStatus('Could not copy'); }
  });

  // Handle media lifecycle
  if (!mediaElement) mediaElement = new Audio();
  mediaElement.crossOrigin = 'anonymous';
  mediaElement.preload = 'auto';
  mediaElement.setAttribute('playsinline', '');
  mediaElement.setAttribute('crossorigin', 'anonymous');
  mediaElement.addEventListener('ended', () => {
    setStatus('Ended. Replay or Next.');
    debugSnapshot('ended');
    clearTimeout(playTimeoutId);
  });
  mediaElement.addEventListener('error', () => {
    const code = mediaElement.error?.code;
    const message = MEDIA_ERROR[code] || 'Unknown media error';
    console.error('[AudioDebug] media error', { code, message, error: mediaElement.error });
    setStatus('Could not load this sound. Click Next to try another.');
  });

  mediaElement.addEventListener('loadedmetadata', () => {
    if (!isFinite(mediaElement.duration)) return;
    const total = mediaElement.duration;
    const budget = Math.max(0, total - 10);
    windowStartSec = budget > 0 ? Math.random() * budget : 0;
    windowDurationSec = Math.min(10, total - windowStartSec);
    try { mediaElement.currentTime = windowStartSec; } catch {}
    if (seekRange) {
      seekRange.max = String(windowDurationSec);
      seekRange.value = '0';
    }
    if (timeTotal) timeTotal.textContent = formatTime(windowDurationSec);
    setStatus('Ready. Press Play.');
  });

  mediaElement.addEventListener('timeupdate', () => {
    const rel = Math.max(0, mediaElement.currentTime - windowStartSec);
    const t = Math.min(rel, windowDurationSec);
    if (seekRange && !seekRange.matches(':active')) {
      seekRange.value = String(t);
    }
    if (timeCurrent) timeCurrent.textContent = formatTime(t);
    // Auto-stop at end of window to prevent run-on
    if (mediaElement.currentTime >= windowStartSec + windowDurationSec - 0.02) {
      try { mediaElement.pause(); } catch {}
    }
  });

  // Attach verbose debug listeners once
  if (!debugListenersAttached) {
    debugListenersAttached = true;
    const log = (type) => () => debugSnapshot(type);
    const events = [
      'loadstart','progress','suspend','stalled','abort','emptied','loadedmetadata','loadeddata','canplay','canplaythrough','playing','pause','waiting','seeking','seeked','timeupdate','ratechange','durationchange','volumechange'
    ];
    for (const ev of events) {
      mediaElement.addEventListener(ev, log(ev));
    }
  }

  if (window.location.protocol === 'file:') {
    console.warn('[AudioDebug] You are running over file://. Some hosts require CORS headers for Web Audio/analyser. Consider serving via a local web server (e.g., npx http-server).');
  }

  debugSnapshot('init');
}

function renderHistory() {
  if (!historyList) return;
  if (responses.length === 0) {
    historyList.innerHTML = '<div class="status">No responses yet.</div>';
    return;
  }
  historyList.innerHTML = responses.map((r, i) => (
    `<div class="history-item">${i + 1}. ${escapeHtml(r.text)} — <a href="${r.url}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.sound)}</a></div>`
  )).join('');
}

function escapeHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

async function fetchFreesoundIfTokenProvided() {
  const token = fsTokenInput?.value?.trim();
  if (!token) return [];
  try {
    const params = new URLSearchParams({
      query: 'texture speech noise whisper glitch',
      filter: 'license:"Creative Commons 0" duration:[0 TO 12]',
      sort: 'score',
      fields: 'id,name,previews,duration,url',
      page_size: '10',
    });
    const res = await fetch(`https://freesound.org/apiv2/search/text/?${params.toString()}`, {
      headers: { Authorization: `Token ${token}` },
    });
    if (!res.ok) throw new Error(`Freesound ${res.status}`);
    const data = await res.json();
    const items = (data.results || []).map((r) => ({
      title: r.name,
      url: r.previews?.['preview-hq-mp3'] || r.previews?.['preview-lq-mp3'],
      source: 'Freesound (CC0)'
    })).filter((x) => Boolean(x.url));
    console.log('[AudioDebug] Fetched Freesound items:', items.length);
    return items;
  } catch (e) {
    console.warn('Freesound fetch failed', e);
    return [];
  }
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2,'0')}`;
}

// Start when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}




