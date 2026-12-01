import { expect, it } from 'vitest';
import { LEVELS } from '../src/data/levels';
import { computePlayerStats } from '../src/game/stats';
import { World } from '../src/game/world';

it('mỗi bước cập nhật ở màn đông địch nhất mất dưới 2 ms trung bình', () => {
  const level = LEVELS[LEVELS.length - 1];
  const w = new World(level, computePlayerStats({ squad: 2 }, 'rifle'), 5);
  // Báo động toàn bộ địch để tất cả cùng tìm đường đuổi theo đội.
  for (const e of w.enemies) e.alert = 999;
  w.soldiers.forEach((s) => (s.hp = s.maxHp = 1e9));
  const steps = 60 * 20;
  const t0 = performance.now();
  for (let i = 0; i < steps; i++) {
    if (i % 90 === 0) w.setMoveTarget(((i / 90) % 3 - 1) * 12, level.start.z - (i / 60) * 2);
    w.update(1 / 60);
  }
  const ms = (performance.now() - t0) / steps;
  expect(ms).toBeLessThan(2);
});
