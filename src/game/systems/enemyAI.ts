import { dist, facingOf } from '../../core/math';
import { bossPhaseIndex } from '../../data/enemies';
import type { Enemy, Mover } from '../types';
import type { World } from '../world';
import { blocked, spawnProjectile } from './combat';
import { hurtPlayerUnit, selfDestruct } from './combat';
import { collide, pursue, separate } from './movement';
import { unloadTruck } from './spawner';

const MAX_MINIONS = 14;

export function updateEnemies(w: World, dt: number): void {
  const crowd: Mover[] = [];
  updateAuras(w);
  for (const e of w.enemies) {
    if (!e.alive) continue;
    e.cooldown -= dt;
    e.alert = Math.max(0, e.alert - dt);
    const def = e.def;
    if (def.behavior === 'transport') {
      updateTransport(w, e, dt);
      continue;
    }
    const near = w.nearestPlayerUnit(e.x, e.z);
    if (!near) continue;
    if (def.cloak) updateCloak(w, e, near.d, dt);
    if (near.d <= def.sight) e.alert = 5;
    e.moving = false;
    if (e.alert <= 0) continue;
    crowd.push(e);
    const u = near.unit;
    const d = near.d;
    const clear = !blocked(w, e.x, e.z, u.x, u.z);
    e.facing = facingOf(u.x - e.x, u.z - e.z);
    const speed = def.speed * w.difficultyEnemySpeed;

    switch (def.behavior) {
      case 'ranged':
      case 'grenadier': {
        const hold = def.range * (def.behavior === 'grenadier' ? 0.85 : 0.8);
        // Đang núp sau vật cản và bắn được thì giữ chỗ thay vì lao lên.
        const holdCover = e.inCover && clear && d <= def.range;
        if (!holdCover && (d > hold || !clear)) chase(w, e, u, speed, dt);
        if (d <= def.range && (clear || def.behavior === 'grenadier') && e.cooldown <= 0) {
          e.cooldown = def.fireInterval * w.difficultyEnemyFireInterval * auraFire(e);
          if (def.behavior === 'grenadier') enemyGrenade(w, e, u);
          else enemyShoot(w, e, e.facing, 1, 0);
        }
        break;
      }
      case 'melee':
      case 'stealth': {
        chase(w, e, u, speed, dt);
        if (d <= e.radius + u.radius + 0.35 && e.cooldown <= 0) {
          e.cooldown = def.fireInterval * auraFire(e);
          // Ninja vừa chém thì lộ diện.
          if (def.cloak) {
            e.revealT = Math.max(e.revealT ?? 0, def.cloak.afterHit);
            e.cloaked = false;
          }
          e.shotAt = w.time;
          hurtPlayerUnit(w, u, def.damage * w.difficultyEnemyDamage);
        }
        break;
      }
      case 'sniper': {
        // Ngắm `aimTime` giây (hiện tia laser) rồi mới bắn. Mất tầm nhìn thì ngắm lại từ đầu.
        if (d <= def.range && clear) {
          if (e.aimT === 0 && e.cooldown <= 0) w.events.push({ type: 'aim', x: e.x, z: e.z });
          if (e.cooldown <= 0) e.aimT += dt;
          e.aimX = u.x;
          e.aimZ = u.z;
          if (e.aimT >= (def.aimTime ?? 1)) {
            e.aimT = 0;
            e.cooldown = def.fireInterval * w.difficultyEnemyFireInterval * auraFire(e);
            enemyShoot(w, e, e.facing, 1, 0, true);
          }
        } else {
          e.aimT = 0;
          chase(w, e, u, speed, dt);
        }
        break;
      }
      case 'vehicle': {
        // Xe địch giữ khoảng cách vừa tầm bắn và nã súng (xe tăng bắn đạn pháo nổ).
        if (d > def.range * 0.65 || !clear) chase(w, e, u, speed, dt);
        if (d <= def.range && clear && e.cooldown <= 0) {
          e.cooldown = def.fireInterval * w.difficultyEnemyFireInterval * auraFire(e);
          enemyShoot(w, e, e.facing, 1, 0);
        }
        break;
      }
      case 'turret': {
        if (d <= def.range && clear && e.cooldown <= 0) {
          e.cooldown = def.fireInterval * w.difficultyEnemyFireInterval * auraFire(e);
          enemyShoot(w, e, e.facing, 1, 0);
        }
        break;
      }
      case 'boss':
        updateBoss(w, e, u, d, clear, dt);
        break;
      case 'suicide':
        updateBomber(w, e, u, d, speed, dt);
        break;
      case 'flamer': {
        // Áp sát tới khoảng 3/4 tầm lửa rồi phun liên tục.
        if (d > def.range * 0.75 || !clear) chase(w, e, u, speed, dt);
        if (d <= def.range + u.radius && clear && e.cooldown <= 0) {
          e.cooldown = def.fireInterval;
          flame(w, e);
        }
        break;
      }
      case 'spotter': {
        // Giữ khoảng cách xa, có tầm nhìn thì gọi pháo xuống chỗ đội đang đứng.
        if (d > def.range * 0.85 || !clear) chase(w, e, u, speed, dt);
        if (d <= def.range && clear && e.cooldown <= 0) {
          e.cooldown = def.fireInterval * w.difficultyEnemyFireInterval * auraFire(e);
          callBarrage(w, e, u.x, u.z);
        }
        break;
      }
      case 'medic':
        updateFieldMedic(w, e, u, d, clear, speed, dt);
        break;
      case 'miner': {
        // Giữ khoảng cách như lính bộ binh, bắn và đặt mìn trên đường đội sẽ đi tới.
        if (d > def.range * 0.8 || !clear) chase(w, e, u, speed, dt);
        if (d <= def.range && clear && e.cooldown <= 0) {
          e.cooldown = def.fireInterval * w.difficultyEnemyFireInterval * auraFire(e);
          enemyShoot(w, e, e.facing, 1, 0);
        }
        e.actionT = (e.actionT ?? (def.mine?.every ?? 3) * 0.4) - dt;
        if (e.actionT <= 0) {
          e.actionT = def.mine?.every ?? 3;
          layMine(w, e, u);
        }
        break;
      }
      case 'mortar': {
        const m = def.mortar;
        if (!m) break;
        if (d < m.minRange) {
          // Bị áp sát: lùi ra xa vì súng cối không bắn được ở tầm gần.
          const k = 4 / Math.max(0.1, d);
          pursue(w, e, e.x + (e.x - u.x) * k, e.z + (e.z - u.z) * k, speed, dt, 0.3);
        } else if (d > def.range) {
          chase(w, e, u, speed, dt);
        } else if (e.cooldown <= 0) {
          e.cooldown = def.fireInterval * w.difficultyEnemyFireInterval * auraFire(e);
          fireMortar(w, e, u.x, u.z);
        }
        break;
      }
    }
  }
  separate(crowd);
  for (const e of crowd) collide(w, e, false);
}

