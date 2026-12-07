// audio.js — the music for the cow rave, made live with the Web Audio API.
//
// There is no music file: kick, hi-hat, clap, bass and pads are synthesized
// from oscillators and noise, so there is nothing to license. The song is a
// loop of 16 bars in four sections that the light show follows:
//   bars 0-3  WARM UP    kick + bass
//   bars 4-7  BUILD      + hats + claps + rising noise sweep
//   bars 8-11 DROP       everything, 16th-note hats
//   bars 12-15 BREAKDOWN no kick, soft pads
//
// You can also load your own song. Then beats are detected from bass energy.
//
// The light show asks two things every frame:
//   pollBeats(callback)  -> calls callback(beatNumber) for every beat that has started
//   getEnergy()          -> 0..1 loudness of the low frequencies right now

export const BPM = 124;
export const SECTIONS = ['WARM UP', 'BUILD', 'DROP', 'BREAKDOWN'];
export function sectionOfBeat(beat) {
  return Math.floor(((beat % 64) + 64) % 64 / 16);
}

const SECONDS_PER_BEAT = 60 / BPM;
const STEP = SECONDS_PER_BEAT / 4;          // one 16th note
const BASS_NOTES = [55.0, 55.0, 43.65, 49.0]; // A1, A1, F1, G1 (one per bar)
const PAD_CHORDS = [[220, 261.6, 329.6], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];

export class RaveAudio {
  constructor() {
    this.ctx = null;
    this.mode = 'silent';    // 'silent' | 'synth' | 'song'
    this.beatQueue = [];     // synth: { time, beat } waiting to be announced
    this.silentStart = performance.now() / 1000;
    this.lastSilentBeat = -1;
    this.lastOnset = 0;
    this.songBeat = 0;
    this.energyAvg = 0;
  }

  _init() {
    if (this.ctx) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.7;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.freq = new Uint8Array(this.analyser.frequencyBinCount);
    this.master.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    // one second of white noise, reused by hats, claps and sweeps
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  setVolume(v) { if (this.master) this.master.gain.value = v; }

  /** Start the built-in beat. Must be called from a click (browser autoplay rules). */
  startSynth() {
    this._init();
    this.ctx.resume();
    this.stopSong();
    this.mode = 'synth';
    this.step = 0;
    this.nextStepTime = this.ctx.currentTime + 0.1;
    this.beatQueue = [];
    clearInterval(this.timer);
    this.timer = setInterval(() => this._schedule(), 25);
  }

  stop() {
    clearInterval(this.timer);
    this.stopSong();
    this.mode = 'silent';
    this.silentStart = performance.now() / 1000;
    this.lastSilentBeat = -1;
  }

  /** Play a user-chosen audio file instead of the synth. */
  playSong(file) {
    this._init();
    this.ctx.resume();
    clearInterval(this.timer);
    this.stopSong();
    this.songEl = new Audio(URL.createObjectURL(file));
    this.songEl.loop = true;
    this.songSource = this.ctx.createMediaElementSource(this.songEl);
    this.songSource.connect(this.master);
    this.songEl.play();
    this.mode = 'song';
    this.songBeat = 0;
  }

  stopSong() {
    if (this.songEl) {
      this.songEl.pause();
      this.songSource.disconnect();
      this.songEl = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Beat clock
  // ---------------------------------------------------------------------------
  pollBeats(onBeat) {
    if (this.mode === 'synth') {
      const now = this.ctx.currentTime;
      while (this.beatQueue.length && this.beatQueue[0].time <= now) {
        onBeat(this.beatQueue.shift().beat);
      }
    } else if (this.mode === 'song') {
      // onset detection: bass energy jumps well above its running average
      const e = this.getEnergy();
      const now = this.ctx.currentTime;
      if (e > this.energyAvg * 1.25 + 0.08 && now - this.lastOnset > 0.28) {
        this.lastOnset = now;
        onBeat(this.songBeat++);
      }
      this.energyAvg = this.energyAvg * 0.95 + e * 0.05;
    } else {
      const t = performance.now() / 1000 - this.silentStart;
      const beat = Math.floor(t / SECONDS_PER_BEAT);
      if (beat !== this.lastSilentBeat) {
        this.lastSilentBeat = beat;
        onBeat(beat);
      }
    }
  }

  /** Low-frequency loudness 0..1 (fake pulse when silent). */
  getEnergy() {
    if (this.mode === 'silent' || !this.analyser) {
      const t = performance.now() / 1000 - this.silentStart;
      const phase = (t / SECONDS_PER_BEAT) % 1;
      return Math.exp(-phase * 5) * 0.8;
    }
    this.analyser.getByteFrequencyData(this.freq);
    let sum = 0;
    const bins = 8; // ~0-350 Hz
    for (let i = 1; i <= bins; i++) sum += this.freq[i];
    return sum / (bins * 255);
  }

  // ---------------------------------------------------------------------------
  // Synth: look-ahead scheduler (schedules notes ~0.1 s in the future so timing
  // stays tight even if the page is busy drawing)
  // ---------------------------------------------------------------------------
  _schedule() {
    while (this.nextStepTime < this.ctx.currentTime + 0.12) {
      this._playStep(this.step, this.nextStepTime);
      this.nextStepTime += STEP;
      this.step++;
    }
  }

  _playStep(step, t) {
    const beat = Math.floor(step / 4);
    const inBeat = step % 4;
    const bar = Math.floor(beat / 4) % 16;
    const section = sectionOfBeat(beat);
    const barInSong = Math.floor(beat / 4);

    if (inBeat === 0) this.beatQueue.push({ time: t, beat });

    if (section !== 3 && inBeat === 0) this._kick(t);
    if ((section === 1 || section === 2) && inBeat === 2) this._hat(t, 0.25);
    if (section === 2 && (inBeat === 1 || inBeat === 3)) this._hat(t, 0.12);
    if ((section === 1 || section === 2) && inBeat === 0 && beat % 2 === 1) this._clap(t);
    if (section !== 3 && inBeat === 2) this._bass(t, BASS_NOTES[barInSong % 4]);
    if (section === 2 && inBeat === 3 && beat % 2 === 0) this._bass(t, BASS_NOTES[barInSong % 4] * 2);
    if (section === 3 && step % 16 === 0) this._pad(t, PAD_CHORDS[barInSong % 4]);
    if (section === 0 && step % 32 === 0) this._pad(t, PAD_CHORDS[barInSong % 4], 0.04);
    if (bar === 7 && step % 16 === 0) this._sweep(t, SECONDS_PER_BEAT * 4);
  }

  _kick(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(1.0, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.4);
  }

  _noiseHit(t, dur, gain, type, freq) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }

  _hat(t, gain) { this._noiseHit(t, 0.05, gain, 'highpass', 8000); }
  _clap(t) { this._noiseHit(t, 0.18, 0.5, 'bandpass', 1500); }

  _bass(t, freq) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(f).connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.25);
  }

  _pad(t, chord, level = 0.06) {
    const ctx = this.ctx;
    const dur = SECONDS_PER_BEAT * 4;
    for (const freq of chord) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(level, t + dur * 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.master);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }

  _sweep(t, dur) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(6000, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.01);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
  }
}
