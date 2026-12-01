import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { ENEMIES } from '../src/data/enemies';
import { LEVELS, validateLevel, wall } from '../src/data/levels';
import { shieldFactor, spawnProjectile } from '../src/game/systems/combat';
import { callBarrage, flame } from '../src/game/systems/enemyAI';
import { waveComposition } from '../src/game/systems/survival';
import type { World } from '../src/game/world';
import { makeWorld } from './helpers';

const FAR = { type: 'rifleman', x: 0, z: -38 };
const step = (w: World, s: number) => {
  for (let i = 0; i < Math.round(s * 60); i++) w.update(1 / 60);
};
const lost = (w: World) => w.soldiers.reduce((n, s) => n + (s.maxHp - s.hp), 0);

describe('lính khiên', () => {
  it('khiên chặn đạn từ phía trước, không chặn đạn từ hông và sau lưng', () => {
    const w = makeWorld({ enemies: [{ type: 'shield', x: 0, z: 0 }, FAR] });
    const e = w.enemies[0];
    e.facing = 0; // mặt hướng về +z
    expect(shieldFactor(w, e, 0, -20)).toBe(ENEMIES.shield.shield!.mul);
    expect(w.events.some((ev) => ev.type === 'blocked')).toBe(true);
    expect(shieldFactor(w, e, 0, 20)).toBe(1);
    expect(shieldFactor(w, e, 20, 0)).toBe(1);
    // Lệch 50° so với chính diện vẫn trong góc khiên 120°.
    expect(shieldFactor(w, e, -Math.sin(0.87) * 20, -Math.cos(0.87) * 20)).toBe(ENEMIES.shield.shield!.mul);
  });

  it('đạn trúng khiên chỉ gây 10% sát thương, vụ nổ thì gây đủ', () => {
    const w = makeWorld({ enemies: [{ type: 'shield', x: 0, z: 0 }, FAR] });
    const e = w.enemies[0];
    e.facing = 0;
    // Đạn bay từ z = 2 về phía -z (góc π), trúng thẳng mặt khiên.
    spawnProjectile(w, 'bullet', 'player', 0, 2, Math.PI, 30, 20, 1, 0);
    w.update(1 / 60);
    w.update(1 / 60);
    expect(e.hp).toBeCloseTo(e.maxHp - 2, 5);
    const before = e.hp;
    w.explode(0, 0, 2, 30, 'player');
    expect(e.hp).toBeCloseTo(before - 30, 5);
  });

  it('quay khiên về phía đội khi phát hiện', () => {
    const w = makeWorld({ enemies: [{ type: 'shield', x: 0, z: 22 }, FAR] });
    const e = w.enemies[0];
    e.hp = e.maxHp = 1e6;
    step(w, 1.5);
    expect(w.events.some((ev) => ev.type === 'blocked')).toBe(true);
    // Đội ở phía +z: hướng mặt gần 0.
    expect(Math.abs(e.facing)).toBeLessThan(0.6);
  });
});

describe('lính phun lửa', () => {
  it('áp sát và đốt đội bằng lửa', () => {
    const w = makeWorld({ enemies: [{ type: 'flamer', x: 0, z: 22 }, FAR] });
    w.enemies[0].hp = w.enemies[0].maxHp = 1e6;
    step(w, 4);
    expect(w.events.some((ev) => ev.type === 'flame')).toBe(true);
    expect(lost(w)).toBeGreaterThan(20);
  });

  it('chỉ đốt trong hình nón trước mặt và trong tầm', () => {
    const w = makeWorld({ enemies: [{ type: 'flamer', x: 0, z: 26 }, FAR] });
    const e = w.enemies[0];
    e.facing = Math.PI; // quay lưng lại đội (đội ở +z)
    flame(w, e);
    expect(lost(w)).toBe(0);
    e.facing = 0;
    flame(w, e);
    expect(lost(w)).toBeGreaterThan(0);
    // Ngoài tầm thì không bị đốt.
    const far = makeWorld({ enemies: [{ type: 'flamer', x: 0, z: 20 }, FAR] });
    far.enemies[0].facing = 0;
    flame(far, far.enemies[0]);
    expect(lost(far)).toBe(0);
  });

  it('tường chắn lửa', () => {
    const w = makeWorld({ enemies: [{ type: 'flamer', x: 0, z: 26 }, FAR], obstacles: [wall(0, 28, 10, 'h')] });
    const e = w.enemies[0];
    e.facing = 0;
    flame(w, e);
    expect(lost(w)).toBe(0);
  });
});

