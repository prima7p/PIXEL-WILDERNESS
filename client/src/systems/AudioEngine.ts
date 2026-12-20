import { DEFAULT_SETTINGS } from '../core/constants.ts';
import type { GameSettings } from '../core/types.ts';

/**
 * 16-bit Retro Web Audio Synthesizer for per-biome BGM, weather wind/rain,
 * and gameplay sound effects (zero external assets required).
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private currentBiome = 'green_forest';
  private bgmTimer: number | null = null;
  private step = 0;

  private readonly melodies: Record<string, number[]> = {
    green_forest: [64, 67, 69, 72, 69, 67, 64, 62, 64, 67, 71, 72, 74, 72, 69, 67],
    snow_mountain: [72, 76, 79, 76, 74, 72, 71, 67, 69, 72, 76, 74, 72, 69, 67, 64],
    desert: [62, 63, 66, 69, 66, 63, 62, 57, 62, 66, 69, 70, 69, 66, 63, 62],
    dark_swamp: [55, 58, 60, 58, 55, 54, 55, 51, 55, 58, 61, 60, 58, 55, 53, 51],
    ancient_dungeon: [52, 55, 59, 64, 63, 59, 55, 52, 53, 57, 60, 65, 64, 60, 57, 52]
  };

  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  updateSettings(next: Partial<GameSettings>): void {
    Object.assign(this.settings, next);
  }

  setBiome(biome: string): void {
    if (this.melodies[biome]) this.currentBiome = biome;
  }

  startBgm(): void {
    if (this.bgmTimer !== null) return;
    this.bgmTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.settings.muted) return;
      const vol = this.settings.masterVolume * this.settings.bgmVolume * 0.1;
      if (vol <= 0.001) return;
      const notes = this.melodies[this.currentBiome] || this.melodies.green_forest;
      const midi = notes[this.step % notes.length];
      this.step++;
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      this._tone(freq, 0.24, this.currentBiome === 'snow_mountain' ? 'sine' : 'triangle', vol, 0);
      if (this.step % 4 === 1) {
        this._tone(freq * 0.5, 0.4, 'square', vol * 0.35, 0);
      }
    }, 340);
  }

  stopBgm(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  playSfx(name: string): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.settings.muted) return;
    const v = this.settings.masterVolume * this.settings.sfxVolume * 0.24;
    if (v <= 0.002) return;

    switch (name) {
      case 'attack': this._sweep(380, 140, 0.11, 'sawtooth', v * 0.8); break;
      case 'bow': this._sweep(680, 260, 0.12, 'triangle', v * 0.7); break;
      case 'gather':
        this._tone(210, 0.08, 'square', v * 0.65, 0);
        this._tone(320, 0.06, 'triangle', v * 0.5, 0.04);
        break;
      case 'build':
        this._tone(260, 0.07, 'square', v * 0.7, 0);
        this._tone(440, 0.09, 'square', v * 0.7, 0.07);
        break;
      case 'hurt': this._sweep(240, 90, 0.18, 'sawtooth', v); break;
      case 'loot':
        this._tone(587, 0.07, 'triangle', v * 0.7, 0);
        this._tone(880, 0.11, 'triangle', v * 0.8, 0.06);
        break;
      case 'heal':
        this._tone(523, 0.09, 'sine', v * 0.7, 0);
        this._tone(659, 0.09, 'sine', v * 0.7, 0.08);
        this._tone(784, 0.14, 'sine', v * 0.8, 0.16);
        break;
      case 'levelup':
        [523, 659, 784, 1046].forEach((f, idx) => this._tone(f, 0.13, 'square', v * 0.75, idx * 0.09));
        break;
      case 'tower_cannon': this._sweep(140, 40, 0.24, 'sawtooth', v * 0.9); break;
      case 'tower_magic': this._sweep(520, 980, 0.14, 'sine', v * 0.55); break;
      case 'tower_ice': this._sweep(950, 620, 0.13, 'sine', v * 0.5); break;
      case 'tower_fire': this._sweep(280, 110, 0.18, 'sawtooth', v * 0.65); break;
      case 'tower_tesla': this._sweep(1200, 340, 0.12, 'square', v * 0.55); break;
      case 'boss_skill': this._sweep(220, 55, 0.45, 'sawtooth', v); break;
      default: this._tone(540, 0.045, 'square', v * 0.45, 0); break;
    }
  }

  private _tone(freq: number, dur: number, type: OscillatorType, vol: number, delay: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private _sweep(start: number, end: number, dur: number, type: OscillatorType, vol: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(start, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, end), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
}
