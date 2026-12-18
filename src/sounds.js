let ctx = null;
let muted = false;

function ac() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) ctx = new AudioCtx();
  }
  if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone({ freq = 300, end = freq, dur = 0.08, type = 'triangle', gain = 0.14, delay = 0 }) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (end !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, end), t + dur);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sounds = {
  isMuted: () => muted,
  toggleMute: () => (muted = !muted),
  move: () => tone({ freq: 240, end: 110, dur: 0.065, gain: 0.16 }),
  capture: () => {
    tone({ freq: 180, end: 75, dur: 0.09, type: 'sawtooth', gain: 0.12 });
    tone({ freq: 420, end: 160, dur: 0.05, gain: 0.11 });
  },
  check: () => {
    tone({ freq: 620, end: 520, dur: 0.09, type: 'sine', gain: 0.12 });
    tone({ freq: 780, end: 660, dur: 0.11, type: 'sine', gain: 0.12, delay: 0.08 });
  },
  card: () => tone({ freq: 900, end: 320, dur: 0.045, type: 'sine', gain: 0.07 }),
  chip: () => tone({ freq: 1400, end: 880, dur: 0.04, type: 'triangle', gain: 0.08 }),
  invite: () => {
    tone({ freq: 523, dur: 0.1, type: 'sine', gain: 0.1 });
    tone({ freq: 659, dur: 0.14, type: 'sine', gain: 0.1, delay: 0.09 });
  },
  gameEnd: () => {
    tone({ freq: 330, dur: 0.22, gain: 0.11 });
    tone({ freq: 415, dur: 0.22, gain: 0.11, delay: 0.08 });
    tone({ freq: 523, dur: 0.34, type: 'sine', gain: 0.11, delay: 0.16 });
  },
};
