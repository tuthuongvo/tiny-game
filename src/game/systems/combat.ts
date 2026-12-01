import { dist, facingOf } from '../../core/math';
import type { Box } from '../../data/levels';
import { LOW_COVER } from '../../data/levels';
import { ENGINEER_REPAIR_PER_SEC, MEDIC_HEAL_PER_SEC, MEDIC_RADIUS } from '../../data/roles';
import { distToBox, segmentHitsBox } from '../geometry';
import { xpForKill } from '../progression';
import type { Building, Enemy, Mover, Obstacle, Projectile, Team, Vehicle } from '../types';
import type { World } from '../world';
import { dropPickup } from './pickups';
import { unloadTruck } from './spawner';

/** Khoảng cách (từ mép vật cản thấp) để được tính là đang núp sau nó. */
export const COVER_DIST = 1.4;
/** Hệ số sát thương đạn khi mục tiêu đang núp. */
export const COVER_DAMAGE = 0.5;

interface Target {
  x: number;
  z: number;
  enemy?: Enemy;
  building?: Building;
}

const isLow = (o: Box & { kind?: string }) => o.kind !== undefined && LOW_COVER.has(o.kind as Obstacle['kind']);

/**
 * Có vật cản chặn tầm nhìn giữa hai điểm không. Vật cản thấp (bao cát, thùng, hàng rào)
 * không chặn nếu một trong hai đầu đang đứng sát nó: đứng sau bao cát thì bắn qua được.
 */
export function blocked(w: World, x1: number, z1: number, x2: number, z2: number, ignore?: Box): boolean {
  for (const o of w.obstacles) {
    if (o === ignore || !segmentHitsBox(x1, z1, x2, z2, o)) continue;
    if (isLow(o) && (distToBox(x1, z1, o) <= COVER_DIST || distToBox(x2, z2, o) <= COVER_DIST)) continue;
    return true;
  }
  for (const b of w.buildings) {
    if (b.alive && b !== ignore && segmentHitsBox(x1, z1, x2, z2, b)) return true;
  }
  return false;
}

/** Vật cản thấp nằm giữa kẻ bắn và mục tiêu, sát mục tiêu (mục tiêu đang núp sau nó). */
export function coverFor(w: World, fromX: number, fromZ: number, tx: number, tz: number): Obstacle | null {
  for (const o of w.obstacles) {
    if (!isLow(o)) continue;
    if (distToBox(tx, tz, o) > COVER_DIST) continue;
    if (distToBox(fromX, fromZ, o) <= COVER_DIST) continue;
    if (segmentHitsBox(fromX, fromZ, tx, tz, o)) return o;
  }
  return null;
}

function findTarget(w: World, x: number, z: number, range: number): Target | null {
  let best: Target | null = null;
  let bd = Infinity;
  for (const e of w.enemies) {
    // Ninja đang tàng hình: lính ta không tự nhắm được.
    if (!e.alive || e.cloaked) continue;
    const d = dist(x, z, e.x, e.z);
    if (d - e.radius > range || d >= bd) continue;
    if (blocked(w, x, z, e.x, e.z)) continue;
    bd = d;
    best = { x: e.x, z: e.z, enemy: e };
  }
  for (const b of w.buildings) {
    if (!b.alive || !b.target) continue;
    const d = distToBox(x, z, b);
    if (d > range || d >= bd) continue;
    if (blocked(w, x, z, b.x, b.z, b)) continue;
    bd = d;
    best = { x: b.x, z: b.z, building: b };
  }
  return best;
}

export function spawnProjectile(
  w: World, kind: Projectile['kind'], team: Team, x: number, z: number, angle: number, speed: number,
  damage: number, life: number, aoe: number,
): void {
  const dx = Math.sin(angle);
  const dz = Math.cos(angle);
  const off = kind === 'bullet' ? 0.5 : 0.8;
  w.projectiles.push({
    id: w.newId(), kind, team, x: x + dx * off, z: z + dz * off, vx: dx * speed, vz: dz * speed, damage, aoe, life,
    sx: x, sz: z, tx: 0, tz: 0, t: 0, dur: 0,
  });
}