function chase(w: World, e: Enemy, u: Mover, speed: number, dt: number): void {
  pursue(w, e, u.x, u.z, speed, dt, 0.05);
}

/**
 * Kẻ địch bắn `pellets` viên tỏa đều trong góc `spread`. `precise`: không lệch (bắn tỉa).
 * `shell`: đạn pháo nổ. Xe tăng thường (không phải boss) luôn bắn đạn pháo.
 */
export function enemyShoot(
  w: World, e: Enemy, angle: number, pellets: number, spread: number, precise = false, shell = false,
): void {
  e.shotAt = w.time;
  const def = e.def;
  const useShell = !!def.shellAoe && (shell || def.behavior === 'vehicle');
  for (let i = 0; i < pellets; i++) {
    const base = pellets > 1 ? (i / (pellets - 1) - 0.5) * spread : 0;
    const ang = angle + base + (precise ? 0 : (w.rng() - 0.5) * 0.12);
    const speed = useShell ? Math.max(14, def.bulletSpeed) : def.bulletSpeed;
    spawnProjectile(
      w, useShell ? 'shell' : 'bullet', 'enemy', e.x, e.z, ang, speed, def.damage * w.difficultyEnemyDamage * (useShell ? 2.5 : 1),
      (def.range + 3) / speed, useShell ? def.shellAoe! : 0,
    );
  }
  w.events.push({ type: 'shot', team: 'enemy', x: e.x, z: e.z, heavy: useShell || precise });
}

