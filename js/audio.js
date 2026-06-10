// Tiny WebAudio synth — no audio assets needed.
window.PC = window.PC || {};

PC.audio = (function () {
  let ctx = null;
  let enabled = true;

  function ac() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); }
      catch (e) { ctx = null; }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, vol, slide) {
    const c = ac();
    if (!c || !enabled) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, c.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), c.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.15, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + dur + 0.02);
  }

  function noise(dur, vol, lowpass) {
    const c = ac();
    if (!c || !enabled) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.value = vol || 0.2;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lowpass || 1200;
    src.connect(f).connect(g).connect(c.destination);
    src.start();
  }

  return {
    setEnabled(v) { enabled = v; },
    unlock() { ac(); },
    tap()    { tone(660, 0.06, 'sine', 0.08); },
    card()   { tone(520, 0.08, 'triangle', 0.12, 780); },
    hit(p)   { noise(0.07, 0.10 + 0.18 * p, 900 + 2500 * p); tone(180 + 160 * p, 0.07, 'sine', 0.12); },
    bounce() { tone(300, 0.09, 'square', 0.07, 180); },
    bumper() { tone(440, 0.1, 'square', 0.12, 660); },
    splash() { noise(0.35, 0.22, 700); tone(280, 0.3, 'sine', 0.1, 70); },
    sand()   { noise(0.18, 0.1, 500); },
    sink()   { tone(520, 0.12, 'sine', 0.14); setTimeout(() => tone(660, 0.12, 'sine', 0.14), 90); setTimeout(() => tone(880, 0.22, 'sine', 0.16), 180); },
    almost() { tone(740, 0.1, 'sine', 0.1); setTimeout(() => tone(620, 0.18, 'sine', 0.09, 480), 100); },
    win()    { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'triangle', 0.13), i * 110)); },
    lose()   { [392, 330, 262].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'triangle', 0.11), i * 140)); },
    coin()   { tone(990, 0.07, 'square', 0.07); setTimeout(() => tone(1320, 0.12, 'square', 0.07), 60); },
    buy()    { tone(440, 0.08, 'triangle', 0.12); setTimeout(() => tone(880, 0.15, 'triangle', 0.12), 80); },
    denied() { tone(190, 0.16, 'square', 0.09, 130); },
  };
})();
