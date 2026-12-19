// Synthesised sound: a puttering engine whose pitch follows the throttle,
// wind that rises with speed, and little chimes for rings, cargo and the
// touchdown. Everything is WebAudio oscillators and filtered noise —
// no audio files, and nothing starts until the first key or click.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, amplitude-chopped by a
    // slow square LFO so it putters like a little flat-four.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineOsc = [0, 7].map((detune) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 55;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start();
      return osc;
    });
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.chop = ctx.createOscillator();
    this.chop.type = 'square';
    this.chop.frequency.value = 22;
    const chopGain = ctx.createGain();
    chopGain.gain.value = 0.35;
    this.chop.connect(chopGain);
    chopGain.connect(this.engineGain.gain);
    this.chop.start();
    // Wind: looping noise buffer through a bandpass.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 700;
    band.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(band);
    band.connect(this.windGain);
    this.windGain.connect(this.master);
    noise.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  update(plane, playing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = playing && plane.engineOn && !plane.grounded ? 0.25 + plane.throttle * 0.75 : 0;
    const freq = 42 + rpm * 78;
    for (const osc of this.engineOsc) osc.frequency.setTargetAtTime(freq, t, 0.08);
    this.chop.frequency.setTargetAtTime(14 + rpm * 34, t, 0.08);
    this.engineGain.gain.setTargetAtTime(rpm * 0.16, t, 0.12);
    const wind = playing && !plane.grounded ? Math.min(0.14, plane.speed / 900) : 0;
    this.windGain.gain.setTargetAtTime(wind, t, 0.2);
  }

  tone(freq, at, dur, type = 'sine', gain = 0.16) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  chime(kind) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (kind === 'ring') {
      this.tone(880, t, 0.32);
      this.tone(1318, t + 0.09, 0.42);
    } else if (kind === 'drop') {
      this.tone(620, t, 0.5, 'sine', 0.1);
      this.tone(415, t + 0.16, 0.6, 'sine', 0.1);
    } else if (kind === 'cargoHit') {
      [659, 880, 1108].forEach((f, i) => this.tone(f, t + i * 0.11, 0.5));
    } else if (kind === 'landed') {
      [523, 659, 784, 1046].forEach((f, i) => this.tone(f, t + i * 0.13, 0.7));
    } else if (kind === 'crash') {
      this.tone(90, t, 0.8, 'triangle', 0.3);
      this.tone(57, t + 0.05, 1.0, 'sine', 0.32);
    } else if (kind === 'click') {
      this.tone(740, t, 0.09, 'triangle', 0.08);
    }
  }
}