export function updatePlayerCombat(w: World, dt: number): void {
  if (w.boarded) {
    const v = w.boarded;
    v.cooldown -= dt;
    // Công binh ngồi trong xe sửa xe dần.
    if (w.soldiers.some((s) => s.alive && s.role === 'engineer')) {
      v.hp = Math.min(v.maxHp, v.hp + v.maxHp * ENGINEER_REPAIR_PER_SEC * dt);
    }
    const t = findTarget(w, v.x, v.z, v.def.range);
    if (t) {
      v.facing = facingOf(t.x - v.x, t.z - v.z);
      if (v.cooldown <= 0) {
        v.cooldown = v.def.fireInterval / w.stats.fireRateMul;
        v.shotAt = w.time;
        const ang = v.facing + (w.rng() - 0.5) * 0.06;
        const dmg = v.def.damage * w.stats.damageMul;
        const life = (v.def.range + 2) / v.def.bulletSpeed;
        spawnProjectile(w, v.def.aoe > 0 ? 'shell' : 'bullet', 'player', v.x, v.z, ang, v.def.bulletSpeed, dmg, life, v.def.aoe);
        w.events.push({ type: 'shot', team: 'player', x: v.x, z: v.z, heavy: v.def.aoe > 0 });
      }
    }
    return;
  }
  const alive = w.soldiers.filter((s) => s.alive && !s.hidden);
  // Lính cứu thương hồi máu cho đồng đội ở gần (kể cả chính mình).
  for (const medic of alive) {
    if (medic.role !== 'medic') continue;
    for (const s of alive) {
      if (s.hp < s.maxHp && dist(medic.x, medic.z, s.x, s.z) <= MEDIC_RADIUS) {
        s.hp = Math.min(s.maxHp, s.hp + MEDIC_HEAL_PER_SEC * dt);
      }
    }
  }
  for (const s of alive) {
    const wpn = s.weapon;
    s.cooldown -= dt;
    const t = findTarget(w, s.x, s.z, wpn.range);
    if (!t) continue;
    s.facing = facingOf(t.x - s.x, t.z - s.z);
    if (s.cooldown > 0) continue;
    s.cooldown = wpn.fireInterval / w.stats.fireRateMul + w.rng() * 0.04;
    s.shotAt = w.time;
    for (let i = 0; i < wpn.pellets; i++) {
      const ang = s.facing + (w.rng() - 0.5) * 2 * wpn.spread;
      spawnProjectile(w, 'bullet', 'player', s.x, s.z, ang, wpn.bulletSpeed, wpn.damage * w.stats.damageMul * s.dmgMul, (wpn.range + 1.5) / wpn.bulletSpeed, 0);
    }
    w.events.push({ type: 'shot', team: 'player', x: s.x, z: s.z, heavy: wpn.id === 'sniper' });
  }
}

/** Cập nhật cờ "đang núp" để HUD và renderer hiển thị khiên. */
export function updateCoverFlags(w: World): void {
  for (const s of w.soldiers) {
    s.inCover = false;
    if (!s.alive || s.hidden) continue;
    let near: Enemy | null = null;
    let bd = 15;
    for (const e of w.enemies) {
      if (!e.alive || e.alert <= 0) continue;
      const d = dist(s.x, s.z, e.x, e.z);
      if (d < bd) {
        bd = d;
        near = e;
      }
    }
    if (near) s.inCover = coverFor(w, near.x, near.z, s.x, s.z) !== null;
  }
  for (const e of w.enemies) {
    e.inCover = false;
    if (!e.alive || e.alert <= 0) continue;
    const a = w.anchor();
    if (a) e.inCover = coverFor(w, a.x, a.z, e.x, e.z) !== null;
  }
}

