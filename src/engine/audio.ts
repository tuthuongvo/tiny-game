import type { GameEvent } from '../game/world';

export type SoundName =
  | 'shot' | 'enemyShot' | 'heavy' | 'explosion' | 'hit' | 'pickup' | 'death' | 'good' | 'win' | 'lose' | 'boss' | 'crush' | 'click' | 'strike' | 'beep' | 'ping' | 'flame' | 'swish';

/** Chọn âm thanh cho một sự kiện game (null nếu không có âm). */
export function soundForEvent(e: GameEvent): SoundName | null {
  switch (e.type) {
    case 'shot': return e.heavy ? 'heavy' : e.team === 'player' ? 'shot' : 'enemyShot';
    case 'explosion': return 'explosion';
    case 'hit': return 'hit';
    case 'death': return 'death';
    case 'pickup': return 'pickup';
    case 'rescue':
    case 'revive':
    case 'board':
    case 'dismount': return 'good';
    case 'crush': return 'crush';
    case 'bossPhase': return 'boss';
    case 'heal': return 'good';
    case 'strikeCalled': return 'strike';
    case 'destroyed': return e.kind === 'barrel' ? null : 'crush';
    case 'reinforce': return 'boss';
    case 'bombPlanted': return 'good';
    case 'aim': return 'hit';
    case 'fuse': return 'beep';
    case 'blocked': return 'ping';
    case 'flame': return 'flame';
    case 'barrage': return 'strike';
    case 'enemyHeal': return null;
    case 'mortar': return 'heavy';
    case 'reveal': return 'swish';
    case 'survivalWave': return 'boss';
    case 'waveCleared': return 'win';
    case 'tutorialStep': return 'good';
    case 'win': return 'win';
    case 'lose': return 'lose';
  }
}

/** Khoảng cách tối thiểu (giây) giữa hai lần phát cùng một âm, để tránh chồng âm. */
const MIN_GAP: Record<SoundName, number> = {
  shot: 0.07, enemyShot: 0.09, heavy: 0.1, explosion: 0.08, hit: 0.06, pickup: 0.05, death: 0.08, good: 0.1,
  win: 0.5, lose: 0.5, boss: 0.5, crush: 0.15, click: 0.03, strike: 0.5, beep: 0.15, ping: 0.06, flame: 0.22, swish: 0.2,
};

const NOTES = [110, 130.81, 146.83, 164.81, 146.83, 130.81, 98, 110];

/** Âm thanh tạo bằng Web Audio, không dùng file ngoài. */
export class AudioService {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private volume = 0.6;
  private muted = false;
  private last = new Map<SoundName, number>();
  private musicTimer: number | null = null;
  private nextNote = 0;
  private noteIndex = 0;

  /** Phải gọi sau một thao tác của người dùng thì trình duyệt mới cho phát. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.noise = this.makeNoise(this.ctx);
      this.applyVolume();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  configure(volume: number, muted: boolean): void {
    this.volume = volume;
    this.muted = muted;
    this.applyVolume();
  }

  private applyVolume(): void {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  play(name: SoundName): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - (this.last.get(name) ?? -1) < MIN_GAP[name]) return;
    this.last.set(name, now);
    switch (name) {
      case 'shot': this.burst(now, 0.06, 2500, 0.16); break;
      case 'enemyShot': this.burst(now, 0.08, 1200, 0.12); break;
      case 'heavy': this.burst(now, 0.25, 500, 0.3); this.tone(now, 'square', 140, 40, 0.2, 0.2); break;
      case 'explosion': this.burst(now, 0.7, 400, 0.45); this.tone(now, 'sine', 90, 28, 0.6, 0.4); break;
      case 'hit': this.tone(now, 'square', 600, 300, 0.04, 0.05); break;
      case 'pickup': this.tone(now, 'sine', 700, 1100, 0.1, 0.15); this.tone(now + 0.08, 'sine', 1000, 1500, 0.12, 0.15); break;
      case 'death': this.burst(now, 0.2, 800, 0.2); this.tone(now, 'sawtooth', 300, 80, 0.25, 0.12); break;
      case 'good': [523, 659, 784].forEach((f, i) => this.tone(now + i * 0.07, 'triangle', f, f, 0.15, 0.2)); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this.tone(now + i * 0.14, 'triangle', f, f, 0.3, 0.25)); break;
      case 'lose': [392, 330, 262, 196].forEach((f, i) => this.tone(now + i * 0.2, 'sawtooth', f, f * 0.95, 0.35, 0.18)); break;
      case 'boss': this.tone(now, 'sawtooth', 110, 55, 0.7, 0.3); this.burst(now, 0.4, 300, 0.25); break;
      case 'crush': this.burst(now, 0.15, 900, 0.2); break;
      case 'click': this.tone(now, 'square', 900, 700, 0.04, 0.08); break;
      // Tiếng còi rít xuống trước khi đạn pháo rơi.
      case 'strike': this.tone(now, 'sine', 1400, 300, 0.75, 0.12); break;
      // Bom cảm tử bắt đầu đếm ngược: hai tiếng bíp cao.
      case 'beep': [0, 0.12].forEach((d) => this.tone(now + d, 'square', 1500, 1500, 0.06, 0.12)); break;
      // Đạn dội khỏi khiên thép.
      case 'ping': this.tone(now, 'triangle', 1900, 1500, 0.07, 0.07); break;
      // Tiếng lửa phụt: tiếng ồn tần số thấp, kéo dài.
      case 'flame': this.burst(now, 0.3, 520, 0.12); break;
      // Ninja hiện hình: tiếng gió rít ngắn.
      case 'swish': this.burst(now, 0.14, 3200, 0.12); this.tone(now, 'sine', 900, 300, 0.12, 0.05); break;
    }
  }

  playEvents(events: GameEvent[]): void {
    for (const e of events) {
      const s = soundForEvent(e);
      if (s) this.play(s);
    }
  }

  private tone(t: number, type: OscillatorType, f0: number, f1: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private burst(t: number, dur: number, cutoff: number, vol: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 2, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, cutoff * 0.2), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  startMusic(): void {
    if (!this.ctx || this.musicTimer !== null) return;
    this.nextNote = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 50);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const step = 0.27;
    while (this.nextNote < ctx.currentTime + 0.2) {
      if (!this.muted) {
        const f = NOTES[this.noteIndex % NOTES.length];
        this.tone(this.nextNote, 'triangle', f, f, step * 0.9, 0.09);
        if (this.noteIndex % 2 === 0) this.burst(this.nextNote, 0.05, 6000, 0.03);
        if (this.noteIndex % 8 === 0) this.tone(this.nextNote, 'sine', 55, 40, 0.3, 0.12);
      }
      this.noteIndex++;
      this.nextNote += step;
    }
  }
}
