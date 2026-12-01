import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { ENEMIES } from '../src/data/enemies';
import { LEVELS, validateLevel, wall } from '../src/data/levels';
import { MINE_FUSE } from '../src/game/systems/combat';
import { layMine, updateAuras } from '../src/game/systems/enemyAI';
import { waveComposition } from '../src/game/systems/survival';
import type { World } from '../src/game/world';
import { makeWorld } from './helpers';

const FAR = { type: 'rifleman', x: 0, z: -38 };
const step = (w: World, s: number) => {
  for (let i = 0; i < Math.round(s * 60); i++) w.update(1 / 60);
};
const lost = (w: World) => w.soldiers.reduce((n, s) => n + (s.maxHp - s.hp), 0);
/** Giữ kẻ địch luôn báo động và không chết, để chỉ kiểm tra hành vi. */
const tough = (w: World, i: number) => {
  const e = w.enemies[i];
  e.hp = e.maxHp = 1e6;
  e.alert = 1e6;
  return e;
};
const mine = (x: number, z: number, armed = true) => ({
  id: 9999, kind: 'mine' as const, team: 'enemy' as const, x, z, vx: 0, vz: 0, damage: 50, aoe: 2.2,
  life: -1, sx: x, sz: z, tx: x, tz: z, t: armed ? 5 : 0, dur: 1,
});

describe('lính cứu thương địch', () => {
  it('hồi máu cho đồng đội ở gần', () => {
    const w = makeWorld({ enemies: [{ type: 'fieldMedic', x: 0, z: 0 }, { type: 'turret', x: 1.5, z: 0 }, FAR] });
    tough(w, 0);
    const buddy = w.enemies[1];
    buddy.hp = 10;
    step(w, 1);
    expect(buddy.hp).toBeGreaterThan(10 + ENEMIES.fieldMedic.heal!.perSec * 0.8);
    expect(w.events.some((e) => e.type === 'enemyHeal')).toBe(true);
  });

  it('không hồi máu cho boss và đồng đội ở xa', () => {
    const w = makeWorld({
      enemies: [{ type: 'fieldMedic', x: 0, z: 0 }, { type: 'commander', x: 2, z: 0 }, { type: 'turret', x: 10, z: 0 }, FAR],
    });
    tough(w, 0);
    const [, boss, farOne] = w.enemies;
    boss.hp = 100;
    boss.alert = 0;
    farOne.hp = 10;
    // Giữ lính cứu thương đứng yên để chỉ kiểm tra bán kính hồi máu.
    w.enemies[0].def = { ...w.enemies[0].def, speed: 0 };
    step(w, 1);
    expect(boss.hp).toBe(100);
    expect(farOne.hp).toBe(10);
  });
});

describe('lính đặt mìn', () => {
  it('đặt mìn về phía đội, không quá số tối đa', () => {
    const w = makeWorld({ enemies: [{ type: 'miner', x: 0, z: 14 }, FAR] });
    const e = tough(w, 0);
    step(w, 20);
    const mines = w.projectiles.filter((p) => p.kind === 'mine' && p.owner === e.id);
    expect(mines.length).toBeGreaterThan(0);
    expect(mines.length).toBeLessThanOrEqual(ENEMIES.miner.mine!.max);
  });

  it('mìn chưa sẵn sàng thì không nổ; sẵn sàng rồi thì dẫm vào là nổ sau một chút', () => {
    const w = makeWorld();
    const s = w.soldiers[0];
    w.projectiles.push(mine(s.x, s.z, false));
    step(w, 0.5);
    expect(lost(w)).toBe(0);
    step(w, 0.6);
    expect(w.events.some((e) => e.type === 'fuse')).toBe(true);
    step(w, MINE_FUSE + 0.1);
    expect(w.projectiles.some((p) => p.kind === 'mine')).toBe(false);
    expect(lost(w)).toBeGreaterThan(0);
  });

  it('địch đi qua mìn không kích nổ; vụ nổ gần mìn làm mìn nổ theo', () => {
    const w = makeWorld({ enemies: [{ type: 'turret', x: 0, z: 0 }, FAR] });
    w.projectiles.push(mine(0, 0));
    step(w, 1);
    expect(w.projectiles.some((p) => p.kind === 'mine')).toBe(true);
    w.explode(1, 0, 2, 1, 'player');
    step(w, 0.3);
    expect(w.projectiles.some((p) => p.kind === 'mine')).toBe(false);
  });

  it('layMine đặt mìn ở phía trước lính đặt mìn', () => {
    const w = makeWorld({ enemies: [{ type: 'miner', x: 0, z: 0 }, FAR] });
    expect(layMine(w, w.enemies[0], { x: 0, z: 10 })).toBe(true);
    const m = w.projectiles.find((p) => p.kind === 'mine')!;
    expect(m.z).toBeCloseTo(1.2, 5);
    // Đã có mìn ngay đó thì không đặt chồng.
    expect(layMine(w, w.enemies[0], { x: 0, z: 10 })).toBe(false);
  });
});

