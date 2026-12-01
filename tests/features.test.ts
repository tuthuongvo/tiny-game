import { describe, expect, it } from 'vitest';
import { dist } from '../src/core/math';
import { makeWorld, run } from './helpers';

describe('di chuyển bằng joystick', () => {
  it('đội đi theo hướng joystick và dừng khi thả', () => {
    const w = makeWorld();
    const start = w.leader()!.z;
    w.setMoveInput(0, -1);
    run(w, 1);
    const moved = start - w.leader()!.z;
    expect(moved).toBeGreaterThan(4);
    w.setMoveInput(0, 0);
    const stopAt = w.leader()!.z;
    run(w, 0.5);
    expect(Math.abs(w.leader()!.z - stopAt)).toBeLessThan(0.05);
  });

  it('đẩy nhẹ joystick thì đi chậm hơn', () => {
    const full = makeWorld();
    const half = makeWorld();
    full.setMoveInput(1, 0);
    half.setMoveInput(0.5, 0);
    run(full, 1);
    run(half, 1);
    expect(half.leader()!.x).toBeLessThan(full.leader()!.x);
  });

  it('vùng chết nhỏ bị bỏ qua và joystick hủy điểm đến', () => {
    const w = makeWorld();
    w.setMoveTarget(0, 0);
    w.setMoveInput(0.05, 0.05);
    expect(w.moveTarget).not.toBeNull();
    w.setMoveInput(0, 1);
    expect(w.moveTarget).toBeNull();
  });

  it('đi vào xe trống thì lên xe, xuống xe xong không lên lại ngay', () => {
    const w = makeWorld({ vehicles: [{ type: 'jeep', x: 0, z: 26 }] });
    w.setMoveInput(0, -1);
    run(w, 2);
    expect(w.boarded).not.toBeNull();
    w.setMoveInput(0, 0);
    w.dismount();
    w.setMoveInput(0, -1);
    run(w, 0.3);
    expect(w.boarded).toBeNull();
  });
});

describe('hộp cứu thương', () => {
  it('hồi máu cả đội và trừ một hộp', () => {
    const w = makeWorld();
    const before = w.medkits;
    w.soldiers.forEach((s) => (s.hp = 20));
    expect(w.useMedkit()).toBe(true);
    expect(w.medkits).toBe(before - 1);
    expect(w.soldiers.every((s) => s.hp > 20)).toBe(true);
  });

  it('không dùng khi cả đội đầy máu hoặc hết hộp', () => {
    const w = makeWorld();
    expect(w.useMedkit()).toBe(false);
    w.soldiers[0].hp = 10;
    w.medkits = 0;
    expect(w.useMedkit()).toBe(false);
  });

  it('nhặt hộp cứu thương khi chưa đầy', () => {
    const w = makeWorld({ pickups: [] });
    w.pickups.push({ id: 999, kind: 'medkit', x: 0, z: 30.5, value: 0 });
    run(w, 0.1);
    expect(w.pickups.some((p) => p.kind === 'medkit')).toBe(true);
    w.medkits = 0;
    run(w, 0.1);
    expect(w.medkits).toBe(1);
  });
});

describe('pháo kích', () => {
  it('nhắm vào cụm địch đông nhất và gây sát thương', () => {
    const w = makeWorld({
      enemies: [
        { type: 'armored', x: 8, z: 18 }, { type: 'armored', x: 9, z: 19 }, { type: 'armored', x: 8, z: 20 },
        { type: 'rifleman', x: -8, z: 18 },
      ],
    });
    const t = w.strikeTarget()!;
    expect(dist(t.x, t.z, 8.3, 19)).toBeLessThan(2);
    w.soldiers.forEach((s) => (s.cooldown = 999));
    expect(w.callAirstrike()).toBe(true);
    run(w, 2);
    const cluster = w.enemies.slice(0, 3);
    expect(cluster.every((e) => !e.alive || e.hp < e.maxHp)).toBe(true);
  });

  it('có thời gian hồi chiêu', () => {
    const w = makeWorld();
    expect(w.callAirstrike()).toBe(true);
    expect(w.callAirstrike()).toBe(false);
    expect(w.specialCooldown).toBeCloseTo(w.stats.airstrikeCooldown);
    run(w, w.stats.airstrikeCooldown + 0.1);
    expect(w.callAirstrike()).toBe(true);
  });

  it('không làm hại đội mình', () => {
    const w = makeWorld();
    const l = w.leader()!;
    l.facing = 0;
    w.projectiles.push({
      id: 1000, kind: 'strike', team: 'player', x: l.x, z: l.z, vx: 0, vz: 0, damage: 500, aoe: 3, life: 0.1,
      sx: l.x, sz: l.z, tx: l.x, tz: l.z, t: 0, dur: 0.1,
    });
    run(w, 0.3);
    expect(w.soldiers.every((s) => s.hp === s.maxHp)).toBe(true);
  });
});

describe('kinh nghiệm và kim cương', () => {
  it('hạ địch cho kinh nghiệm, thắng được thêm kinh nghiệm hoàn thành', () => {
    const w = makeWorld({ enemies: [{ type: 'rifleman', x: 0, z: 22 }] });
    run(w, 8);
    expect(w.status).toBe('won');
    expect(w.xpGained).toBeGreaterThan(0);
    expect(w.result().xp).toBeGreaterThan(w.xpGained);
  });

  it('thua chỉ giữ một nửa kinh nghiệm', () => {
    const w = makeWorld();
    w.xpGained = 41;
    for (const s of [...w.soldiers]) w.hurtPlayerUnit(s, 9999);
    run(w, 0.1);
    expect(w.result().xp).toBe(20);
  });

  it('boss rơi kim cương và nhặt được', () => {
    // Thêm một lính ở xa để màn chưa kết thúc ngay khi boss chết.
    const w = makeWorld({ enemies: [{ type: 'commander', x: 0, z: 27 }, { type: 'rifleman', x: 0, z: -38 }] });
    w.hurtEnemy(w.boss()!, 99999);
    const gem = w.pickups.find((p) => p.kind === 'gem')!;
    expect(gem.value).toBe(5);
    w.setMoveTarget(gem.x, gem.z);
    run(w, 1.5);
    expect(w.gemsCollected).toBeGreaterThanOrEqual(5);
  });

  it('tự ngắm chỉ chọn địch nhìn thấy trong tầm', () => {
    const w = makeWorld({
      obstacles: [{ kind: 'wall', x: 6, z: 24, hw: 3, hd: 0.4 }],
      enemies: [{ type: 'rifleman', x: 6, z: 20 }, { type: 'rifleman', x: -4, z: 24 }],
    });
    const t = w.autoAimTarget(14)!;
    expect(t).toEqual({ x: -4, z: 24 });
    expect(w.autoAimTarget(1)).toBeNull();
  });
});
