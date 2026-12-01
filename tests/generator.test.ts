import { describe, expect, it } from 'vitest';
import { SURVIVAL_LEVEL, validateLevel } from '../src/data/levels';
import { dailySeed, generateLevel, isReachable, tierFor } from '../src/game/generator';
import type { Tier } from '../src/game/generator';
import { computePlayerStats } from '../src/game/stats';
import { World } from '../src/game/world';

describe('bộ tạo màn ngẫu nhiên', () => {
  it('cùng hạt giống thì cùng màn', () => {
    const a = generateLevel(1234, 3);
    const b = generateLevel(1234, 3);
    expect(b).toEqual(a);
    expect(generateLevel(1235, 3)).not.toEqual(a);
  });

  for (const tier of [1, 2, 3, 4, 5] as Tier[]) {
    it(`độ khó ${tier}: 40 hạt giống đều tạo màn hợp lệ, đi tới được mọi mục tiêu`, () => {
      const kinds = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        const l = generateLevel(seed * 101 + tier, tier);
        expect(validateLevel(l)).toEqual([]);
        expect(isReachable(l)).toBe(true);
        expect(l.enemies.length).toBeGreaterThan(3);
        kinds.add(l.objectives.join('+'));
      }
      // Có nhiều loại mục tiêu khác nhau.
      expect(kinds.size).toBeGreaterThanOrEqual(4);
    });
  }

  it('màn ngẫu nhiên chơi được 60 giây không lỗi', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const l = generateLevel(seed * 977, 5);
      const w = new World(l, computePlayerStats({ squad: 2 }, 'rifle'), seed);
      for (let i = 0; i < 60 * 60 && w.status === 'playing'; i++) {
        if (i % 120 === 0) w.setMoveTarget(0, l.start.z - i / 30);
        w.update(1 / 60);
      }
      expect(['playing', 'won', 'lost']).toContain(w.status);
    }
  });

  it('hạt giống hằng ngày cố định theo ngày', () => {
    expect(dailySeed('2026-11-26')).toBe(dailySeed('2026-11-26'));
    expect(dailySeed('2026-11-27')).not.toBe(dailySeed('2026-11-26'));
  });

  it('độ khó tăng theo số màn đã mở', () => {
    expect(tierFor(1)).toBe(1);
    expect(tierFor(5)).toBe(3);
    expect(tierFor(10)).toBe(5);
  });

  it('phát hiện màn có mục tiêu bị vây kín', () => {
    const l = generateLevel(42, 2);
    const p = l.enemies.find((e) => e.type !== 'turret')!;
    const boxed = {
      ...l,
      obstacles: [
        ...l.obstacles,
        { kind: 'rock' as const, x: p.x, z: p.z - 2.5, hw: 3, hd: 0.5 }, { kind: 'rock' as const, x: p.x, z: p.z + 2.5, hw: 3, hd: 0.5 },
        { kind: 'rock' as const, x: p.x - 2.5, z: p.z, hw: 0.5, hd: 3 }, { kind: 'rock' as const, x: p.x + 2.5, z: p.z, hw: 0.5, hd: 3 },
      ],
    };
    expect(isReachable(boxed)).toBe(false);
  });
});

describe('đấu trường Sinh tồn', () => {
  it('dữ liệu hợp lệ', () => {
    expect(validateLevel(SURVIVAL_LEVEL)).toEqual([]);
  });
});
