import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/data/enemies';
import { BOMB_FUSE, BOMB_PLANT_TIME } from '../src/game/systems/objectives';
import { makeWorld, run } from './helpers';

/** Một kẻ địch ở xa để màn chưa kết thúc. */
const FAR = { type: 'rifleman', x: 0, z: -38 };

describe('địch mới', () => {
  it('lính bắn tỉa ngắm trước rồi mới bắn', () => {
    const w = makeWorld({ enemies: [{ type: 'sniper', x: 0, z: 14 }, FAR] });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    const s = w.enemies[0];
    s.cooldown = 0;
    run(w, (ENEMIES.sniper.aimTime ?? 1) * 0.7);
    expect(s.aimT).toBeGreaterThan(0);
    expect(w.projectiles.filter((p) => p.team === 'enemy')).toHaveLength(0);
    run(w, 1.5);
    expect(w.soldiers.some((x) => x.hp < x.maxHp)).toBe(true);
  });

  it('chó chạy nhanh và cắn', () => {
    const w = makeWorld({ enemies: [{ type: 'dog', x: 0, z: 18 }, FAR] });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    run(w, 2.5);
    expect(w.soldiers.some((x) => x.hp < x.maxHp)).toBe(true);
  });

  it('xe tăng địch bắn đạn pháo nổ', () => {
    const w = makeWorld({ enemies: [{ type: 'enemyTank', x: 0, z: 19 }, FAR] });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    w.enemies[0].cooldown = 0;
    run(w, 0.1);
    const shell = w.projectiles.find((p) => p.team === 'enemy');
    expect(shell?.kind).toBe('shell');
    expect(shell?.aoe).toBeGreaterThan(0);
  });

  it('xe chở quân tới điểm thả rồi cho lính xuống', () => {
    const w = makeWorld({
      waves: [{ trigger: { kind: 'time', at: 0.1 }, enemies: [{ type: 'rifleman', x: 10, z: 0 }, { type: 'rifleman', x: 10, z: 0 }], truck: { from: { x: 18, z: -30 }, to: { x: 10, z: 0 } } }],
    });
    const before = w.enemies.length;
    run(w, 0.3);
    const truck = w.enemies.find((e) => e.type === 'truck')!;
    expect(truck.cargo).toHaveLength(2);
    // Lính còn trên xe vẫn tính vào mục tiêu tiêu diệt.
    expect(w.objectives()[0].total).toBe(before + 2);
    run(w, 12);
    expect(w.enemies.filter((e) => e.type === 'rifleman' && e.alive).length).toBeGreaterThanOrEqual(before + 1);
    expect(truck.cargo).toBeUndefined();
  });

  it('phá xe chở quân khi còn chở lính thì lính chết theo', () => {
    const w = makeWorld({
      waves: [{ trigger: { kind: 'time', at: 0.1 }, enemies: [{ type: 'gunner', x: 0, z: 0 }, { type: 'gunner', x: 0, z: 0 }], truck: { from: { x: 18, z: -30 }, to: { x: 0, z: 0 } } }],
    });
    run(w, 0.3);
    const truck = w.enemies.find((e) => e.type === 'truck')!;
    const kills = w.kills;
    w.hurtEnemy(truck, 1e6);
    expect(w.kills).toBe(kills + 3);
    const gunners = w.enemies.filter((e) => e.type === 'gunner');
    expect(gunners).toHaveLength(2);
    expect(gunners.every((g) => !g.alive)).toBe(true);
  });

  it('boss Tướng Thép bắn đạn pháo ở pha đầu và gọi chó ở pha sau', () => {
    const w = makeWorld({ objectives: ['killBoss'], enemies: [{ type: 'ironGeneral', x: 0, z: 20 }] });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    const boss = w.boss()!;
    boss.cooldown = 0;
    run(w, 0.1);
    expect(w.projectiles.some((p) => p.team === 'enemy' && p.kind === 'shell')).toBe(true);
    boss.hp = boss.maxHp * 0.5;
    run(w, 9);
    expect(w.enemies.some((e) => e.type === 'dog')).toBe(true);
  });
});

