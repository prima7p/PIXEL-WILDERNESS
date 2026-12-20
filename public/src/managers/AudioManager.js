import { DEFAULT_SETTINGS } from '../config/clientConfig.js';

/**
 * 64-Bit Multi-Channel Stereo Web Audio Synthesizer:
 * - Warm stereo echo/reverb bus (DelayNode + low-pass feedback)
 * - 3-layer per-biome BGM (Detuned Pad Chords + Filtered Lead + Sub-Bass/Percussion)
 * - Dynamic Blood Moon Siege Battle Theme
 * - Rich layered gameplay & weather SFX (works 100% offline with zero external MP3s).
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.reverbSend = null;
    this.settings = { ...DEFAULT_SETTINGS };
    this.currentBiome = 'green_forest';
    this.bloodMoonActive = false;
    this.bgmTimer = null;
    this.stepIndex = 0;
    this.weatherNoise = null;
    this.weatherGain = null;

    // 64-bit rich modal arpeggios & harmonic pad root progressions per biome + Blood Moon
    this.tracks = {
      green_forest: {
        lead: [64, 67, 71, 72, 74, 72, 71, 67, 64, 69, 72, 76, 74, 72, 69, 67],
        chords: [[48, 55, 60], [53, 57, 60], [55, 59, 62], [52, 55, 59]],
        wave: 'triangle',
        tempoMs: 280
      },
      snow_mountain: {
        lead: [72, 76, 79, 83, 79, 76, 74, 71, 69, 72, 76, 79, 76, 74, 71, 67],
        chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
        wave: 'sine',
        tempoMs: 310
      },
      desert: {
        lead: [62, 63, 66, 69, 70, 69, 66, 63, 62, 66, 69, 74, 70, 69, 66, 62],
        chords: [[50, 57, 62], [51, 58, 63], [50, 54, 57], [45, 52, 57]],
        wave: 'sawtooth',
        tempoMs: 270
      },
      dark_swamp: {
        lead: [55, 58, 60, 62, 60, 58, 54, 55, 51, 55, 58, 61, 60, 58, 54, 51],
        chords: [[43, 46, 50], [44, 48, 51], [42, 46, 49], [43, 46, 50]],
        wave: 'triangle',
        tempoMs: 320
      },
      ancient_dungeon: {
        lead: [52, 55, 59, 64, 63, 59, 55, 52, 53, 57, 60, 65, 64, 60, 57, 52],
        chords: [[40, 47, 52], [41, 48, 53], [43, 50, 55], [39, 47, 51]],
        wave: 'sawtooth',
        tempoMs: 250
      },
      blood_moon: {
        lead: [57, 60, 64, 65, 64, 60, 62, 57, 57, 60, 65, 69, 68, 64, 60, 59],
        chords: [[45, 52, 57], [46, 53, 58], [44, 52, 56], [45, 52, 57]],
        wave: 'sawtooth',
        tempoMs: 210
      }
    };
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master bus + warm 64-bit console stereo echo bus
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1;
      this.masterGain.connect(this.ctx.destination);

      const delay = this.ctx.createDelay(0.6);
      delay.delayTime.value = 0.24;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.28;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2100;

      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.34;
      this.reverbSend.connect(delay);
      delay.connect(lp);
      lp.connect(fb);
      fb.connect(delay);
      lp.connect(this.masterGain);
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
    if (this.tracks[biomeId]) {
      this.currentBiome = biomeId;
    }
  }

  setBloodMoon(active) {
    const next = Boolean(active);
    if (next !== this.bloodMoonActive) {
      this.bloodMoonActive = next;
      if (this.bgmTimer) {
        this.stopBgm();
        this.startBgm();
      }
    }
  }

  _midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  startBgm() {
    if (this.bgmTimer) return;
    const activeTrackKey = this.bloodMoonActive ? 'blood_moon' : this.currentBiome;
    const initialTempo = this.tracks[activeTrackKey]?.tempoMs || 280;

    this.bgmTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.settings.muted) return;
      const vol = this.settings.masterVolume * this.settings.bgmVolume * 0.105;
      if (vol <= 0.001) return;

      const track = this.tracks[this.bloodMoonActive ? 'blood_moon' : this.currentBiome] || this.tracks.green_forest;
      const step = this.stepIndex++;
      const midi = track.lead[step % track.lead.length];

      // 1. Expressive filtered lead melody (sent through stereo echo bus!)
      this._playFilteredVoice({
        freq: this._midiToFreq(midi),
        duration: 0.28,
        type: track.wave,
        cutoff: this.bloodMoonActive ? 2600 : 1850,
        volume: vol,
        sendReverb: true
      });

      // 2. Warm 64-bit detuned stereo pad chord every 4 beats
      if (step % 4 === 0) {
        const chord = track.chords[Math.floor(step / 4) % track.chords.length];
        for (const note of chord) {
          this._playFilteredVoice({
            freq: this._midiToFreq(note),
            detune: (note % 2 === 0 ? 5 : -5),
            duration: 1.08,
            type: 'triangle',
            cutoff: 900,
            volume: vol * 0.34,
            attack: 0.08,
            sendReverb: true
          });
        }
        // Deep sub-bass anchor
        this._playFilteredVoice({
          freq: this._midiToFreq(chord[0] - 12),
          duration: 0.55,
          type: 'sine',
          cutoff: 420,
          volume: vol * 0.72
        });
      }

      // 3. Driving bass/pulse during Blood Moon or Ancient Dungeon
      if ((this.bloodMoonActive || this.currentBiome === 'ancient_dungeon') && step % 2 === 1) {
        const chord = track.chords[Math.floor(step / 4) % track.chords.length];
        this._playFilteredVoice({
          freq: this._midiToFreq(chord[0] - 12),
          duration: 0.16,
          type: 'sawtooth',
          cutoff: 520,
          volume: vol * 0.42
        });
      }
    }, initialTempo);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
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
      gain.connect(this.masterGain || this.ctx.destination);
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
        this._playSweep(420, 130, 0.12, 'sawtooth', v * 0.8);
        break;
      case 'bow':
        this._playSweep(740, 240, 0.13, 'triangle', v * 0.72);
        break;
      case 'gather':
        this._playTone({ freq: 220, duration: 0.08, type: 'triangle', volume: v * 0.65 });
        this._playTone({ freq: 340, duration: 0.07, type: 'sine', volume: v * 0.55, delay: 0.04 });
        break;
      case 'build':
        this._playTone({ freq: 260, duration: 0.08, type: 'triangle', volume: v * 0.72 });
        this._playTone({ freq: 520, duration: 0.11, type: 'triangle', volume: v * 0.75, delay: 0.06, reverb: true });
        break;
      case 'hit':
        this._playSweep(190, 70, 0.1, 'square', v * 0.72);
        break;
      case 'hurt':
        this._playSweep(240, 82, 0.19, 'sawtooth', v);
        break;
      case 'loot':
        this._playTone({ freq: 587, duration: 0.08, type: 'triangle', volume: v * 0.7, reverb: true });
        this._playTone({ freq: 880, duration: 0.14, type: 'sine', volume: v * 0.82, delay: 0.06, reverb: true });
        break;
      case 'heal':
        [523, 659, 784, 1046].forEach((f, idx) => {
          this._playTone({ freq: f, duration: 0.14, type: 'sine', volume: v * 0.68, delay: idx * 0.06, reverb: true });
        });
        break;
      case 'levelup':
        [523, 659, 784, 1046, 1318].forEach((f, idx) => {
          this._playTone({ freq: f, duration: 0.18, type: 'triangle', volume: v * 0.78, delay: idx * 0.08, reverb: true });
        });
        break;
      case 'tower_arrow':
        this._playSweep(800, 420, 0.08, 'triangle', v * 0.44);
        break;
      case 'tower_cannon':
        this._playSweep(140, 36, 0.28, 'sawtooth', v * 0.96);
        this._playSweep(90, 28, 0.32, 'sine', v * 0.85);
        break;
      case 'tower_magic':
        this._playSweep(520, 1040, 0.16, 'sine', v * 0.58, true);
        break;
      case 'tower_ice':
        this._playSweep(1020, 620, 0.14, 'sine', v * 0.52, true);
        break;
      case 'tower_fire':
        this._playSweep(290, 95, 0.2, 'sawtooth', v * 0.65);
        break;
      case 'tower_tesla':
        this._playSweep(1320, 340, 0.13, 'square', v * 0.55, true);
        break;
      case 'boss_skill':
        this._playSweep(210, 48, 0.5, 'sawtooth', v, true);
        break;
      case 'skill':
        this._playTone({ freq: 440, duration: 0.1, type: 'triangle', volume: v * 0.82, reverb: true });
        this._playSweep(540, 1180, 0.2, 'sine', v * 0.85, true);
        break;
      case 'synergy':
        this._playTone({ freq: 784, duration: 0.09, type: 'triangle', volume: v * 0.7, reverb: true });
        this._playTone({ freq: 1175, duration: 0.16, type: 'sine', volume: v * 0.82, delay: 0.05, reverb: true });
        break;
      case 'trap':
        this._playSweep(340, 110, 0.1, 'square', v * 0.55);
        break;
      case 'raid_alarm':
        this._playSweep(190, 105, 0.32, 'sawtooth', v * 0.85, true);
        this._playTone({ freq: 146, duration: 0.32, type: 'sawtooth', volume: v * 0.75, delay: 0.22, reverb: true });
        break;
      case 'start_enter':
        // Lush 64-bit console start chord (C-E-G-B-D shimmer with stereo echo)
        [261.6, 329.6, 392.0, 493.9, 587.3, 784.0].forEach((f, idx) => {
          this._playTone({ freq: f, duration: 0.42, type: idx < 2 ? 'triangle' : 'sine', volume: v * 0.65, delay: idx * 0.055, reverb: true });
        });
        break;
      case 'ui_click':
      default:
        this._playTone({ freq: 580, duration: 0.045, type: 'triangle', volume: v * 0.45 });
        break;
    }
  }

  _playFilteredVoice({ freq, detune = 0, duration = 0.25, type = 'triangle', cutoff = 1800, volume = 0.1, attack = 0.015, sendReverb = false }) {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (detune) osc.detune.setValueAtTime(detune, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(220, cutoff * 0.45), t + duration);

    gain.gain.setValueAtTime(0.0005, t);
    gain.gain.linearRampToValueAtTime(volume, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0006, t + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain || this.ctx.destination);
    if (sendReverb && this.reverbSend) gain.connect(this.reverbSend);

    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  _playTone({ freq, duration, type = 'square', volume = 0.1, delay = 0, reverb = false }) {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    osc.connect(gain);
    gain.connect(this.masterGain || this.ctx.destination);
    if (reverb && this.reverbSend) gain.connect(this.reverbSend);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  _playSweep(startFreq, endFreq, duration, type, volume, reverb = false) {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    osc.connect(gain);
    gain.connect(this.masterGain || this.ctx.destination);
    if (reverb && this.reverbSend) gain.connect(this.reverbSend);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }
}
