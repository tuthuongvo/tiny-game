import { describe, expect, it } from 'vitest';
import { dist } from '../src/core/math';
import type { ObstacleDef } from '../src/data/levels';
import { MEDIC_HEAL_PER_SEC } from '../src/data/roles';
import { NavGrid } from '../src/game/nav';
import { computePlayerStats } from '../src/game/stats';
import { World } from '../src/game/world';
import { makeLevel, makeWorld, run } from './helpers';

const wall = (x: number, z: number, hw: number, hd: number): ObstacleDef => ({ kind: 'wall', x, z, hw, hd });
const rockWall = (x: number, z: number, hw: number, hd: number): ObstacleDef => ({ kind: 'rock', x, z, hw, hd });
/** Chữ U bằng đá (vật cản cao) mở về phía nam, bao quanh điểm (0, 10). */
const uShape = [rockWall(0, 6, 5, 0.5), rockWall(-5, 10, 0.5, 4.5), rockWall(5, 10, 0.5, 4.5)];

describe('lưới điều hướng A*', () => {
  it('tìm đường vòng qua chữ U', () => {
    const nav = new NavGrid(40, 80);
    nav.rebuild(uShape);
    const path = nav.findPath(0, 10, 0, 0)!;
    expect(path).not.toBeNull();
    const end = path[path.length - 1];
    expect(end).toEqual({ x: 0, z: 0 });
    // Mọi đoạn đường đều không xuyên qua vật cản.
    let ax = 0;
    let az = 10;
    for (const p of path) {
      expect(nav.lineClear(ax, az, p.x, p.z)).toBe(true);
      ax = p.x;
      az = p.z;
    }
  });

  it('đích nằm trong vật cản thì đi tới ô trống gần nhất', () => {
    const nav = new NavGrid(40, 80);
    nav.rebuild([rockWall(0, 0, 2, 2)]);
    const path = nav.findPath(0, 10, 0, 0)!;
    const end = path[path.length - 1];
    expect(nav.isBlocked(end.x, end.z)).toBe(false);
    expect(dist(end.x, end.z, 0, 0)).toBeLessThan(3.5);
  });

  it('trả về null khi đích bị vây kín', () => {
    const nav = new NavGrid(20, 20);
    nav.rebuild([rockWall(0, -3, 3.5, 0.5), rockWall(0, 3, 3.5, 0.5), rockWall(-3, 0, 0.5, 3.5), rockWall(3, 0, 0.5, 3.5)]);
    expect(nav.findPath(-8, -8, 0, 0)).toBeNull();
  });

  it('người dẫn đầu chạm để đi qua chữ U tới đích', () => {
    const w = makeWorld({ start: { x: 0, z: 10 }, obstacles: uShape });
    w.setMoveTarget(0, 0);
    run(w, 8);
    const l = w.leader()!;
    expect(dist(l.x, l.z, 0, 0)).toBeLessThan(0.6);
  });

  it('kẻ địch tìm đường vòng để đuổi theo đội', () => {
    const w = makeWorld({ start: { x: 0, z: 0 }, obstacles: uShape, enemies: [{ type: 'rusher', x: 0, z: 10 }] });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    w.enemies[0].alert = 30;
    run(w, 6);
    expect(w.soldiers.some((s) => s.hp < s.maxHp)).toBe(true);
  });

  it('lưới cập nhật sau khi thùng gỗ bị phá', () => {
    const w = makeWorld({ obstacles: [{ kind: 'crate', x: 0, z: 0, hw: 0.7, hd: 0.7 }] });
    run(w, 0.02);
    expect(w.nav.isBlocked(0, 0)).toBe(true);
    w.explode(0, 0, 2, 999, 'player');
    run(w, 0.02);
    expect(w.obstacles).toHaveLength(0);
    expect(w.nav.isBlocked(0, 0)).toBe(false);
  });
});