/** Đạn chạm vật cản: trả về true nếu đạn bị chặn lại. */
function bulletVsObstacle(w: World, p: Projectile, o: Obstacle): boolean {
  if (isLow(o)) {
    // Kẻ bắn đứng sát vật cản: đạn bay qua phía trên.
    if (distToBox(p.sx, p.sz, o) <= COVER_DIST) return false;
    // Có mục tiêu đang núp ngay sau vật cản: đạn vẫn bay qua nhưng sát thương giảm.
    const victims: Mover[] = p.team === 'player' ? w.enemies.filter((e) => e.alive) : w.enemyTargets();
    const shielded = victims.some((u) => distToBox(u.x, u.z, o) <= COVER_DIST && dist(u.x, u.z, p.x, p.z) <= 3);
    if (shielded) {
      p.covered = true;
      return false;
    }
  }
  if (o.hp !== undefined && p.aoe === 0) hurtObstacle(w, o, p.damage);
  return true;
}

export function updateProjectiles(w: World, dt: number): void {
  // Nổ dây chuyền được xếp hàng để có độ trễ nhỏ giữa các thùng phuy.
  for (let i = w.pendingBlasts.length - 1; i >= 0; i--) {
    const b = w.pendingBlasts[i];
    if (b.at > w.time) continue;
    w.pendingBlasts.splice(i, 1);
    explode(w, b.x, b.z, b.radius, b.damage, 'all');
  }
  for (let i = w.projectiles.length - 1; i >= 0; i--) {
    const p = w.projectiles[i];
    if (p.kind === 'strike' || p.kind === 'bomb') {
      p.t += dt;
      if (p.t >= p.dur) {
        // Bom cảm tử làm hại cả hai phe (bắn hạ lính cảm tử giữa đám địch cũng có lợi).
        explode(w, p.x, p.z, p.aoe, p.damage, p.kind === 'bomb' ? 'all' : p.team);
        w.projectiles.splice(i, 1);
      }
      continue;
    }
    if (p.kind === 'mine') {
      if (updateMine(w, p, dt)) w.projectiles.splice(i, 1);
      continue;
    }
    if (p.kind === 'grenade' || p.kind === 'mortar') {
      p.t += dt;
      const k = Math.min(1, p.t / p.dur);
      p.x = p.sx + (p.tx - p.sx) * k;
      p.z = p.sz + (p.tz - p.sz) * k;
      if (k >= 1) {
        explode(w, p.x, p.z, p.aoe, p.damage, p.team);
        w.projectiles.splice(i, 1);
      }
      continue;
    }
    const px = p.x;
    const pz = p.z;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.life -= dt;
    let done = false;

    for (const b of w.buildings) {
      if (b.alive && segmentHitsBox(px, pz, p.x, p.z, b)) {
        if (p.team === 'player' && p.aoe === 0) hurtBuilding(w, b, p.damage);
        done = true;
        break;
      }
    }
    if (!done) {
      for (const o of w.obstacles) {
        if (segmentHitsBox(px, pz, p.x, p.z, o) && bulletVsObstacle(w, p, o)) {
          done = true;
          break;
        }
      }
    }
    if (!done) {
      const k = p.covered ? COVER_DAMAGE : 1;
      if (p.team === 'player') {
        for (const e of w.enemies) {
          if (e.alive && dist(p.x, p.z, e.x, e.z) <= e.radius + 0.12) {
            if (p.aoe === 0) hurtEnemy(w, e, p.damage * k * shieldFactor(w, e, p.vx, p.vz));
            done = true;
            break;
          }
        }
      } else {
        for (const u of w.enemyTargets()) {
          if (dist(p.x, p.z, u.x, u.z) <= u.radius + 0.12) {
            hurtPlayerUnit(w, u, p.damage * k);
            done = true;
            break;
          }
        }
      }
    }
    if (p.life <= 0) done = true;
    if (done) {
      if (p.aoe > 0) explode(w, p.x, p.z, p.aoe, p.damage, p.team);
      w.projectiles.splice(i, 1);
    }
  }
}