/** Xe chở quân: chạy tới điểm thả, cho lính xuống, rồi chạy về và rời bản đồ. */
function updateTransport(w: World, e: Enemy, dt: number): void {
  const target = e.leaving ? e.home : e.drop;
  if (!target) return;
  pursue(w, e, target.x, target.z, e.def.speed, dt, 0.5, 1.2);
  collide(w, e, false);
  if (dist(e.x, e.z, target.x, target.z) > 1.2) return;
  if (!e.leaving) {
    const cargo = e.cargo ?? [];
    e.cargo = undefined;
    unloadTruck(w, e.x, e.z, cargo, true);
    e.leaving = true;
    e.path = undefined;
  } else {
    // Rời bản đồ: biến mất, không tính là bị hạ.
    e.alive = false;
    e.diedAt = -1;
  }
}

function enemyGrenade(w: World, e: Enemy, u: Mover): void {
  e.shotAt = w.time;
  const tx = u.x + (w.rng() - 0.5) * 1.6;
  const tz = u.z + (w.rng() - 0.5) * 1.6;
  w.projectiles.push({
    id: w.newId(), kind: 'grenade', team: 'enemy', x: e.x, z: e.z, vx: 0, vz: 0, damage: e.def.damage * w.difficultyEnemyDamage,
    aoe: e.def.aoe ?? 2.4, life: 1, sx: e.x, sz: e.z, tx, tz, t: 0, dur: 1,
  });
}

/**
 * Lính cảm tử lao vào đội. Tới sát thì dừng lại kích nổ: sau `fuse` giây thì nổ, làm hại cả hai phe.
 * Đội có khoảng thời gian ngắn đó để chạy ra khỏi vòng nổ.
 */
function updateBomber(w: World, e: Enemy, u: Mover, d: number, speed: number, dt: number): void {
  if (e.fuse === undefined) {
    chase(w, e, u, speed, dt);
    if (d <= e.radius + u.radius + (e.def.range ?? 1)) {
      e.fuse = e.def.fuse ?? 0.8;
      w.events.push({ type: 'fuse', x: e.x, z: e.z });
    }
    return;
  }
  e.fuse -= dt;
  if (e.fuse <= 0) selfDestruct(w, e);
}

/** Hệ số thời gian giữa hai phát bắn (nhỏ hơn 1 khi đứng gần sĩ quan). */
const auraFire = (e: Enemy): number => e.aura?.fire ?? 1;

/**
 * Đánh dấu kẻ địch đứng trong vùng ảnh hưởng của một sĩ quan còn sống.
 * Sĩ quan chỉ chỉ huy bộ binh: không tăng cho chính mình, xe, chó, ổ súng và boss.
 */
export function updateAuras(w: World): void {
  const officers = w.enemies.filter((o) => o.alive && o.def.aura);
  for (const e of w.enemies) {
    e.aura = undefined;
    if (!e.alive || e.def.model || e.def.behavior === 'boss' || e.def.behavior === 'turret') continue;
    for (const o of officers) {
      const a = o.def.aura!;
      if (o !== e && dist(o.x, o.z, e.x, e.z) <= a.range) {
        e.aura = { fire: a.fireMul, armor: a.armorMul };
        break;
      }
    }
  }
}

/** Ninja: tàng hình khi đội ở xa hơn `reveal` và không vừa trúng đòn hoặc vừa chém. */
function updateCloak(w: World, e: Enemy, d: number, dt: number): void {
  const c = e.def.cloak!;
  e.revealT = Math.max(0, (e.revealT ?? 0) - dt);
  const cloaked = d > c.reveal && e.revealT <= 0;
  if (e.cloaked && !cloaked) w.events.push({ type: 'reveal', x: e.x, z: e.z });
  e.cloaked = cloaked;
}

