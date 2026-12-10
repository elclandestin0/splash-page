// Sound effects synthesised with Web Audio: no sound files to download.
let A = null, noiseBuf = null, muted = false;

export function unlockAudio() {
  if (!A) {
    const C = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!C) return;
    A = new C();
    noiseBuf = A.createBuffer(1, A.sampleRate, A.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let s = 7;
    for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 1073741823.5) - 1; }
  } else if (A.state === "suspended") A.resume();
}

export function toggleMute() { muted = !muted; return muted; }

function tone(type, f0, f1, dur, vol, delay = 0) {
  const o = A.createOscillator(), g = A.createGain(), t = A.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(A.destination);
  o.start(t); o.stop(t + dur);
}

function noise(dur, vol, freq) {
  const n = A.createBufferSource(), fl = A.createBiquadFilter(), g = A.createGain(), t = A.currentTime;
  n.buffer = noiseBuf; fl.type = "lowpass"; fl.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  n.connect(fl).connect(g).connect(A.destination);
  n.start(t); n.stop(t + dur);
}

const notes = (list, type, step, vol) => list.forEach((fq, i) => tone(type, fq, fq * 1.01, step * 1.6, vol, i * step));

const SOUNDS = {
  jump: () => tone("square", 260, 520, 0.12, 0.06),
  spin: () => noise(0.2, 0.12, 2400),
  break: () => { noise(0.18, 0.3, 1100); tone("triangle", 200, 60, 0.15, 0.15); },
  bounce: () => tone("sine", 180, 880, 0.25, 0.2),
  drop: () => tone("triangle", 990, 1480, 0.08, 0.07),
  stomp: () => tone("square", 420, 90, 0.14, 0.1),
  whack: () => { noise(0.1, 0.25, 3000); tone("square", 600, 200, 0.1, 0.08); },
  fuse: () => noise(0.3, 0.08, 6000),
  boom: () => { noise(0.8, 0.6, 500); tone("sine", 120, 30, 0.6, 0.3); },
  hurt: () => tone("sawtooth", 420, 110, 0.3, 0.1),
  die: () => tone("sawtooth", 520, 70, 0.6, 0.12),
  save: () => notes([523, 659, 784], "triangle", 0.08, 0.1),
  win: () => notes([523, 659, 784, 1047, 784, 1047], "square", 0.11, 0.07),
};

export function sfx(type) {
  if (A && !muted && SOUNDS[type]) SOUNDS[type]();
}
