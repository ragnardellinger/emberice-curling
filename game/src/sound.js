// sound.js — EMBERICE synth audio. No assets: every sound is built from
// oscillators and filtered noise. The stone's slide is a looping noise
// whose pitch tracks speed; sweeping adds a rhythmic brush hiss; a
// takeout is a granite crack over a low thud; scoring chimes a warm
// two-note ember bell. Audio only starts after a user gesture.
'use strict';

const EmberSound = (() => {
  let ctx = null, master = null, slideGain = null, slideFilter = null;
  let brushGain = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.5;
    master.connect(ctx.destination);
    // looping noise buffer shared by slide + brush
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { // pinkish noise
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * 1.9;
    }
    const mkLoop = (freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = q;
      const gain = ctx.createGain(); gain.gain.value = 0;
      src.connect(filter); filter.connect(gain); gain.connect(master);
      src.start();
      return { filter, gain };
    };
    const slide = mkLoop(420, 0.7); slideGain = slide.gain; slideFilter = slide.filter;
    const brush = mkLoop(2400, 0.9); brushGain = brush.gain;
    return true;
  }

  function setSlide(speed, sweeping) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    slideGain.gain.setTargetAtTime(Math.min(0.34, speed * 0.016), t, 0.08);
    slideFilter.frequency.setTargetAtTime(240 + speed * 42, t, 0.1);
    brushGain.gain.setTargetAtTime(sweeping ? 0.16 : 0, t, 0.05);
  }

  function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, freq, vol, delay = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = 1.1;
    const gain = ctx.createGain(); gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(master);
    src.start(t0);
  }

  return {
    unlock() { ensure(); },
    setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; },
    get muted() { return muted; },
    setSlide,
    release() { tone(180, 0.22, 'triangle', 0.12, 90); noiseBurst(0.18, 700, 0.1); },
    collide(impact) {
      const v = Math.min(0.5, 0.08 + impact * 0.05);
      noiseBurst(0.09, 2600, v);            // granite crack
      tone(96, 0.28, 'sine', v * 0.9, 52);  // body thud
      tone(1240 + Math.random() * 500, 0.16, 'triangle', v * 0.35); // ring
    },
    sweepPulse() { noiseBurst(0.11, 3000, 0.05); },
    score(points) {
      tone(659, 0.5, 'sine', 0.16); tone(988, 0.7, 'sine', 0.14, null, 0.13);
      if (points >= 3) tone(1319, 0.9, 'sine', 0.12, null, 0.27);
    },
    steal() { tone(523, 0.4, 'triangle', 0.15); tone(784, 0.6, 'triangle', 0.15, null, 0.12); },
    uiClick() { tone(880, 0.07, 'triangle', 0.07); },
    uiHover() { tone(1320, 0.04, 'sine', 0.025); },
    endHorn() { tone(196, 0.8, 'sawtooth', 0.06, 185); tone(294, 0.8, 'triangle', 0.1, 277, 0.05); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.7, 'triangle', 0.15, null, i * 0.14)); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.7, 'triangle', 0.13, null, i * 0.18)); },
  };
})();
