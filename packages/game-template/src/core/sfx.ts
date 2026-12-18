import { loadJSON, saveJSON } from './storage';

/**
 * 合成音效（WebAudio），不需要音频文件，首包零成本。
 * 内容组以后可以换成真实音频：保持 Sfx.play(name) 这个接口即可。
 */
export type SfxName =
  'click' | 'jump' | 'jump2' | 'coin' | 'hit' | 'revive' | 'win' | 'tick' | 'lose';

// 和大厅、games/_kit 共用同一个键：大厅里静音后游戏也静音
const MUTE_KEY = 'khelo:muted';

class SfxPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = loadJSON<boolean>(MUTE_KEY, false);

  /** 浏览器要求用户手势后才能出声：在第一次点击时调用。 */
  unlock() {
    if (!this.ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.4);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    saveJSON(MUTE_KEY, m);
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master!);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private burst(dur: number, vol: number, cutoff: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, ctx.currentTime);
    f.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start();
    src.stop(ctx.currentTime + dur);
  }

  play(name: SfxName) {
    if (!this.ctx || !this.master || this.muted) return;
    switch (name) {
      case 'click':
        this.tone('triangle', 660, 880, 0.07, 0.25);
        break;
      case 'tick':
        this.tone('square', 520, 500, 0.05, 0.12);
        break;
      case 'jump':
        this.tone('sine', 320, 760, 0.16, 0.3);
        break;
      case 'jump2':
        this.tone('sine', 480, 1100, 0.16, 0.28);
        this.tone('triangle', 960, 1500, 0.1, 0.1, 0.03);
        break;
      case 'coin':
        this.tone('square', 988, 988, 0.06, 0.14);
        this.tone('square', 1319, 1319, 0.14, 0.14, 0.06);
        break;
      case 'hit':
        this.burst(0.3, 0.6, 2400);
        this.tone('sawtooth', 220, 50, 0.32, 0.4);
        break;
      case 'lose':
        [392, 330, 262, 196].forEach((f, i) =>
          this.tone('triangle', f, f * 0.97, 0.22, 0.25, i * 0.16),
        );
        break;
      case 'revive':
        [523, 659, 784, 1047, 1319].forEach((f, i) =>
          this.tone('triangle', f, f, 0.18, 0.25, i * 0.07),
        );
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.tone('square', f, f, 0.16, 0.14, i * 0.11));
        this.tone('triangle', 1047, 1047, 0.5, 0.25, 0.44);
        this.tone('triangle', 1319, 1319, 0.5, 0.18, 0.44);
        break;
    }
  }
}

export const Sfx = new SfxPlayer();
