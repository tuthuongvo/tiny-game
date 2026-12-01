import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/data/levels';
import { computePlayerStats } from '../src/game/stats';
import { World } from '../src/game/world';
import { makeWorld, run } from './helpers';

describe('lỗi xe hộ tống dừng ở điểm trung gian', () => {
  it('xe đi qua điểm trung gian có tọa độ lẻ (sai số số thực không làm kẹt)', () => {
    // Đúng đoạn đầu của màn 6: xe từng dừng mãi ở (-4; 30,1) vì không bao giờ "tới" được (-4; 30).
    const w = makeWorld({
      objectives: ['escort'], start: { x: -2, z: 33 },
      escort: { path: [{ x: -4, z: 37 }, { x: -4, z: 30 }, { x: 8, z: 18 }], hp: 500 },
    });
    for (let i = 0; i < 12 * 60; i++) {
      if (i % 30 === 0) w.setMoveTarget(w.escort!.x + 2, w.escort!.z + 3);
      w.update(1 / 60);
    }
    expect(w.escort!.next).toBeGreaterThanOrEqual(2);
  });

  it('người dẫn đầu tới điểm đến thì dừng hẳn (không chạy tại chỗ)', () => {
    const w = makeWorld();
    w.setMoveTarget(0.37, 12.3);
    run(w, 6);
    expect(w.moveTarget).toBeNull();
    expect(w.leader()!.moving).toBe(false);
  });

  it('màn 6: đội đi kèm thì xe tới cuối đường và thắng', () => {
    const level = LEVELS.find((l) => l.id === 'l6')!;
    const w = new World(level, computePlayerStats({}, 'rifle'), 3);
    // Đội bất tử để chỉ kiểm tra đường đi và điều kiện dừng của xe.
    w.soldiers.forEach((s) => (s.hp = s.maxHp = 1e9));
    for (let i = 0; i < 60 * 240 && w.status === 'playing'; i++) {
      if (i % 30 === 0) {
        // Đi theo xe; có địch gần xe thì tới hạ địch trước (như người chơi thật).
        const e = w.escort!;
        const threat = w.enemies.find((x) => x.alive && Math.hypot(x.x - e.x, x.z - e.z) < 14);
        if (threat) w.setMoveTarget(threat.x, threat.z + 4);
        else w.setMoveTarget(e.x + 2, e.z + 3);
      }
      w.update(1 / 60);
    }
    expect(w.escort!.arrived).toBe(true);
    expect(w.status).toBe('won');
  });
});
