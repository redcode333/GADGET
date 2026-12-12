// Every sound in GADGET is synthesized live with Web Audio: no audio files.

let ctx = null, master = null, radio = null;

export function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function env(node, t, a, d, peak = 1) {
  node.gain.setValueAtTime(0.0001, t);
  node.gain.exponentialRampToValueAtTime(peak, t + a);
  node.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}

function noiseBuffer(seconds = 2, color = "white") {
  const c = audio();
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (color === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else d[i] = w;
  }
  return buf;
}

export const sfx = {
  // mechanical detent of a knob
  tick(pitch = 1) {
    const c = audio(); if (!c) return;
    const t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = noiseBuffer(0.03);
    const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3200 * pitch; bp.Q.value = 3;
    const g = c.createGain(); env(g, t, 0.001, 0.025, 0.5);
    src.connect(bp).connect(g).connect(master); src.start(t);
  },
  // a chunky button press
  click() {
    const c = audio(); if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator(); o.type = "square"; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.05);
    const g = c.createGain(); env(g, t, 0.002, 0.06, 0.35);
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400;
    o.connect(lp).connect(g).connect(master); o.start(t); o.stop(t + 0.1);
    sfx.tick(0.7);
  },
  beep(freq = 1760, dur = 0.08, vol = 0.25) {
    const c = audio(); if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator(); o.type = "sine"; o.frequency.value = freq;
    const g = c.createGain(); env(g, t, 0.005, dur, vol);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
  },
  // a bell-like ding: inharmonic partials with a long tail
  ding(vol = 0.35) {
    const c = audio(); if (!c) return;
    const t = c.currentTime;
    [[880, 1], [1760 * 1.01, 0.5], [2640 * 1.02, 0.25], [3520 * 0.99, 0.12]].forEach(([f, a]) => {
      const o = c.createOscillator(); o.type = "sine"; o.frequency.value = f;
      const g = c.createGain(); env(g, t, 0.004, 1.6 / (1 + a), vol * a);
      o.connect(g).connect(master); o.start(t); o.stop(t + 2);
    });
  },
  // metronome wood-block
  block(accent = false) {
    const c = audio(); if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = accent ? 1500 : 1000;
    const g = c.createGain(); env(g, t, 0.001, 0.05, accent ? 0.5 : 0.35);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.08);
  },
  // the snap of a part landing during assembly
  snap(i = 0) {
    const c = audio(); if (!c) return;
    const t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = noiseBuffer(0.06);
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1800 + (i % 5) * 300;
    const g = c.createGain(); env(g, t, 0.001, 0.05, 0.35);
    src.connect(hp).connect(g).connect(master); src.start(t);
    const o = c.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(320 + (i % 4) * 40, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.08);
    const g2 = c.createGain(); env(g2, t, 0.002, 0.08, 0.3);
    o.connect(g2).connect(master); o.start(t); o.stop(t + 0.12);
  },
  // whoosh for teardown / reassembly
  whoosh(up = true) {
    const c = audio(); if (!c) return;
    const t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = noiseBuffer(1);
    const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(up ? 300 : 2200, t); bp.frequency.exponentialRampToValueAtTime(up ? 2200 : 300, t + 0.7);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    src.connect(bp).connect(g).connect(master); src.start(t); src.stop(t + 0.9);
  },
  // power-on chirp when the screen lights up
  boot() { sfx.beep(1320, 0.05, 0.12); setTimeout(() => sfx.beep(1980, 0.07, 0.12), 70); },
  error() { sfx.beep(220, 0.18, 0.25); setTimeout(() => sfx.beep(180, 0.22, 0.25), 160); },
};

// Focus radio: continuous ambient stations
export const STATIONS = ["RAIN", "OCEAN", "BROWN", "LOFI", "FIRE"];

export function radioPlay(station, volume) {
  const c = audio(); if (!c) return;
  radioStop();
  const out = c.createGain(); out.gain.value = 0.0001; out.connect(master);
  out.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), c.currentTime + 0.6);
  const nodes = [];
  const loopNoise = (color, f, type = "lowpass", q = 0.7, gain = 1) => {
    const s = c.createBufferSource(); s.buffer = noiseBuffer(3, color); s.loop = true;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain(); g.gain.value = gain;
    s.connect(fl).connect(g).connect(out); s.start(); nodes.push(s);
    return { s, fl, g };
  };
  let timer = null;
  if (station === "RAIN") {
    loopNoise("white", 2600, "lowpass", 0.5, 0.5);
    loopNoise("white", 900, "bandpass", 0.8, 0.35);
    timer = setInterval(() => { // individual drops
      const t = c.currentTime + Math.random() * 0.1;
      const o = c.createOscillator(); o.frequency.value = 1800 + Math.random() * 2400;
      const g = c.createGain(); env(g, t, 0.001, 0.03, 0.05 + Math.random() * 0.06);
      o.connect(g).connect(out); o.start(t); o.stop(t + 0.05);
    }, 45);
  } else if (station === "OCEAN") {
    const n = loopNoise("white", 700, "lowpass", 0.6, 0.9);
    const lfo = c.createOscillator(); lfo.frequency.value = 0.09;
    const lg = c.createGain(); lg.gain.value = 0.45;
    lfo.connect(lg).connect(n.g.gain); lfo.start(); nodes.push(lfo);
    const lfo2 = c.createOscillator(); lfo2.frequency.value = 0.09;
    const lg2 = c.createGain(); lg2.gain.value = 500;
    lfo2.connect(lg2).connect(n.fl.frequency); lfo2.start(); nodes.push(lfo2);
  } else if (station === "BROWN") {
    loopNoise("brown", 500, "lowpass", 0.5, 1.4);
  } else if (station === "FIRE") {
    loopNoise("brown", 380, "lowpass", 0.5, 1.1);
    timer = setInterval(() => { // crackles
      if (Math.random() < 0.55) return;
      const t = c.currentTime;
      const s = c.createBufferSource(); s.buffer = noiseBuffer(0.02);
      const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 2500;
      const g = c.createGain(); env(g, t, 0.001, 0.015 + Math.random() * 0.03, 0.2 + Math.random() * 0.4);
      s.connect(hp).connect(g).connect(out); s.start(t);
    }, 70);
  } else if (station === "LOFI") {
    loopNoise("white", 5000, "highpass", 0.7, 0.03); // vinyl hiss
    const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]];
    let step = 0;
    const playChord = () => {
      const t = c.currentTime;
      chords[step % 4].forEach((n, i) => {
        const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = 440 * 2 ** ((n - 69) / 12);
        o.detune.value = (Math.random() - 0.5) * 12;
        const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1200;
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.08 + i * 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
        o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + 2.4);
      });
      step++;
    };
    playChord(); timer = setInterval(playChord, 2400);
  }
  radio = { out, nodes, timer };
}

export function radioVolume(v) { if (radio && ctx) radio.out.gain.setTargetAtTime(Math.max(0.0001, v), ctx.currentTime, 0.1); }

export function radioStop() {
  if (!radio || !ctx) return;
  const { out, nodes, timer } = radio;
  clearInterval(timer);
  out.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
  setTimeout(() => { nodes.forEach((n) => { try { n.stop(); } catch {} }); out.disconnect(); }, 600);
  radio = null;
}
