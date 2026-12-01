import { describe, expect, it } from 'vitest';
import { dist } from '../src/core/math';
import { makeWorld, run } from './helpers';

describe('di chuyển và đội hình', () => {
  it('người dẫn đầu đi tới điểm đến rồi dừng', () => {
    const w = makeWorld();
    w.setMoveTarget(0, 10);
    run(w, 6);
    const l = w.leader()!;
    expect(dist(l.x, l.z, 0, 10)).toBeLessThan(0.3);
    expect(w.moveTarget).toBeNull();
  });

  it('điểm đến ngoài bản đồ bị kẹp vào trong', () => {
    const w = makeWorld();
    w.setMoveTarget(500, -500);
    expect(Math.abs(w.moveTarget!.x)).toBeLessThanOrEqual(20);
    expect(Math.abs(w.moveTarget!.z)).toBeLessThanOrEqual(40);
  });

  it('lính đi theo người dẫn đầu và giữ khoảng cách', () => {
    const w = makeWorld({}, { squad: 2 });
    w.setMoveTarget(0, -10);
    run(w, 10);
    const [a, ...rest] = w.soldiers;
    for (const s of rest) {
      const d = dist(a.x, a.z, s.x, s.z);
      expect(d).toBeGreaterThan(0.5);
      expect(d).toBeLessThan(4);
    }
  });

  it('không đi xuyên tường', () => {
    const w = makeWorld({ obstacles: [{ kind: 'wall', x: 0, z: 20, hw: 10, hd: 0.4 }] });
    w.setMoveTarget(0, 10);
    for (let i = 0; i < 60 * 12; i++) {
      w.update(1 / 60);
      const l = w.leader()!;
      const inside = Math.abs(l.x) < 10 + l.radius * 0.5 && Math.abs(l.z - 20) < 0.4 + l.radius * 0.5;
      expect(inside).toBe(false);
    }
  });

  it('vòng qua cây đứng chắn chính diện thay vì đứng kẹt', () => {
    const w = makeWorld({ obstacles: [{ kind: 'tree', x: 0, z: 22, hw: 0.45, hd: 0.45 }] });
    w.setMoveTarget(0, 10);
    run(w, 8);
    const l = w.leader()!;
    expect(dist(l.x, l.z, 0, 10)).toBeLessThan(0.5);
  });

  it('vòng qua bức tường dài để tới đích', () => {
    const w = makeWorld({ obstacles: [{ kind: 'wall', x: 0, z: 20, hw: 8, hd: 0.4 }] });
    w.setMoveTarget(0, 10);
    run(w, 14);
    const l = w.leader()!;
    expect(dist(l.x, l.z, 0, 10)).toBeLessThan(0.5);
  });
});