describe('ẩn nấp', () => {
  it('lính núp sau bao cát nhận nửa sát thương đạn', () => {
    const make = (withWall: boolean) => {
      const w = makeWorld({ obstacles: withWall ? [wall(0, 29, 3, 0.4)] : [], enemies: [{ type: 'turret', x: 0, z: 20 }] });
      w.soldiers.forEach((s) => (s.cooldown = 999));
      w.soldiers.splice(1);
      w.soldiers[0].hp = w.soldiers[0].maxHp = 10000;
      run(w, 5);
      return w.soldiers[0].maxHp - w.soldiers[0].hp;
    };
    const open = make(false);
    const covered = make(true);
    expect(open).toBeGreaterThan(0);
    expect(covered).toBeGreaterThan(0);
    expect(covered).toBeLessThan(open * 0.75);
  });

  it('đứng sát bao cát thì bắn qua được, đứng xa thì bị chặn', () => {
    const w = makeWorld({ obstacles: [wall(0, 20, 4, 0.4)] });
    expect(w.blocked(0, 21, 0, 12)).toBe(false);
    expect(w.blocked(0, 26, 0, 14)).toBe(true);
    // Tường đá (vật cản cao) luôn chặn.
    const r = makeWorld({ obstacles: [rockWall(0, 20, 4, 0.4)] });
    expect(r.blocked(0, 21, 0, 12)).toBe(true);
  });

  it('đánh dấu lính đang núp để HUD hiện khiên', () => {
    const w = makeWorld({ obstacles: [wall(0, 29, 3, 0.4)], enemies: [{ type: 'turret', x: 0, z: 18 }] });
    run(w, 0.2);
    expect(w.soldiers.some((s) => s.inCover)).toBe(true);
  });
});

describe('vật thể phá hủy được', () => {
  it('bắn thùng phuy gây nổ dây chuyền và làm hại kẻ địch gần đó', () => {
    const w = makeWorld({
      obstacles: [{ kind: 'barrel', x: 0, z: 20, hw: 0.42, hd: 0.42 }, { kind: 'barrel', x: 2.2, z: 20, hw: 0.42, hd: 0.42 }],
      enemies: [{ type: 'armored', x: 3.5, z: 19 }],
    });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    const barrel = w.obstacles[0];
    // Hai thùng phuy ở gần nhau: phá thùng thứ nhất làm nổ thùng thứ hai.
    w.explode(barrel.x, barrel.z + 0.5, 0.6, 999, 'player');
    run(w, 0.5);
    expect(w.obstacles.filter((o) => o.kind === 'barrel')).toHaveLength(0);
    const e = w.enemies.find((x) => x.type === 'armored')!;
    expect(e.hp).toBeLessThan(e.maxHp);
  });

  it('thùng phuy nổ làm hại cả đội mình', () => {
    const w = makeWorld({ obstacles: [{ kind: 'barrel', x: 0, z: 28.8, hw: 0.42, hd: 0.42 }] });
    w.explode(0, 28.8, 0.5, 999, 'player');
    run(w, 0.4);
    expect(w.soldiers.some((s) => s.hp < s.maxHp)).toBe(true);
  });

  it('đạn phá được thùng gỗ', () => {
    const w = makeWorld({ obstacles: [{ kind: 'crate', x: 0, z: 20, hw: 0.7, hd: 0.7 }] });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    const crate = w.obstacles[0];
    // Bắn từ xa (không đứng sát thùng) nên đạn trúng thùng thay vì bay qua.
    for (let i = 0; i < 6; i++) {
      w.projectiles.push({
        id: 5000 + i, kind: 'bullet', team: 'player', x: 0, z: 25, vx: 0, vz: -30, damage: 10, aoe: 0, life: 1,
        sx: 0, sz: 25, tx: 0, tz: 0, t: 0, dur: 0,
      });
      run(w, 0.3);
    }
    expect(w.obstacles.includes(crate)).toBe(false);
    expect(w.drainEvents().some((e) => e.type === 'destroyed' && e.kind === 'crate')).toBe(true);
  });
});

