'use strict';
/* Tiny synthesised sound effects (Web Audio); no audio files needed. */

class Sfx {
  constructor() {
    this.ac = null;
    this.out = null;
    this.enabled = true;
  }

  // Browsers let audio start only once the player has clicked, tapped or pressed a key on the
  // page, and warn about every earlier attempt. Until then sounds are skipped, such as a fire
  // alarm in a city reopened from a save.
  static allowed() {
    const ua = navigator.userActivation;
    return !ua || ua.hasBeenActive;
  }

  ensure() {
    if (!Sfx.allowed()) return null;
    if (!this.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ac = new AC();
      this.out = this.ac.createGain();
      this.out.gain.value = 0.2;
      this.out.connect(this.ac.destination);
    }
    if (this.ac.state === 'suspended') this.ac.resume();
    return this.ac;
  }

  tone(freq, dur, type, vol, slideTo, delay) {
    const ac = this.ac, t0 = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.5, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.out);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol, cutoff) {
    const ac = this.ac, t0 = ac.currentTime;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = ac.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.out);
    src.start(t0);
  }

  play(name) {
    if (!this.enabled) return;
    const ac = this.ensure();
    if (!ac) return;
    switch (name) {
      case 'place':
        this.tone(440, 0.09, 'triangle', 0.5, 660);
        this.tone(880, 0.08, 'sine', 0.25, null, 0.05);
        break;
      case 'road':
        this.tone(260, 0.06, 'triangle', 0.4, 200);
        break;
      case 'bulldoze':
        this.noise(0.25, 0.6, 700);
        this.tone(130, 0.2, 'sawtooth', 0.12, 60);
        break;
      case 'terrain':
        this.noise(0.18, 0.45, 450);
        break;
      case 'error':
        this.tone(220, 0.08, 'square', 0.15);
        this.tone(165, 0.12, 'square', 0.15, null, 0.09);
        break;
      case 'click':
        this.tone(900, 0.03, 'sine', 0.2);
        break;
      case 'milestone':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.35, null, i * 0.09));
        break;
      case 'alarm':
        for (let i = 0; i < 3; i++) {
          this.tone(960, 0.16, 'square', 0.1, null, i * 0.36);
          this.tone(720, 0.16, 'square', 0.1, null, i * 0.36 + 0.18);
        }
        break;
      case 'collapse':
        this.noise(0.9, 0.7, 380);
        this.tone(90, 0.6, 'sawtooth', 0.12, 40);
        break;
    }
  }
}
