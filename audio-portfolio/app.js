const players = [];

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '0:00';
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function makeWaveform(buffer, count = 180) {
  const samples = buffer.getChannelData(0);
  const peaks = [];
  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * samples.length / count);
    const end = Math.floor((i + 1) * samples.length / count);
    let peak = 0;
    for (let j = start; j < end; j++) peak = Math.max(peak, Math.abs(samples[j]));
    peaks.push(peak);
  }
  return peaks;
}

function setupPlayer(host) {
  const label = host.dataset.label;
  const audio = new Audio();
  audio.preload = 'none';
  audio.src = host.dataset.src;
  host.innerHTML = `<div class="wave-player-head"><button class="wave-toggle" type="button" aria-label="Play ${label}">▶</button><span class="wave-title"></span><span class="wave-times"><span class="elapsed">0:00</span> / <span class="duration">0:00</span></span></div><div class="wave-track"><canvas aria-hidden="true"></canvas><input class="wave-seek" type="range" min="0" max="1000" value="0" aria-label="Seek ${label}"></div><p class="wave-status" aria-live="polite">Ready to play</p>`;
  host.querySelector('.wave-title').textContent = label;
  const button = host.querySelector('.wave-toggle');
  const canvas = host.querySelector('canvas');
  const seek = host.querySelector('.wave-seek');
  const elapsed = host.querySelector('.elapsed');
  const duration = host.querySelector('.duration');
  const status = host.querySelector('.wave-status');
  let peaks = null;
  let waveformAttempted = false;

  function draw() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const scale = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!peaks) {
      ctx.fillStyle = '#bbb';
      ctx.fillRect(0, height / 2 - 1, width, 2);
      return;
    }
    const step = width / peaks.length;
    const progress = Number.isFinite(audio.duration) ? audio.currentTime / audio.duration : 0;
    peaks.forEach((value, i) => {
      const barHeight = Math.max(2, value * (height - 6));
      ctx.fillStyle = i / peaks.length <= progress ? '#111' : '#b5b5b5';
      ctx.fillRect(i * step, (height - barHeight) / 2, Math.max(1, step * .55), barHeight);
    });
  }

  async function loadWaveform() {
    if (waveformAttempted) return;
    waveformAttempted = true;
    status.textContent = 'Loading waveform…';
    try {
      const response = await fetch(audio.src, { mode: 'cors' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.arrayBuffer();
      const context = new (window.AudioContext || window.webkitAudioContext)();
      try {
        const decoded = await context.decodeAudioData(data);
        peaks = makeWaveform(decoded);
        draw();
        status.textContent = '';
      } finally { await context.close(); }
    } catch (error) {
      status.textContent = 'Waveform unavailable. Use the audio controls below.';
      const fallback = document.createElement('audio');
      fallback.className = 'wave-fallback';
      fallback.controls = true;
      fallback.preload = 'none';
      fallback.src = audio.src;
      fallback.setAttribute('aria-label', label);
      host.append(fallback);
      audio.pause();
      button.disabled = true;
      seek.disabled = true;
      fallback.addEventListener('play', () => players.forEach(other => { if (other !== fallback) other.pause(); }));
      players.push(fallback);
    }
  }

  button.addEventListener('click', async () => {
    if (audio.paused) {
      players.forEach(other => { if (other !== audio) other.pause(); });
      status.textContent = 'Loading audio…';
      try {
        await audio.play();
        loadWaveform();
      } catch (error) {
        status.textContent = 'Audio could not play. Try the source file.';
        if (!host.querySelector('.source-link')) {
          const link = document.createElement('a');
          link.className = 'source-link';
          link.href = audio.src;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = 'Open audio source';
          host.append(link);
        }
      }
    } else audio.pause();
  });
  audio.addEventListener('play', () => { button.textContent = '❚❚'; button.setAttribute('aria-label', `Pause ${label}`); status.textContent = ''; });
  audio.addEventListener('pause', () => { button.textContent = '▶'; button.setAttribute('aria-label', `Play ${label}`); });
  audio.addEventListener('ended', () => { button.textContent = '▶'; button.setAttribute('aria-label', `Play ${label}`); });
  audio.addEventListener('loadedmetadata', () => { duration.textContent = formatTime(audio.duration); draw(); });
  audio.addEventListener('timeupdate', () => { elapsed.textContent = formatTime(audio.currentTime); seek.value = Number.isFinite(audio.duration) ? Math.round(audio.currentTime / audio.duration * 1000) : 0; draw(); });
  audio.addEventListener('error', () => { status.textContent = 'Audio could not load. Check the connection or source URL.'; });
  seek.addEventListener('input', () => { if (Number.isFinite(audio.duration)) audio.currentTime = Number(seek.value) / 1000 * audio.duration; });
  new ResizeObserver(draw).observe(canvas);
  players.push(audio);
  draw();
}

document.querySelectorAll('.wave-player').forEach(setupPlayer);