describe('vai trò lính', () => {
  const stats = computePlayerStats({ squad: 2 }, 'rifle');

  it('đội mặc định có xạ thủ, cứu thương, bắn tỉa với vũ khí riêng', () => {
    const w = new World(makeLevel({ squad: 4 }), stats, 3);
    expect(w.soldiers.map((s) => s.role)).toEqual(['rifleman', 'gunner', 'medic', 'sniper']);
    expect(w.soldiers[1].weapon.id).toBe('mg');
    expect(w.soldiers[3].weapon.range).toBeGreaterThan(w.soldiers[0].weapon.range);
    expect(w.soldiers[1].maxHp).toBeGreaterThan(w.soldiers[3].maxHp);
  });

  it('lính cứu thương hồi máu cho đồng đội ở gần', () => {
    const w = new World(makeLevel(), stats, { roles: ['rifleman', 'medic'] });
    w.soldiers.splice(2);
    w.soldiers[0].hp = 10;
    run(w, 2);
    expect(w.soldiers[0].hp).toBeCloseTo(10 + MEDIC_HEAL_PER_SEC * 2, 0);
  });

  it('không có lính cứu thương thì không tự hồi máu', () => {
    const w = new World(makeLevel(), stats, { roles: ['rifleman', 'gunner', 'sniper', 'engineer'] });
    w.soldiers[0].hp = 10;
    run(w, 2);
    expect(w.soldiers[0].hp).toBe(10);
  });

  it('công binh cho thêm lựu đạn, tăng sát thương lựu đạn và sửa xe', () => {
    const w = new World(makeLevel({ vehicles: [{ type: 'jeep', x: 0, z: 26 }] }), stats, { roles: ['engineer', 'gunner'] });
    expect(w.grenades).toBe(stats.grenadeCap + 1);
    w.setMoveInput(0, -1);
    run(w, 2);
    const v = w.boarded!;
    expect(v).not.toBeNull();
    v.hp = v.maxHp / 2;
    w.setMoveInput(0, 0);
    run(w, 2);
    expect(v.hp).toBeGreaterThan(v.maxHp / 2);
  });

  it('bắn tỉa hạ được địch ở xa ngoài tầm lính trường', () => {
    const far = { type: 'rifleman', x: 0, z: 15.5 };
    const w = new World(makeLevel({ enemies: [far, { type: 'rifleman', x: 0, z: -38 }] }), stats, { roles: ['sniper'] });
    w.soldiers.splice(1);
    run(w, 0.5);
    expect(w.enemies[0].hp).toBeLessThan(w.enemies[0].maxHp);
    const r = new World(makeLevel({ enemies: [far, { type: 'rifleman', x: 0, z: -38 }] }), stats, { roles: ['rifleman'] });
    r.soldiers.splice(1);
    run(r, 0.5);
    expect(r.enemies[0].hp).toBe(r.enemies[0].maxHp);
  });
});

describe('tiếp viện theo đợt', () => {
  it('đội đi vào vùng thì địch xuất hiện, và địch tiếp viện tính vào mục tiêu', () => {
    const w = makeWorld({
      waves: [{ trigger: { kind: 'zone', x: 0, z: 20, r: 3 }, enemies: [{ type: 'rifleman', x: -15, z: -30 }, { type: 'rifleman', x: 15, z: -30 }] }],
    });
    const before = w.enemies.length;
    expect(w.objectives()[0].total).toBe(before + 2);
    run(w, 0.1);
    expect(w.enemies.length).toBe(before);
    w.setMoveTarget(0, 20);
    run(w, 3);
    expect(w.enemies.length).toBe(before + 2);
    expect(w.drainEvents().some((e) => e.type === 'reinforce')).toBe(true);
    expect(w.objectives()[0].total).toBe(before + 2);
  });

  it('đợt theo thời gian xuất hiện đúng lúc và chỉ một lần', () => {
    const w = makeWorld({ waves: [{ trigger: { kind: 'time', at: 1 }, enemies: [{ type: 'rifleman', x: 15, z: -30 }] }] });
    const before = w.enemies.length;
    run(w, 0.9);
    expect(w.enemies.length).toBe(before);
    run(w, 3);
    expect(w.enemies.length).toBe(before + 1);
  });
});