describe('lính gọi pháo kích', () => {
  const B = ENEMIES.spotter.barrage!;

  it('đứng xa gọi pháo, đạn rơi sau thời gian báo trước', () => {
    const w = makeWorld({ enemies: [{ type: 'spotter', x: 0, z: 17 }, FAR] });
    const e = w.enemies[0];
    e.hp = e.maxHp = 1e6;
    let t0 = -1;
    for (let i = 0; i < 60 * 6 && t0 < 0; i++) {
      w.update(1 / 60);
      if (w.events.some((ev) => ev.type === 'barrage')) t0 = w.time;
    }
    expect(t0).toBeGreaterThan(0);
    const shells = w.projectiles.filter((p) => p.kind === 'strike' && p.team === 'enemy');
    expect(shells).toHaveLength(B.shells);
    expect(lost(w)).toBe(0);
    // Đứng yên tại chỗ thì trúng đạn.
    w.setMoveTarget(w.soldiers[0].x, w.soldiers[0].z);
    step(w, B.delay + B.shells * 0.3 + 0.2);
    expect(w.projectiles.some((p) => p.kind === 'strike')).toBe(false);
    expect(lost(w)).toBeGreaterThan(0);
  });

  it('chạy khỏi vùng pháo kịp thì không mất máu, kể cả khi lính gọi pháo đã chết', () => {
    const w = makeWorld({ enemies: [{ type: 'spotter', x: 0, z: 10 }, FAR] });
    const e = w.enemies[0];
    const a = w.soldiers[0];
    callBarrage(w, e, a.x, a.z);
    w.hurtEnemy(e, 1e6);
    for (const s of w.soldiers) s.z -= 10;
    step(w, B.delay + B.shells * 0.3 + 0.2);
    expect(w.projectiles.some((p) => p.kind === 'strike')).toBe(false);
    expect(lost(w)).toBe(0);
  });

  it('đạn pháo của địch không làm hại địch', () => {
    const w = makeWorld({ enemies: [{ type: 'spotter', x: 0, z: 10 }, { type: 'turret', x: 0, z: 0 }, FAR] });
    const turret = w.enemies[1];
    callBarrage(w, w.enemies[0], 0, 0);
    step(w, B.delay + B.shells * 0.3 + 0.2);
    expect(turret.hp).toBe(turret.maxHp);
  });
});

describe('xuất hiện trong trò chơi', () => {
  it('có trong chiến dịch, màn ngẫu nhiên và Sinh tồn', () => {
    for (const type of ['shield', 'flamer', 'spotter']) {
      const levels = LEVELS.filter((l) => JSON.stringify([l.enemies, l.waves ?? []]).includes(`"${type}"`));
      expect(levels.length, type).toBeGreaterThanOrEqual(2);
      for (const l of levels) expect(validateLevel(l)).toEqual([]);
    }
    const rng = createRng(9);
    const late = Array.from({ length: 30 }, () => waveComposition(8, rng).foot).flat();
    for (const type of ['shield', 'flamer', 'spotter']) expect(late).toContain(type);
    const early = Array.from({ length: 30 }, () => waveComposition(4, rng).foot).flat();
    for (const type of ['shield', 'flamer', 'spotter']) expect(early).not.toContain(type);
  });
});
