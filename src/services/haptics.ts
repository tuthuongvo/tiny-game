import type { GameEvent } from '../game/types';

type VibrateFn = (pattern: number | number[]) => boolean;

/**
 * Rung điện thoại theo sự kiện trong trận. Dùng `navigator.vibrate`, nên không có tác dụng
 * trên iPhone (Safari không hỗ trợ). Có khoảng nghỉ tối thiểu để không rung liên tục.
 */
export class Haptics {
  enabled = true;
  private lastAt = -Infinity;

  constructor(
    private readonly vibrate: VibrateFn | null = defaultVibrate(),
    private readonly now: () => number = () => performance.now(),
  ) {}

  get supported(): boolean {
    return this.vibrate !== null;
  }

  /** Thời lượng rung (ms) cho một sự kiện, 0 nếu không rung. `near`: vụ nổ có gần đội không. */
  static durationFor(e: GameEvent, near: (x: number, z: number) => boolean, playerHit: boolean): number {
    switch (e.type) {
      case 'explosion': return near(e.x, e.z) ? Math.min(90, 30 + e.radius * 12) : 0;
      case 'death': return e.kind === 'soldier' ? 120 : e.kind === 'boss' ? 200 : 0;
      case 'hit': return playerHit && near(e.x, e.z) ? 12 : 0;
      case 'bossPhase': return 150;
      case 'lose': return 250;
      default: return 0;
    }
  }

  /** Rung theo sự kiện mạnh nhất trong khung hình. */
  play(events: GameEvent[], near: (x: number, z: number) => boolean, isPlayerHit: (x: number, z: number) => boolean): number {
    if (!this.enabled || !this.vibrate) return 0;
    let ms = 0;
    for (const e of events) {
      const hitOnPlayer = e.type === 'hit' && isPlayerHit(e.x, e.z);
      ms = Math.max(ms, Haptics.durationFor(e, near, hitOnPlayer));
    }
    const t = this.now();
    // Rung nhẹ (trúng đạn) cách nhau ít nhất 150 ms; rung mạnh luôn được phát.
    if (ms === 0 || (ms < 30 && t - this.lastAt < 150)) return 0;
    this.lastAt = t;
    this.vibrate(ms);
    return ms;
  }
}

function defaultVibrate(): VibrateFn | null {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return null;
  return (p) => navigator.vibrate(p);
}