describe('chiến đấu', () => {
  it('lính tự bắn và hạ kẻ địch trong tầm', () => {
    const w = makeWorld({ enemies: [{ type: 'rifleman', x: 0, z: 22 }] });
    run(w, 6);
    expect(w.enemies[0].alive).toBe(false);
    expect(w.kills).toBe(1);
  });

  it('lính không bắn xuyên tường', () => {
    const w = makeWorld({
      obstacles: [{ kind: 'wall', x: 0, z: 26, hw: 8, hd: 0.4 }],
      enemies: [{ type: 'turret', x: 0, z: 22 }],
    });
    run(w, 4);
    expect(w.enemies[0].hp).toBe(w.enemies[0].maxHp);
  });

  it('kẻ địch bắn trúng lính', () => {
    const w = makeWorld({ enemies: [{ type: 'turret', x: 0, z: 22 }] });
    // Tắt hỏa lực người chơi bằng cách đặt tầm bắn xa kẻ địch.
    w.soldiers.forEach((s) => (s.cooldown = 999));
    run(w, 3);
    expect(w.soldiers.some((s) => s.hp < s.maxHp)).toBe(true);
  });

  it('kẻ địch ngoài tầm nhìn đứng yên', () => {
    const w = makeWorld({ enemies: [{ type: 'rifleman', x: 0, z: -30 }] });
    run(w, 2);
    expect(w.enemies[0].z).toBe(-30);
  });

  it('kẻ xung phong gây sát thương cận chiến', () => {
    const w = makeWorld({ enemies: [{ type: 'rusher', x: 0, z: 20 }] });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    run(w, 4);
    expect(w.soldiers.some((s) => s.hp < s.maxHp)).toBe(true);
  });

  it('lựu đạn gây sát thương vùng và tốn đạn', () => {
    const w = makeWorld({
      enemies: [{ type: 'armored', x: 0, z: 20 }, { type: 'armored', x: 1.2, z: 20 }],
    });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    const before = w.grenades;
    expect(w.fireSecondary('grenade', 0.6, 20)).toBe(true);
    expect(w.grenades).toBe(before - 1);
    run(w, 1);
    expect(w.enemies[0].hp).toBeLessThan(w.enemies[0].maxHp);
    expect(w.enemies[1].hp).toBeLessThan(w.enemies[1].maxHp);
  });

  it('hồi chiêu chặn ném liên tiếp', () => {
    const w = makeWorld();
    expect(w.fireSecondary('grenade', 0, 20)).toBe(true);
    expect(w.fireSecondary('grenade', 0, 20)).toBe(false);
  });

  it('tên lửa cần mở khóa', () => {
    expect(makeWorld().fireSecondary('rocket', 0, 0)).toBe(false);
    const w = makeWorld({}, { grenades: 2, rockets: 1 });
    expect(w.fireSecondary('rocket', 0, 0)).toBe(true);
  });

  it('boss đổi pha khi mất máu và gọi lính', () => {
    const w = makeWorld({ objectives: ['killBoss'], enemies: [{ type: 'commander', x: 0, z: 20 }] });
    const boss = w.boss()!;
    w.soldiers.forEach((s) => (s.cooldown = 999));
    run(w, 0.1);
    boss.hp = boss.maxHp * 0.5;
    run(w, 0.2);
    expect(boss.phase).toBe(1);
    expect(w.drainEvents().some((e) => e.type === 'bossPhase')).toBe(true);
    run(w, 10);
    expect(w.enemies.some((e) => !e.original)).toBe(true);
  });
});

describe('mục tiêu và kết quả', () => {
  it('thắng khi hạ hết kẻ địch', () => {
    const w = makeWorld({ enemies: [{ type: 'rifleman', x: 0, z: 22 }] });
    run(w, 8);
    expect(w.status).toBe('won');
    const r = w.result();
    expect(r.won).toBe(true);
    expect(r.stars).toBeGreaterThanOrEqual(1);
    expect(r.score).toBeGreaterThan(0);
  });

  it('thua khi cả đội chết và mất medal không hồi sinh được ai', () => {
    const w = makeWorld({ enemies: [{ type: 'rifleman', x: 0, z: 10 }] });
    for (const s of [...w.soldiers]) w.hurtPlayerUnit(s, 9999);
    run(w, 0.1);
    expect(w.status).toBe('lost');
    expect(w.result().won).toBe(false);
    expect(w.result().stars).toBe(0);
  });

  it('phá hủy công trình mục tiêu', () => {
    const w = makeWorld({
      objectives: ['destroy'],
      buildings: [{ kind: 'radar', x: 0, z: 22, hw: 1.5, hd: 1.5, hp: 60, target: true }],
    });
    run(w, 10);
    expect(w.buildings[0].alive).toBe(false);
    expect(w.status).toBe('won');
  });

  it('giải cứu tù binh rồi rút quân', () => {
    const w = makeWorld({
      objectives: ['rescue', 'reach'],
      prisoners: [{ x: 0, z: 20 }],
      extraction: { x: 0, z: 0, r: 3 },
    });
    // Chưa giải cứu thì đến điểm đón cũng không tính.
    w.leader()!.z = 0.5;
    run(w, 0.1);
    expect(w.reached).toBe(false);
    w.setMoveTarget(0, 20);
    run(w, 4);
    expect(w.rescuedCount).toBe(1);
    expect(w.objectives().find((o) => o.type === 'reach')!.active).toBe(true);
    expect(w.status).toBe('playing');
    w.setMoveTarget(0, 0);
    run(w, 6);
    expect(w.reached).toBe(true);
    expect(w.status).toBe('won');
  });

  it('hạ boss để thắng', () => {
    const w = makeWorld({ objectives: ['killBoss'], enemies: [{ type: 'commander', x: 0, z: 0 }] });
    expect(w.status).toBe('playing');
    w.hurtEnemy(w.boss()!, 99999);
    run(w, 0.1);
    expect(w.status).toBe('won');
  });
});

