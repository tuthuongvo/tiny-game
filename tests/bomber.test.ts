import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/data/enemies';
import { LEVELS, validateLevel } from '../src/data/levels';
import { waveComposition } from '../src/game/systems/survival';
import { createRng } from '../src/core/rng';
import type { World } from '../src/game/world';
import { makeWorld, run } from './helpers';

const FAR = { type: 'rifleman', x: 0, z: -38 };
const DEF = ENEMIES.bomber;
const step = (w: World, s: number) => {
  for (let i = 0; i < Math.round(s * 60); i++) w.update(1 / 60);
};
const fullHp = (w: World) => w.soldiers.every((s) => s.hp === s.maxHp);

describe('lính cảm tử', () => {
  it('lao tới đội, kích nổ rồi nổ sau `fuse` giây, gây sát thương cho đội', () => {
    const w = makeWorld({ enemies: [{ type: 'bomber', x: 0, z: 20 }, FAR] });
    const b = w.enemies[0];
    // Cho lính cảm tử thật trâu để đội không bắn hạ được trước khi nó tới nơi.
    b.hp = b.maxHp = 1e6;
    let t0 = -1;
    for (let i = 0; i < 60 * 6 && t0 < 0; i++) {
      w.update(1 / 60);
      if (b.fuse !== undefined) t0 = w.time;
    }
    expect(t0).toBeGreaterThan(0);
    expect(w.events.some((e) => e.type === 'fuse')).toBe(true);
    // Lúc kích nổ đội chưa mất máu: còn thời gian chạy ra khỏi vòng nổ.
    expect(fullHp(w)).toBe(true);
    while (b.alive && w.time < t0 + 2) w.update(1 / 60);
    expect(b.alive).toBe(false);
    expect(w.time - t0).toBeCloseTo(DEF.fuse!, 1);
    expect(fullHp(w)).toBe(false);
    // Tự nổ không tính là người chơi hạ được.
    expect(w.kills).toBe(0);
    expect(w.killScore).toBe(0);
  });

  it('chạy ra khỏi vòng nổ kịp thì không mất máu', () => {
    const w = makeWorld({ enemies: [{ type: 'bomber', x: 0, z: 20 }, FAR] });
    const b = w.enemies[0];
    b.hp = b.maxHp = 1e6;
    while (b.fuse === undefined && w.time < 6) w.update(1 / 60);
    expect(b.fuse).toBeDefined();
    // Dịch cả đội ra xa ngay khi lính cảm tử kích nổ.
    for (const s of w.soldiers) s.z = b.z + DEF.aoe! + 3;
    step(w, DEF.fuse! + 0.2);
    expect(b.alive).toBe(false);
    expect(fullHp(w)).toBe(true);
  });

  it('bị bắn hạ thì bom rơi ra và vẫn nổ sau `deathFuse` giây, hại cả ổ súng địch bên cạnh', () => {
    const w = makeWorld({ enemies: [{ type: 'bomber', x: 0, z: 0 }, { type: 'turret', x: 1.4, z: 0 }, FAR] });
    const [b, buddy] = w.enemies;
    w.hurtEnemy(b, 1e6);
    expect(w.kills).toBe(1);
    expect(w.killScore).toBe(DEF.score);
    const bomb = w.projectiles.find((p) => p.kind === 'bomb');
    expect(bomb).toBeDefined();
    expect(bomb!.dur).toBe(DEF.deathFuse);
    step(w, DEF.deathFuse! - 0.3);
    expect(buddy.hp).toBe(buddy.maxHp);
    step(w, 0.5);
    expect(w.projectiles.some((p) => p.kind === 'bomb')).toBe(false);
    expect(buddy.hp).toBeLessThan(buddy.maxHp);
  });

  it('bom rơi ra cạnh đội vẫn gây sát thương cho đội', () => {
    const w = makeWorld({ enemies: [{ type: 'bomber', x: 0, z: 29 }, FAR] });
    w.hurtEnemy(w.enemies[0], 1e6);
    step(w, 0.5);
    expect(fullHp(w)).toBe(true);
    step(w, DEF.deathFuse!);
    expect(fullHp(w)).toBe(false);
  });

  it('xuất hiện trong chiến dịch và trong Sinh tồn từ đợt 4', () => {
    const placed = LEVELS.filter((l) => JSON.stringify(l.enemies.concat((l.waves ?? []).flatMap((wv) => wv.enemies))).includes('"bomber"')
      || (l.waves ?? []).some((wv) => wv.truck && JSON.stringify(wv).includes('bomber')));
    expect(placed.length).toBeGreaterThanOrEqual(3);
    for (const l of placed) expect(validateLevel(l)).toEqual([]);
    const rng = createRng(5);
    const early = Array.from({ length: 20 }, () => waveComposition(3, rng).foot).flat();
    expect(early).not.toContain('bomber');
    const later = Array.from({ length: 20 }, () => waveComposition(6, rng).foot).flat();
    expect(later).toContain('bomber');
  });

  it('chạy cả trận có lính cảm tử không lỗi', () => {
    const w = makeWorld({ enemies: [...Array.from({ length: 6 }, (_, i) => ({ type: 'bomber', x: -10 + i * 4, z: 10 })), FAR] }, { health: 5 });
    w.setMoveTarget(0, 0);
    run(w, 20);
    expect(w.enemies.slice(0, 6).every((e) => !e.alive)).toBe(true);
    expect(w.projectiles.some((p) => p.kind === 'bomb')).toBe(false);
  });
});
