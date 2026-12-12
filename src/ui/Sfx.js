// Sfx.js
// Every sound is made with WebAudio, so there are no files to download.
const KEY = 'chhoosabha_muted';
let ctx = null;
let mood = null;      // 'play' = crickets, 'vote' = heartbeat, null = quiet
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch (_) { /* private mode */ }

// each note: [start s, frequency, length s, wave, end frequency, volume]
const SOUNDS = {
  tag: [[0, 500, 0.1, 'square', 200]],
  freeze: [[0, 1400, 0.45, 'triangle', 300]],
  bell: [[0, 660, 1.4, 'sine'], [0, 1320, 0.9, 'sine'], [0.35, 660, 1.2, 'sine']],
  vote: [[0, 700, 0.07, 'square']],
  task: [[0, 660, 0.09], [0.09, 880, 0.16]],
  eject: [[0, 500, 0.8, 'sawtooth', 60]],
  win: [[0, 523, 0.15], [0.15, 659, 0.15], [0.3, 784, 0.4]],
  lose: [[0, 392, 0.2], [0.2, 330, 0.2], [0.4, 262, 0.5]],
  cricket: [[0, 4200, 0.04, 'sine', 4200, 0.03], [0.07, 4200, 0.04, 'sine', 4200, 0.03]],
  heart: [[0, 70, 0.12, 'sine', 50, 0.4], [0.2, 60, 0.15, 'sine', 40, 0.3]],
};

export function playSound(name) {
  if (muted || !ctx || ctx.state !== 'running') return;
  for (const [at, from, len, wave = 'triangle', to = from, vol = 0.12] of SOUNDS[name]) {
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + len);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + len);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + len);
  }
}

export function setMood(next) { mood = next; }

export function initSound(root) {
  // Browsers only allow sound after the player has touched or typed something
  const unlock = () => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    ctx = ctx || new Audio();
    if (ctx.state !== 'running') ctx.resume();
  };
  for (const type of ['mousedown', 'pointerup', 'touchend', 'keydown']) window.addEventListener(type, unlock, true);

  setInterval(() => {
    if (mood === 'vote') playSound('heart');
    else if (mood === 'play' && Math.random() < 0.35) playSound('cricket');
  }, 900);

  const btn = document.createElement('button');
  btn.className = 'mute-btn';
  btn.setAttribute('aria-label', 'Sound on or off');
  const paint = () => { btn.textContent = muted ? '🔇' : '🔊'; };
  btn.addEventListener('click', () => {
    muted = !muted;
    try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (_) { /* fine */ }
    paint();
    btn.blur();          // or Space (Tag) would press this button again
  });
  paint();
  root.append(btn);
}