describe('vật phẩm', () => {
  it('nhặt tiền', () => {
    const w = makeWorld({ pickups: [{ kind: 'coin', x: 0, z: 30.5, value: 25 }] });
    run(w, 0.1);
    expect(w.coinsCollected).toBe(25);
    expect(w.pickups).toHaveLength(0);
  });

  it('chỉ nhặt hòm máu khi có người bị thương', () => {
    const w = makeWorld({ pickups: [{ kind: 'health', x: 0, z: 30.5 }] });
    run(w, 0.1);
    expect(w.pickups).toHaveLength(1);
    w.soldiers[0].hp = 10;
    run(w, 0.1);
    expect(w.pickups).toHaveLength(0);
    expect(w.soldiers[0].hp).toBeGreaterThan(10);
  });

  it('lính chết rơi huy chương và huy chương hồi sinh lính', () => {
    const w = makeWorld({ enemies: [{ type: 'rifleman', x: 0, z: -30 }] });
    const victim = w.soldiers[1];
    w.hurtPlayerUnit(victim, 999);
    expect(victim.alive).toBe(false);
    const medal = w.pickups.find((p) => p.kind === 'medal')!;
    expect(medal).toBeDefined();
    w.setMoveTarget(medal.x, medal.z);
    run(w, 3);
    expect(victim.alive).toBe(true);
    expect(w.soldiers.every((s) => s.alive)).toBe(true);
  });

  it('huy chương không bị nhặt khi cả đội còn sống', () => {
    const w = makeWorld({ pickups: [{ kind: 'ammo', x: 0, z: 30.5 }] });
    run(w, 0.1);
    expect(w.pickups).toHaveLength(1);
  });

  it('nhặt đạn khi đã dùng', () => {
    const w = makeWorld({ pickups: [{ kind: 'ammo', x: 0, z: 30.5 }] });
    w.grenades = 0;
    run(w, 0.1);
    expect(w.grenades).toBe(1);
  });
});

describe('xe cộ', () => {
  it('lên xe, lái, rồi xuống xe', () => {
    const w = makeWorld({ vehicles: [{ type: 'jeep', x: 0, z: 24 }] });
    w.setMoveTarget(0, 24);
    run(w, 3);
    expect(w.boarded).not.toBeNull();
    expect(w.soldiers.every((s) => s.hidden)).toBe(true);
    w.setMoveTarget(0, 5);
    run(w, 4);
    expect(w.boarded!.z).toBeLessThan(10);
    w.dismount();
    expect(w.boarded).toBeNull();
    expect(w.soldiers.every((s) => !s.hidden)).toBe(true);
  });

  it('xe tăng húc đổ hàng rào, xe jeep thì không', () => {
    const fence = { kind: 'fence' as const, x: 0, z: 15, hw: 6, hd: 0.25 };
    const tank = makeWorld({ vehicles: [{ type: 'tank', x: 0, z: 24 }], obstacles: [fence] });
    tank.setMoveTarget(0, 24);
    run(tank, 3);
    tank.setMoveTarget(0, 8);
    run(tank, 6);
    expect(tank.obstacles).toHaveLength(0);
    expect(tank.boarded!.z).toBeLessThan(12);

    const jeep = makeWorld({ vehicles: [{ type: 'jeep', x: 0, z: 24 }], obstacles: [fence] });
    jeep.setMoveTarget(0, 24);
    run(jeep, 3);
    jeep.setMoveTarget(0, 8);
    run(jeep, 6);
    // Xe jeep không phá được hàng rào, nhưng tự vòng qua.
    expect(jeep.obstacles).toHaveLength(1);
  });

  it('xe bị phá hủy thì lính nhảy ra', () => {
    const w = makeWorld({ vehicles: [{ type: 'jeep', x: 0, z: 24 }] });
    w.setMoveTarget(0, 24);
    run(w, 3);
    const v = w.boarded!;
    w.hurtPlayerUnit(v, 99999);
    expect(w.boarded).toBeNull();
    expect(v.alive).toBe(false);
    expect(w.soldiers.every((s) => !s.hidden && s.alive)).toBe(true);
  });

  it('xe tăng bắn và hạ kẻ địch', () => {
    const w = makeWorld({
      vehicles: [{ type: 'tank', x: 0, z: 24 }],
      enemies: [{ type: 'armored', x: 0, z: 12 }],
    });
    w.setMoveTarget(0, 24);
    run(w, 3);
    run(w, 6);
    expect(w.enemies[0].alive).toBe(false);
  });
});