/** Đồng đội bị thương nặng nhất (theo tỉ lệ máu) trong bán kính `r`. Không tính boss, xe và chó. */
function mostWounded(w: World, e: Enemy, r: number): Enemy | null {
  let best: Enemy | null = null;
  let bf = 1;
  for (const o of w.enemies) {
    if (!o.alive || o === e || o.def.model || o.def.behavior === 'boss' || o.hp >= o.maxHp) continue;
    if (dist(o.x, o.z, e.x, e.z) > r) continue;
    const f = o.hp / o.maxHp;
    if (f < bf) {
      bf = f;
      best = o;
    }
  }
  return best;
}

/** Lính cứu thương địch: chạy tới đồng đội bị thương, hồi máu cho mọi đồng đội ở gần (kể cả mình), vẫn bắn súng ngắn. */
function updateFieldMedic(w: World, e: Enemy, u: Mover, d: number, clear: boolean, speed: number, dt: number): void {
  const def = e.def;
  const heal = def.heal;
  if (!heal) return;
  const hurt = mostWounded(w, e, 14);
  if (hurt) {
    if (dist(e.x, e.z, hurt.x, hurt.z) > heal.range * 0.6) pursue(w, e, hurt.x, hurt.z, speed, dt, 0.05);
  } else if (d > def.range * 0.9 || !clear) {
    chase(w, e, u, speed, dt);
  }
  let healed = false;
  for (const o of w.enemies) {
    if (!o.alive || o.def.model || o.def.behavior === 'boss' || o.hp >= o.maxHp) continue;
    if (dist(o.x, o.z, e.x, e.z) > heal.range) continue;
    o.hp = Math.min(o.maxHp, o.hp + heal.perSec * dt);
    healed = true;
  }
  e.actionT = (e.actionT ?? 0) - dt;
  if (healed && e.actionT <= 0) {
    e.actionT = 0.5;
    w.events.push({ type: 'enemyHeal', x: e.x, z: e.z });
  }
  if (d <= def.range && clear && e.cooldown <= 0) {
    e.cooldown = def.fireInterval * w.difficultyEnemyFireInterval * auraFire(e);
    enemyShoot(w, e, e.facing, 1, 0);
  }
}

/** Đặt một quả mìn phía trước (về phía đội), nếu chưa đủ số mìn tối đa và chỗ đó chưa có mìn. */
export function layMine(w: World, e: Enemy, toward: { x: number; z: number }): boolean {
  const m = e.def.mine;
  if (!m) return false;
  const own = w.projectiles.filter((p) => p.kind === 'mine' && p.owner === e.id).length;
  if (own >= m.max) return false;
  const d = Math.max(0.1, dist(e.x, e.z, toward.x, toward.z));
  const x = e.x + ((toward.x - e.x) / d) * 1.2;
  const z = e.z + ((toward.z - e.z) / d) * 1.2;
  if (w.projectiles.some((p) => p.kind === 'mine' && dist(p.x, p.z, x, z) < 2)) return false;
  w.projectiles.push({
    id: w.newId(), kind: 'mine', team: 'enemy', x, z, vx: 0, vz: 0, damage: m.damage * w.difficultyEnemyDamage, aoe: m.aoe,
    life: -1, sx: x, sz: z, tx: x, tz: z, t: 0, dur: 1, owner: e.id,
  });
  return true;
}

/** Bắn đạn cối vòng cầu tới gần (x, z): bay qua vật cản, có vòng đỏ báo chỗ rơi. */
export function fireMortar(w: World, e: Enemy, x: number, z: number): void {
  const m = e.def.mortar;
  if (!m) return;
  e.shotAt = w.time;
  const a = w.rng() * Math.PI * 2;
  const r = w.rng() * m.spread;
  const tx = x + Math.sin(a) * r;
  const tz = z + Math.cos(a) * r;
  w.projectiles.push({
    id: w.newId(), kind: 'mortar', team: 'enemy', x: e.x, z: e.z, vx: 0, vz: 0, damage: e.def.damage * w.difficultyEnemyDamage,
    aoe: m.aoe, life: m.flight, sx: e.x, sz: e.z, tx, tz, t: 0, dur: m.flight,
  });
  w.events.push({ type: 'mortar', x: e.x, z: e.z });
}