/** Vụ nổ. `team` là phe gây nổ: chỉ làm hại phe kia. `all` (thùng phuy): làm hại tất cả. */
export function explode(w: World, x: number, z: number, radius: number, damage: number, team: Team | 'all'): void {
  w.events.push({ type: 'explosion', x, z, radius });
  const falloff = (d: number) => (d <= radius * 0.5 ? 1 : 1 - 0.6 * ((d - radius * 0.5) / (radius * 0.5)));
  if (team !== 'enemy') {
    for (const e of w.enemies) {
      if (!e.alive) continue;
      const d = dist(x, z, e.x, e.z);
      if (d <= radius + e.radius) hurtEnemy(w, e, damage * falloff(Math.min(d, radius)));
    }
    for (const b of w.buildings) {
      if (b.alive && distToBox(x, z, b) <= radius) hurtBuilding(w, b, damage * 0.8);
    }
  }
  if (team !== 'player') {
    for (const u of w.enemyTargets()) {
      const d = dist(x, z, u.x, u.z);
      if (d <= radius + u.radius) hurtPlayerUnit(w, u, damage * falloff(Math.min(d, radius)));
    }
  }
  // Vụ nổ làm mìn ở gần nổ theo (ném lựu đạn để dọn mìn).
  for (const p of w.projectiles) {
    if (p.kind === 'mine' && p.life < 0 && dist(x, z, p.x, p.z) <= radius) p.life = 0.1;
  }
  // Vụ nổ phá thùng, thùng phuy và hàng rào ở gần.
  for (let i = w.obstacles.length - 1; i >= 0; i--) {
    const o = w.obstacles[i];
    const d = distToBox(x, z, o);
    if (o.hp !== undefined && d <= radius) hurtObstacle(w, o, damage);
    else if (o.kind === 'fence' && d <= radius * 0.6) destroyObstacle(w, o);
  }
}

// ---------- Sát thương ----------

export function hurtObstacle(w: World, o: Obstacle, dmg: number): void {
  if (o.hp === undefined || o.hp <= 0) return;
  o.hp -= dmg;
  o.hitFlash = 0.12;
  if (o.hp <= 0) destroyObstacle(w, o);
}

function destroyObstacle(w: World, o: Obstacle): void {
  const i = w.obstacles.indexOf(o);
  if (i < 0) return;
  w.removeObstacle(i);
  o.hp = 0;
  const kind = o.kind === 'barrel' ? 'barrel' : o.kind === 'fence' ? 'fence' : 'crate';
  w.events.push({ type: 'destroyed', kind, x: o.x, z: o.z });
  if (o.kind === 'barrel') {
    w.tally.barrels++;
    w.pendingBlasts.push({ x: o.x, z: o.z, radius: 3, damage: 80, at: w.time + 0.12 });
  } else if (o.kind === 'crate' && w.rng() < 0.4) {
    const r = w.rng();
    dropPickup(w, r < 0.4 ? 'coin' : r < 0.7 ? 'health' : r < 0.9 ? 'ammo' : 'medkit', o.x, o.z, 12);
  }
}

export function hurtEnemy(w: World, e: Enemy, dmg: number): void {
  if (!e.alive) return;
  e.hp -= dmg * e.def.damageTaken * w.difficultyEnemyDamageTaken * (e.aura?.armor ?? 1);
  // Ninja trúng đòn thì lộ diện một lúc.
  if (e.def.cloak) {
    e.revealT = e.def.cloak.afterHit;
    e.cloaked = false;
  }
  e.hitFlash = 0.12;
  e.alert = 6;
  w.events.push({ type: 'hit', x: e.x, z: e.z });
  for (const o of w.enemies) {
    if (o.alive && o !== e && dist(o.x, o.z, e.x, e.z) < 8) o.alert = Math.max(o.alert, 4);
  }
  if (e.hp <= 0) killEnemy(w, e);
}

