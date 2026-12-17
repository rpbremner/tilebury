'use strict';
/* Sound: tiny synthesised sound effects (Web Audio; no audio files needed) and background music. */

// Volume slider position (0 to 100%) to gain. 100% is the loudest: the songs as mastered, and the
// sound effects at full strength. Halving the slider lowers the level by about 10 dB, which sounds
// roughly half as loud.
function volumeGain(percent) {
  const p = Number.isFinite(+percent) ? +percent : 100;
  return Math.pow(clamp(p, 0, 100) / 100, 1.66);
}

class Sfx {
  constructor() {
    this.ac = null;
    this.out = null;
    this.enabled = true;
    this.volume = 1;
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
      this.out.gain.value = this.volume;
      this.out.connect(this.ac.destination);
    }
    if (this.ac.state === 'suspended') this.ac.resume();
    return this.ac;
  }

  setVolume(gain) {
    this.volume = gain;
    if (this.out) this.out.gain.setTargetAtTime(gain, this.ac.currentTime, 0.02);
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

const MUSIC_FADE_IN = 1.5;      // seconds
const MUSIC_FADE_OUT = 0.6;     // when music is turned off
const MUSIC_FADE_SWITCH = 0.4;  // when the player picks another song

// Background music: the songs in MUSIC_TRACKS play in turn through one streamed <audio> element,
// with a short pause between them. Streaming keeps decoding on the browser's media thread and
// memory small (a whole song decoded in memory would take 65 to 85 MB). Nothing loads until the
// player first clicks, taps or presses a key, since browsers only let sound start after that. The
// music pauses while the page is hidden, as the game does. The element's volume applies the
// volume setting and fades.
class Music {
  constructor(game) {
    this.game = game;
    this.audio = null;
    this.track = clamp(Math.floor(+game.settings.musicTrack) || 0, 0, MUSIC_TRACKS.length - 1);
    this.volume = volumeGain(game.settings.musicLevel);
    // Safari on iPhone ignores a page's volume for media elements, so there the music always
    // plays at 100%, and the menu leaves out the music volume.
    const probe = document.createElement('audio');
    probe.volume = 0.5;
    this.fixedVolume = Math.abs(probe.volume - 0.5) > 0.01;
    this.loaded = -1;       // track whose file the element holds
    this.playing = false;   // the game wants the element playing
    this.level = 0;         // fade level, 0 to 1
    this.target = 0;
    this.rate = 1;          // fade speed, in level per second
    this.then = null;       // once faded out: 'pause', or 'switch' to this.track
    this.gap = 0;           // seconds of silence left before the next song
    this.held = false;      // paused from outside the game, for example with a media key
    this.failures = 0;      // songs in a row that failed to load
    this.attempt = 0;
    // As in native games on iPhone and iPad: mix with other apps' audio and follow the silent switch.
    if (navigator.audioSession) { try { navigator.audioSession.type = 'ambient'; } catch (e) { /* unsupported */ } }
    // iOS lets a media element start only inside the handler of the player's gesture.
    const onGesture = () => { if (!this.playing) this.kick(); };
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) window.addEventListener(type, onGesture, true);
    document.addEventListener('visibilitychange', () => this.onVisibility());
  }

  get name() { return MUSIC_TRACKS[this.track].name; }

  element() {
    if (this.audio) return this.audio;
    const a = this.audio = new Audio();
    a.preload = 'auto';
    a.addEventListener('playing', () => { this.failures = 0; });
    a.addEventListener('ended', () => {
      this.playing = false;
      this.then = null;
      this.advance(MUSIC_GAP);
    });
    a.addEventListener('error', () => {
      if (!a.error) return;
      this.playing = false;
      this.then = null;
      this.loaded = -1;
      a.pause();   // a failed load leaves the element marked as playing
      // When none of the songs will load (offline, say), stay quiet until the player picks a
      // song or turns the music back on.
      if (++this.failures < MUSIC_TRACKS.length) this.advance(1);
    });
    a.addEventListener('pause', () => {
      if (this.playing && a.paused && !a.ended) { this.playing = false; this.then = null; this.held = true; }
    });
    a.addEventListener('play', () => {
      if (this.playing || a.paused) return;
      this.playing = true;
      this.held = false;
      this.then = null;
      this.fade(1, MUSIC_FADE_IN);
      if (!this.game.settings.music) this.game.setSetting('music', true);
    });
    return a;
  }

  // Starts the current song, or resumes it, if music should be playing now.
  kick() {
    if (!this.game.settings.music || this.held || this.gap > 0 || document.hidden || this.failures >= MUSIC_TRACKS.length) return;
    if (this.playing) {
      if (this.then === 'pause') { this.then = null; this.fade(1, MUSIC_FADE_IN); }
      return;
    }
    if (!Sfx.allowed()) return;
    const a = this.element();
    if (this.loaded !== this.track) { a.src = MUSIC_TRACKS[this.track].src; this.loaded = this.track; }
    this.playing = true;
    this.then = null;
    this.level = 0;
    a.volume = 0;
    this.fade(1, MUSIC_FADE_IN);
    const attempt = ++this.attempt;
    const p = a.play();
    // Blocked until a gesture the browser accepts; the next click, tap or key press tries again.
    if (p) p.catch((err) => { if (attempt === this.attempt && err && err.name === 'NotAllowedError') { this.playing = false; this.level = this.target = 0; } });
  }

  setEnabled(on) {
    if (on) {
      this.held = false;
      this.failures = 0;
      this.kick();
    } else {
      this.gap = 0;
      if (this.playing) { this.then = 'pause'; this.fade(0, MUSIC_FADE_OUT); }
    }
  }

  // Plays song i (wrapping round the list), fading out the current one first.
  select(i) {
    const n = MUSIC_TRACKS.length;
    this.track = ((i % n) + n) % n;
    this.remember();
    this.gap = 0;
    this.held = false;
    this.failures = 0;
    if (!this.playing) this.kick();
    else if (this.loaded !== this.track) { this.then = 'switch'; this.fade(0, MUSIC_FADE_SWITCH); }
    else if (this.then) { this.then = null; this.fade(1, MUSIC_FADE_IN); }
  }

  // Moves on to the next song after a pause.
  advance(gap) {
    this.level = this.target = 0;
    this.track = (this.track + 1) % MUSIC_TRACKS.length;
    this.remember();
    this.gap = gap;
  }

  remember() {
    this.game.settings.musicTrack = this.track;
    this.game.saveSettings();
    if (this.game.ui) this.game.ui.onMusicChanged();
  }

  fade(to, seconds) {
    this.target = to;
    this.rate = 1 / seconds;
    // No frames run while the page is hidden, so fades there are immediate.
    if (document.hidden || this.level === to) { this.level = to; this.settle(); }
  }

  // Applies the fade level, and acts once a fade-out is complete.
  settle() {
    if (this.audio) this.audio.volume = this.volume * this.level * this.level;
    if (this.level > 0 || !this.then) return;
    const then = this.then;
    this.pauseNow();
    if (then === 'switch') this.kick();
  }

  setVolume(gain) {
    this.volume = gain;
    if (this.audio) this.audio.volume = gain * this.level * this.level;
  }

  pauseNow() {
    this.playing = false;
    this.then = null;
    this.level = this.target = 0;
    if (this.audio) { this.audio.volume = 0; this.audio.pause(); }
  }

  onVisibility() {
    if (document.hidden) { if (this.playing) this.pauseNow(); return; }
    this.held = false;
    this.kick();
  }

  // Called every frame with real (not game) seconds.
  update(dt) {
    if (this.gap > 0) {
      this.gap -= dt;
      if (this.gap <= 0) { this.gap = 0; this.kick(); }
    }
    if (this.level === this.target) return;
    this.level = this.level < this.target ? Math.min(this.target, this.level + this.rate * dt) : Math.max(this.target, this.level - this.rate * dt);
    this.settle();
  }
}