describe('hộ tống', () => {
  const escort = { path: [{ x: 0, z: 26 }, { x: 0, z: 10 }], hp: 300 };

  it('xe đi khi đội ở gần, tới đích thì thắng', () => {
    const w = makeWorld({ objectives: ['escort'], enemies: [FAR], escort });
    run(w, 1);
    expect(w.escort!.z).toBeLessThan(26);
    w.setMoveTarget(0, 12);
    run(w, 10);
    expect(w.escort!.arrived).toBe(true);
    expect(w.objectives()[0]).toMatchObject({ done: true, current: 100 });
    expect(w.status).toBe('won');
  });

  it('xe dừng khi có địch ở gần hoặc đội bỏ xa', () => {
    const near = makeWorld({ objectives: ['escort'], enemies: [{ type: 'turret', x: 6, z: 22 }], escort });
    near.soldiers.forEach((s) => (s.cooldown = 999));
    run(near, 1);
    expect(near.escort!.z).toBeCloseTo(26, 1);

    const alone = makeWorld({ objectives: ['escort'], enemies: [FAR], escort, start: { x: 0, z: -20 } });
    run(alone, 1);
    expect(alone.escort!.z).toBeCloseTo(26, 1);
  });

  it('xe bị phá thì thua', () => {
    const w = makeWorld({ objectives: ['escort'], enemies: [FAR], escort });
    w.hurtPlayerUnit(w.escort!, 1e6);
    run(w, 0.1);
    expect(w.status).toBe('lost');
  });

  it('địch nhắm bắn cả xe hộ tống', () => {
    const w = makeWorld({ objectives: ['escort'], enemies: [{ type: 'rifleman', x: 0, z: 16 }], escort, start: { x: 12, z: 34 } });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    run(w, 4);
    expect(w.escort!.hp).toBeLessThan(w.escort!.maxHp);
  });
});

describe('phòng thủ', () => {
  const defend = { x: 0, z: 20, r: 4, duration: 3 };

  it('chỉ tính giờ khi có lính đứng trong vùng', () => {
    const w = makeWorld({ objectives: ['defend'], enemies: [FAR], defend });
    run(w, 1);
    expect(w.defendProgress).toBe(0);
    w.setMoveTarget(0, 20);
    run(w, 6);
    expect(w.defendProgress).toBeCloseTo(3);
    expect(w.status).toBe('won');
  });

  it('đợt tiếp viện kích hoạt theo thời gian giữ vùng', () => {
    const w = makeWorld({
      objectives: ['defend'], enemies: [FAR], defend: { ...defend, duration: 30 },
      waves: [{ trigger: { kind: 'defend', at: 1 }, enemies: [{ type: 'rifleman', x: 15, z: -30 }] }],
    });
    const before = w.enemies.length;
    run(w, 3);
    expect(w.enemies.length).toBe(before);
    w.soldiers.forEach((s) => (s.z = 20));
    run(w, 1.5);
    expect(w.enemies.length).toBe(before + 1);
  });
});

describe('đặt bom', () => {
  const site = { x: 0, z: 26 };

  it('đứng đủ lâu thì đặt được bom, bom nổ sau thời gian chờ', () => {
    const w = makeWorld({ objectives: ['bomb'], enemies: [FAR], bombSites: [site] });
    w.setMoveTarget(site.x, site.z);
    run(w, BOMB_PLANT_TIME + 1.5);
    expect(w.bombs[0].planted).toBe(true);
    // Chạy ra xa trước khi bom nổ.
    w.setMoveTarget(0, 0);
    run(w, BOMB_FUSE);
    expect(w.bombs[0].exploded).toBe(true);
    expect(w.status).toBe('won');
    expect(w.soldiers.every((s) => s.hp === s.maxHp)).toBe(true);
  });

  it('rời điểm đặt thì phải đặt lại từ đầu', () => {
    const w = makeWorld({ objectives: ['bomb'], enemies: [FAR], bombSites: [site] });
    w.setMoveTarget(site.x, site.z);
    run(w, 2.5);
    expect(w.bombs[0].plant).toBeGreaterThan(0);
    w.setMoveTarget(0, 10);
    run(w, 2);
    expect(w.bombs[0].plant).toBe(0);
    expect(w.bombs[0].planted).toBe(false);
  });

  it('đứng gần bom khi nổ thì bị thương', () => {
    const w = makeWorld({ objectives: ['bomb'], enemies: [FAR], bombSites: [site] });
    w.setMoveTarget(site.x, site.z);
    run(w, BOMB_PLANT_TIME + BOMB_FUSE + 2);
    expect(w.bombs[0].exploded).toBe(true);
    // Đứng ngay trên bom (sát thương 600) thì cả đội chết.
    expect(w.soldiers.every((s) => !s.alive)).toBe(true);
    expect(w.status).toBe('lost');
  });
});