describe('ninja', () => {
  it('tàng hình: đội không tự bắn cho tới khi ninja áp sát, rồi mới lộ diện', () => {
    const w = makeWorld({ enemies: [{ type: 'ninja', x: 0, z: 18 }, FAR] });
    const n = tough(w, 0);
    const lead = w.soldiers[0];
    let revealedAt = -1;
    let shotsBefore = 0;
    for (let i = 0; i < 60 * 5 && revealedAt < 0; i++) {
      w.update(1 / 60);
      for (const ev of w.drainEvents()) {
        if (ev.type === 'shot' && ev.team === 'player' && revealedAt < 0) shotsBefore++;
        if (ev.type === 'reveal') revealedAt = Math.hypot(n.x - lead.x, n.z - lead.z);
      }
    }
    expect(shotsBefore).toBe(0);
    expect(revealedAt).toBeGreaterThan(0);
    expect(revealedAt).toBeLessThanOrEqual(ENEMIES.ninja.cloak!.reveal + 0.5);
    expect(w.autoAimTarget(30)).not.toBeNull();
  });

  it('đang tàng hình thì lựu đạn tự ngắm không nhắm vào; trúng đòn thì lộ diện', () => {
    const w = makeWorld({ enemies: [{ type: 'ninja', x: 0, z: 22 }, FAR] });
    const n = w.enemies[0];
    w.update(1 / 60);
    expect(n.cloaked).toBe(true);
    expect(w.autoAimTarget(20)).toBeNull();
    w.hurtEnemy(n, 1);
    expect(n.cloaked).toBe(false);
  });
});

describe('lính súng cối', () => {
  it('bắn qua tường, đạn rơi trúng đội', () => {
    const w = makeWorld({ enemies: [{ type: 'mortar', x: 0, z: 18 }, FAR], obstacles: [wall(0, 24, 14, 'h')] });
    tough(w, 0);
    let fired = false;
    for (let i = 0; i < 60 * 6 && !fired; i++) {
      w.update(1 / 60);
      fired = w.projectiles.some((p) => p.kind === 'mortar');
    }
    expect(fired).toBe(true);
    step(w, ENEMIES.mortar.mortar!.flight + 0.2);
    expect(lost(w)).toBeGreaterThan(0);
  });

  it('bị áp sát thì lùi ra xa, không bắn', () => {
    const w = makeWorld({ enemies: [{ type: 'mortar', x: 0, z: 27 }, FAR] });
    const e = tough(w, 0);
    const lead = w.soldiers[0];
    const d0 = Math.hypot(e.x - lead.x, e.z - lead.z);
    step(w, 1);
    expect(Math.hypot(e.x - lead.x, e.z - lead.z)).toBeGreaterThan(d0);
    expect(w.projectiles.some((p) => p.kind === 'mortar')).toBe(false);
  });
});

describe('sĩ quan', () => {
  it('địch ở gần bắn nhanh hơn và chịu ít sát thương hơn; sĩ quan chết thì hết tác dụng', () => {
    const w = makeWorld({
      enemies: [
        { type: 'officer', x: 0, z: 0 }, { type: 'rifleman', x: 3, z: 0 }, { type: 'rifleman', x: 12, z: 0 },
        { type: 'enemyTank', x: -3, z: 0 }, FAR,
      ],
    });
    const [officer, near, far, tank] = w.enemies;
    const A = ENEMIES.officer.aura!;
    updateAuras(w);
    expect(near.aura).toEqual({ fire: A.fireMul, armor: A.armorMul });
    expect(far.aura).toBeUndefined();
    expect(officer.aura).toBeUndefined();
    // Sĩ quan chỉ chỉ huy bộ binh, không tăng cho xe.
    expect(tank.aura).toBeUndefined();
    const hp = near.hp;
    w.hurtEnemy(near, 10);
    expect(hp - near.hp).toBeCloseTo(10 * A.armorMul, 5);
    w.hurtEnemy(officer, 1e6);
    updateAuras(w);
    expect(near.aura).toBeUndefined();
  });
});

describe('xuất hiện trong trò chơi', () => {
  const TYPES = ['fieldMedic', 'miner', 'ninja', 'mortar', 'officer'];
  it('mỗi loại có trong ít nhất 2 màn chiến dịch và có trong Sinh tồn', () => {
    for (const type of TYPES) {
      const levels = LEVELS.filter((l) => JSON.stringify([l.enemies, l.waves ?? []]).includes(`"${type}"`));
      expect(levels.length, type).toBeGreaterThanOrEqual(2);
      for (const l of levels) expect(validateLevel(l)).toEqual([]);
    }
    const rng = createRng(3);
    const late = Array.from({ length: 40 }, () => waveComposition(10, rng).foot).flat();
    for (const type of TYPES) expect(late, type).toContain(type);
    const early = Array.from({ length: 40 }, () => waveComposition(4, rng).foot).flat();
    for (const type of TYPES) expect(early, type).not.toContain(type);
  });
});
