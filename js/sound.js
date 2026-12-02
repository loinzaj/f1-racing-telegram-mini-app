// Sound: fully synthesised WebAudio (no external audio files).
// F1-style engine (oscillator + filtered noise, pitch follows RPM/speed),
// brake squeal, tyre scrub, collision thud, countdown beeps + GO tone,
// and a light ambient synth loop on the home screen (stops at race start).
// Pausing on visibility hidden never touches race data.
'use strict';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineNoise = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.squealOsc = null;
    this.squealGain = null;
    this.scrubGain = null;
    this.musicTimer = null;
    this.musicNodes = [];
    this.enabled = true;
    this.raceRunning = false;
  }

  // Must be called from a user gesture at least once.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this._buildEngine();
      this._buildSqueal();
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend().catch(() => {});
        else this.ctx.resume().catch(() => {});
      });
      return true;
    } catch (e) { return false; }
  }

  _noiseBuffer() {
    const len = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _buildEngine() {
    const ctx = this.ctx;
    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 60;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 30;
    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseBuffer();
    noise.loop = true;
    this.engineNoise = noise;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 900;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.35;
    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    noise.connect(noiseGain);
    noiseGain.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc1.start();
    this.engineOsc2.start();
    noise.start();
  }

  _buildSqueal() {
    const ctx = this.ctx;
    this.squealOsc = ctx.createOscillator();
    this.squealOsc.type = 'sine';
    this.squealOsc.frequency.value = 1150;
    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0;
    this.squealOsc.connect(this.squealGain);
    this.squealGain.connect(this.master);
    this.squealOsc.start();
    // Tyre scrub reuses a second noise path through a bandpass.
    const scrub = ctx.createBufferSource();
    scrub.buffer = this._noiseBuffer();
    scrub.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 800; bp.Q.value = 1.2;
    this.scrubGain = ctx.createGain();
    this.scrubGain.gain.value = 0;
    scrub.connect(bp); bp.connect(this.scrubGain); this.scrubGain.connect(this.master);
    scrub.start();
  }

  // rpm01: 0..1, speed01: 0..1. Called every frame while racing.
  setEngine(rpm01, speed01) {
    if (!this.ctx || !this.raceRunning) return;
    const t = this.ctx.currentTime;
    const freq = 55 + rpm01 * 220 + speed01 * 60;
    this.engineOsc1.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + rpm01 * 2600, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.05 + speed01 * 0.11 + rpm01 * 0.04, t, 0.1);
  }

  setBrakeSqueal(on) {
    if (!this.ctx) return;
    this.squealGain.gain.setTargetAtTime(on ? 0.05 : 0, this.ctx.currentTime, 0.06);
  }

  setScrub(on) {
    if (!this.ctx) return;
    this.scrubGain.gain.setTargetAtTime(on ? 0.06 : 0, this.ctx.currentTime, 0.08);
  }

  startRaceSound() {
    this.stopMusic();
    this.raceRunning = true;
    if (this.ctx) this.engineGain.gain.setTargetAtTime(0.06, this.ctx.currentTime, 0.1);
  }

  stopRaceSound() {
    this.raceRunning = false;
    if (!this.ctx) return;
    this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
    this.squealGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    this.scrubGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }

  beep(freq, durMs, type) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + durMs / 1000);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + durMs / 1000 + 0.02);
  }

  countdownBeep() { this.beep(440, 180); }
  goTone() { this.beep(880, 450, 'triangle'); }

  thud() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.22);
  }

  // Light ambient loop for the home screen: slow synth pad + arpeggio.
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    const padNotes = [110, 164.8, 220, 261.6];
    let step = 0;
    this.musicTimer = setInterval(() => {
      if (!this.ctx || this.raceRunning) return;
      const freq = padNotes[step % padNotes.length] * 2;
      this.beep(freq, 900, 'sine');
      if (step % 2 === 0) this.beep(freq * 1.5, 500, 'triangle');
      step++;
    }, 450);
  }

  stopMusic() {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
}

export const sound = new SoundEngine();