/** Phun lửa: mọi mục tiêu phe ta trong hình nón trước mặt (không bị vật cản che) đều mất máu. */
export function flame(w: World, e: Enemy): void {
  const def = e.def;
  const half = def.flameHalfAngle ?? 0.42;
  e.shotAt = w.time;
  for (const t of w.enemyTargets()) {
    const d = dist(e.x, e.z, t.x, t.z);
    if (d > def.range + t.radius) continue;
    let diff = Math.abs(facingOf(t.x - e.x, t.z - e.z) - e.facing) % (Math.PI * 2);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (d > t.radius + 0.3 && diff > half) continue;
    if (blocked(w, e.x, e.z, t.x, t.z)) continue;
    hurtPlayerUnit(w, t, def.damage * def.fireInterval * w.difficultyEnemyDamage);
  }
  w.events.push({ type: 'flame', x: e.x, z: e.z });
}

/** Gọi pháo kích: vài quả đạn rơi quanh (x, z) sau `delay` giây. Vòng đỏ hiện suốt thời gian chờ để đội kịp chạy. */
export function callBarrage(w: World, e: Enemy, x: number, z: number): void {
  const b = e.def.barrage;
  if (!b) return;
  e.shotAt = w.time;
  for (let i = 0; i < b.shells; i++) {
    const a = w.rng() * Math.PI * 2;
    const r = i === 0 ? 0 : b.spread * (0.5 + 0.5 * w.rng());
    const sx = x + Math.sin(a) * r;
    const sz = z + Math.cos(a) * r;
    const dur = b.delay + i * 0.3;
    w.projectiles.push({
      id: w.newId(), kind: 'strike', team: 'enemy', x: sx, z: sz, vx: 0, vz: 0, damage: b.damage * w.difficultyEnemyDamage,
      aoe: b.aoe, life: dur, sx, sz, tx: sx, tz: sz, t: 0, dur,
    });
  }
  w.events.push({ type: 'barrage', x, z });
}

function updateBoss(w: World, e: Enemy, u: Mover, d: number, clear: boolean, dt: number): void {
  const def = e.def;
  const phases = def.phases ?? [];
  const idx = bossPhaseIndex(def, e.hp / e.maxHp);
  if (idx !== e.phase) {
    e.phase = idx;
    e.cooldown = 0.6;
    w.events.push({ type: 'bossPhase' });
  }
  const ph = phases[idx];
  if (!ph) return;
  if (d > def.range * 0.7 || !clear) chase(w, e, u, def.speed * ph.speedMul * w.difficultyEnemySpeed, dt);
  if (d <= def.range * 1.2 && e.cooldown <= 0) {
    e.cooldown = ph.fireInterval * w.difficultyEnemyFireInterval * auraFire(e);
    enemyShoot(w, e, e.facing, ph.pellets, ph.spread, false, ph.shell === true);
  }
  if (ph.summonEvery > 0 && def.summonType) {
    e.summonTimer -= dt;
    if (e.summonTimer <= 0) {
      e.summonTimer = ph.summonEvery;
      const minions = w.enemies.filter((m) => m.alive && !m.original).length;
      if (minions < MAX_MINIONS) {
        for (let i = 0; i < 2; i++) {
          const a = w.rng() * Math.PI * 2;
          const m = w.spawnEnemy(def.summonType, e.x + Math.sin(a) * 2.5, e.z + Math.cos(a) * 2.5, false);
          m.alert = 8;
          collide(w, m, false);
        }
      }
    }
  }
}

/** Kẻ địch gần nhất còn sống (dùng cho các hệ thống khác). */
export function nearestEnemy(w: World, x: number, z: number, maxD = Infinity): Enemy | null {
  let best: Enemy | null = null;
  let bd = maxD;
  for (const e of w.enemies) {
    if (!e.alive) continue;
    const d = dist(x, z, e.x, e.z);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}
