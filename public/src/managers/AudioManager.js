import { DEFAULT_SETTINGS } from '../config/clientConfig.js';

/**
 * 16-bit Retro Web Audio Synthesizer for per-biome BGM, ambient weather,
 * and crisp gameplay sound effects (works offline with zero external audio files).
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.settings = { ...DEFAULT_SETTINGS };
    this.currentBiome = 'green_forest';
    this.bgmTimer = null;
    this.stepIndex = 0;
    this.weatherNoise = null;
    this.weatherGain = null;

    // Pentatonic / modal retro loops per biome (MIDI note numbers)
    this.melodies = {
      green_forest: [64, 67, 69, 72, 69, 67, 64, 62, 64, 67, 71, 72, 74, 72, 69, 67],
      snow_mountain: [72, 76, 79, 76, 74, 72, 71, 67, 69, 72, 76, 74, 72, 69, 67, 64],
      desert: [62, 63, 66, 69, 66, 63, 62, 57, 62, 66, 69, 70, 69, 66, 63, 62],
      dark_swamp: [55, 58, 60, 58, 55, 54, 55, 51, 55, 58, 61, 60, 58, 55, 53, 51],
      ancient_dungeon: [52, 55, 59, 64, 63, 59, 55, 52, 53, 57, 60, 65, 64, 60, 57, 52]
    };
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  updateSettings(partial) {
    Object.assign(this.settings, partial);
    if (this.weatherGain && this.ctx) {
      const vol = this.settings.muted ? 0 : this.settings.masterVolume * this.settings.bgmVolume * 0.14;
      this.weatherGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.1);
    }
  }

  setBiome(biomeId) {
    if (this.melodies[biomeId]) {
      this.currentBiome = biomeId;
    }
  }

  startBgm() {
    if (this.bgmTimer) return;
    this.bgmTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.settings.muted) return;
      const vol = this.settings.masterVolume * this.settings.bgmVolume * 0.11;
      if (vol <= 0.001) return;

      const notes = this.melodies[this.currentBiome] || this.melodies.green_forest;
      const midi = notes[this.stepIndex % notes.length];
      this.stepIndex++;

      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      this._playTone({
        freq,
        duration: 0.24,
        type: this.currentBiome === 'snow_mountain' ? 'sine' : 'triangle',
        volume: vol
      });

      // Soft bass pulse every 4 beats
      if (this.stepIndex % 4 === 1) {
        const bassFreq = freq * 0.5;
        this._playTone({ freq: bassFreq, duration: 0.42, type: 'square', volume: vol * 0.35 });
      }
    }, 340);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.setWeatherAmbience('clear');
  }

  setWeatherAmbience(weather) {
    if (!this.ctx) return;
    const active = weather === 'rain' || weather === 'snow' || weather === 'sandstorm';
    if (!active && this.weatherNoise) {
      try { this.weatherNoise.stop(); } catch {}
      this.weatherNoise = null;
      this.weatherGain = null;
      return;
    }
    if (active && !this.weatherNoise && this.ctx.state === 'running') {
      const bufferSize = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = weather === 'rain' ? 1400 : 520;

      const gain = this.ctx.createGain();
      gain.gain.value = this.settings.muted ? 0 : this.settings.masterVolume * this.settings.bgmVolume * 0.12;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();

      this.weatherNoise = src;
      this.weatherGain = gain;
    }
  }

  playSfx(name) {
    if (!this.ctx || this.ctx.state !== 'running' || this.settings.muted) return;
    const v = this.settings.masterVolume * this.settings.sfxVolume * 0.25;
    if (v <= 0.002) return;

    switch (name) {
      case 'attack':
        this._playSweep(380, 140, 0.11, 'sawtooth', v * 0.8);
        break;
      case 'bow':
        this._playSweep(680, 260, 0.12, 'triangle', v * 0.7);
        break;
      case 'gather':
        this._playTone({ freq: 210, duration: 0.08, type: 'square', volume: v * 0.65 });
        this._playTone({ freq: 320, duration: 0.06, type: 'triangle', volume: v * 0.5, delay: 0.04 });
        break;
      case 'build':
        this._playTone({ freq: 260, duration: 0.07, type: 'square', volume: v * 0.7 });
        this._playTone({ freq: 440, duration: 0.09, type: 'square', volume: v * 0.7, delay: 0.07 });
        break;
      case 'hit':
        this._playSweep(180, 75, 0.09, 'square', v * 0.75);
        break;
      case 'hurt':
        this._playSweep(240, 90, 0.18, 'sawtooth', v);
        break;
      case 'loot':
        this._playTone({ freq: 587, duration: 0.07, type: 'triangle', volume: v * 0.7 });
        this._playTone({ freq: 880, duration: 0.11, type: 'triangle', volume: v * 0.8, delay: 0.06 });
        break;
      case 'heal':
        this._playTone({ freq: 523, duration: 0.09, type: 'sine', volume: v * 0.7 });
        this._playTone({ freq: 659, duration: 0.09, type: 'sine', volume: v * 0.7, delay: 0.08 });
        this._playTone({ freq: 784, duration: 0.15, type: 'sine', volume: v * 0.8, delay: 0.16 });
        break;
      case 'levelup':
        [523, 659, 784, 1046].forEach((f, idx) => {
          this._playTone({ freq: f, duration: 0.13, type: 'square', volume: v * 0.75, delay: idx * 0.09 });
        });
        break;
      case 'tower_arrow':
        this._playSweep(760, 420, 0.08, 'triangle', v * 0.45);
        break;
      case 'tower_cannon':
        this._playSweep(140, 40, 0.24, 'sawtooth', v * 0.95);
        break;
      case 'tower_magic':
        this._playSweep(520, 980, 0.14, 'sine', v * 0.55);
        break;
      case 'tower_ice':
        this._playSweep(950, 620, 0.13, 'sine', v * 0.5);
        break;
      case 'tower_fire':
        this._playSweep(280, 110, 0.18, 'sawtooth', v * 0.65);
        break;
      case 'tower_tesla':
        this._playSweep(1200, 340, 0.12, 'square', v * 0.55);
        break;
      case 'boss_skill':
        this._playSweep(220, 55, 0.45, 'sawtooth', v);
        break;
      case 'ui_click':
      default:
        this._playTone({ freq: 540, duration: 0.045, type: 'square', volume: v * 0.45 });
        break;
    }
  }

  _playTone({ freq, duration, type = 'square', volume = 0.1, delay = 0 }) {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  _playSweep(startFreq, endFreq, duration, type, volume) {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }
}
