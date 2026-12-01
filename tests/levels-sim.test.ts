import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/data/levels';
import { computePlayerStats } from '../src/game/stats';
import { World } from '../src/game/world';

describe('mô phỏng các màn chơi', () => {
  for (const level of LEVELS) {
    it(`màn ${level.id} chạy 60 giây không lỗi và giữ vị trí hợp lệ`, () => {
      const w = new World(level, computePlayerStats({ squad: 2, grenades: 2, rockets: 1 }, 'rifle'), 3);
      for (let i = 0; i < 60 * 60; i++) {
        if (i % 120 === 0) w.setMoveTarget((i / 120 % 3 - 1) * 10, level.start.z - (i / 60) * 1.2);
        w.update(1 / 60);
        for (const s of w.soldiers) {
          expect(Number.isFinite(s.x) && Number.isFinite(s.z)).toBe(true);
          expect(Math.abs(s.x)).toBeLessThanOrEqual(level.width / 2);
          expect(Math.abs(s.z)).toBeLessThanOrEqual(level.depth / 2);
        }
        if (w.status !== 'playing') break;
      }
      expect(['playing', 'won', 'lost']).toContain(w.status);
    });
  }
});