/** Bán kính kích nổ mìn (cộng bán kính của lính hoặc xe) và độ trễ từ lúc dẫm tới lúc nổ. */
export const MINE_TRIGGER = 0.9;
export const MINE_FUSE = 0.3;

/** Mìn: chờ sẵn sàng, bị dẫm (lính, xe phe ta hoặc xe hộ tống) thì kêu bíp và nổ sau `MINE_FUSE` giây. */
function updateMine(w: World, p: Projectile, dt: number): boolean {
  p.t += dt;
  if (p.life < 0) {
    if (p.t < p.dur) return false;
    if (w.enemyTargets().some((u) => dist(u.x, u.z, p.x, p.z) <= u.radius + MINE_TRIGGER)) {
      p.life = MINE_FUSE;
      w.events.push({ type: 'fuse', x: p.x, z: p.z });
    }
    return false;
  }
  p.life -= dt;
  if (p.life > 0) return false;
  // Đánh dấu đã nổ trước khi gọi explode để vụ nổ không kích lại chính quả mìn này.
  p.life = 0;
  explode(w, p.x, p.z, p.aoe, p.damage, 'enemy');
  return true;
}

/**
 * Hệ số sát thương của viên đạn bay theo hướng (vx, vz) khi trúng kẻ địch có khiên.
 * Đạn bay ngược hướng mặt (tới từ phía trước, trong góc của khiên) thì bị chặn gần hết.
 */
export function shieldFactor(w: World, e: Enemy, vx: number, vz: number): number {
  const sh = e.def.shield;
  const len = Math.hypot(vx, vz);
  if (!sh || len === 0) return 1;
  const fx = Math.sin(e.facing);
  const fz = Math.cos(e.facing);
  if (-(vx * fx + vz * fz) / len < Math.cos(sh.arc / 2)) return 1;
  w.events.push({ type: 'blocked', x: e.x + fx * (e.radius + 0.2), z: e.z + fz * (e.radius + 0.2) });
  return sh.mul;
}

/** Lính cảm tử tự nổ: không tính là bị người chơi hạ (không có điểm, kinh nghiệm hay vật phẩm). */
export function selfDestruct(w: World, e: Enemy): void {
  if (!e.alive) return;
  e.alive = false;
  e.diedAt = w.time;
  e.hp = 0;
  e.fuse = undefined;
  w.events.push({ type: 'death', kind: 'enemy', x: e.x, z: e.z });
  explode(w, e.x, e.z, e.def.aoe ?? 2.8, e.def.damage * w.difficultyEnemyDamage, 'all');
}

/** Lính cảm tử bị hạ: quả bom rơi ra tại chỗ và vẫn nổ sau `deathFuse` giây. */
function dropBomberBomb(w: World, e: Enemy): void {
  e.fuse = undefined;
  w.projectiles.push({
    id: w.newId(), kind: 'bomb', team: 'enemy', x: e.x, z: e.z, vx: 0, vz: 0,
    damage: e.def.damage * w.difficultyEnemyDamage, aoe: e.def.aoe ?? 2.8, life: 99,
    sx: e.x, sz: e.z, tx: e.x, tz: e.z, t: 0, dur: e.def.deathFuse ?? 1.6,
  });
  w.events.push({ type: 'fuse', x: e.x, z: e.z });
}

function killEnemy(w: World, e: Enemy): void {
  e.alive = false;
  e.diedAt = w.time;
  e.hp = 0;
  w.kills++;
  w.tally.kills++;
  if (e.def.model === 'dog') w.tally.dogs++;
  w.killScore += e.def.score;
  w.xpGained += xpForKill(e.def.score);
  const boss = e.def.behavior === 'boss';
  const machine = e.def.model === 'jeep' || e.def.model === 'tank' || e.def.model === 'truck';
  w.events.push({ type: 'death', kind: boss ? 'boss' : machine ? 'vehicle' : 'enemy', x: e.x, z: e.z });
  // Xe địch nổ tung (chỉ là hiệu ứng, không gây thêm sát thương).
  if (machine && !boss) w.events.push({ type: 'explosion', x: e.x, z: e.z, radius: e.radius + 1.5 });
  if (machine) w.tally.vehicles++;
  if (boss) w.tally.bosses++;
  if (e.def.behavior === 'suicide') dropBomberBomb(w, e);
  if (e.cargo && e.cargo.length > 0) {
    const cargo = e.cargo;
    e.cargo = undefined;
    unloadTruck(w, e.x, e.z, cargo, false);
  }
  if (boss) {
    w.events.push({ type: 'explosion', x: e.x, z: e.z, radius: 4 });
    for (let i = 0; i < 5; i++) dropPickup(w, 'coin', e.x + (w.rng() - 0.5) * 3, e.z + (w.rng() - 0.5) * 3, Math.round(e.def.coin / 5));
    dropPickup(w, 'health', e.x, e.z, 0);
    dropPickup(w, 'gem', e.x + 1, e.z, 5);
    dropPickup(w, 'medkit', e.x - 1, e.z, 0);
    return;
  }
  // Kim cương hiếm: rơi độc lập với các vật phẩm khác.
  if (w.rng() < 0.05) dropPickup(w, 'gem', e.x + 0.6, e.z + 0.4, 1);
  const r = w.rng();
  if (r < 0.65) dropPickup(w, 'coin', e.x, e.z, e.def.coin);
  else if (r < 0.78) dropPickup(w, 'health', e.x, e.z, 0);
  else if (r < 0.88) dropPickup(w, 'ammo', e.x, e.z, 0);
  else if (r < 0.92) dropPickup(w, 'medkit', e.x, e.z, 0);
}

export function hurtBuilding(w: World, b: Building, dmg: number): void {
  if (!b.alive) return;
  b.hp -= dmg;
  b.hitFlash = 0.12;
  w.events.push({ type: 'hit', x: b.x, z: b.z });
  if (b.hp <= 0) {
    b.alive = false;
    b.hp = 0;
    w.navDirty = true;
    w.killScore += b.target ? 200 : 0;
    w.events.push({ type: 'death', kind: 'building', x: b.x, z: b.z });
    w.events.push({ type: 'explosion', x: b.x, z: b.z, radius: Math.max(b.hw, b.hd) + 1.5 });
    if (b.target) {
      dropPickup(w, 'coin', b.x, b.z, 30);
      w.xpGained += 30;
    }
  }
}

export function hurtPlayerUnit(w: World, u: Mover, dmg: number): void {
  u.hp -= dmg * w.difficultyPlayerDamageTaken;
  u.hitFlash = 0.12;
  w.events.push({ type: 'hit', x: u.x, z: u.z });
  if (u.hp > 0) return;
  u.hp = 0;
  const veh = w.vehicles.find((v) => v === u);
  if (veh) {
    destroyVehicle(w, veh);
    return;
  }
  const esc = w.escort;
  if (esc && esc === u && esc.alive) {
    esc.alive = false;
    esc.diedAt = w.time;
    esc.moving = false;
    w.events.push({ type: 'death', kind: 'vehicle', x: esc.x, z: esc.z });
    w.events.push({ type: 'explosion', x: esc.x, z: esc.z, radius: 3 });
    return;
  }
  const s = w.soldiers.find((o) => o === u);
  if (s && s.alive) {
    s.alive = false;
    s.diedAt = w.time;
    w.soldiersLost++;
    dropPickup(w, 'medal', s.x, s.z, 0);
    w.events.push({ type: 'death', kind: 'soldier', x: s.x, z: s.z });
  }
}

function destroyVehicle(w: World, v: Vehicle): void {
  v.alive = false;
  v.hp = 0;
  w.events.push({ type: 'death', kind: 'vehicle', x: v.x, z: v.z });
  explode(w, v.x, v.z, 3.5, 70, 'player');
  if (w.boarded === v) w.dismount();
}
