import { dist } from '../../core/math';
import type { Pickup } from '../types';
import type { World } from '../world';

export function dropPickup(w: World, kind: Pickup['kind'], x: number, z: number, value: number): void {
  w.pickups.push({ id: w.newId(), kind, x, z, value });
}

export function updatePickups(w: World): void {
  const units = w.playerUnits();
  if (units.length === 0) return;
  for (let i = w.pickups.length - 1; i >= 0; i--) {
    const p = w.pickups[i];
    const taker = units.find((u) => dist(u.x, u.z, p.x, p.z) <= u.radius + 1.1);
    if (!taker) continue;
    if (!applyPickup(w, p)) continue;
    w.events.push({ type: 'pickup', kind: p.kind });
    w.pickups.splice(i, 1);
  }
}

/** Trả về false nếu vật phẩm chưa cần dùng (giữ lại trên bản đồ). */
function applyPickup(w: World, p: Pickup): boolean {
  switch (p.kind) {
    case 'coin':
      w.coinsCollected += p.value;
      return true;
    case 'gem':
      w.gemsCollected += p.value;
      return true;
    case 'medkit':
      if (w.medkits >= w.stats.medkitCap) return false;
      w.medkits++;
      return true;
    case 'health': {
      const hurt = w.soldiers.filter((s) => s.alive && s.hp < s.maxHp);
      const veh = w.boarded && w.boarded.hp < w.boarded.maxHp ? w.boarded : null;
      if (hurt.length === 0 && !veh) return false;
      for (const s of hurt) s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.4);
      if (veh) veh.hp = Math.min(veh.maxHp, veh.hp + veh.maxHp * 0.3);
      return true;
    }
    case 'ammo': {
      const needG = w.grenades < w.grenadeCap;
      const needR = w.stats.rocketCap > 0 && w.rockets < w.stats.rocketCap;
      if (!needG && !needR) return false;
      if (needG) w.grenades++;
      if (needR) w.rockets++;
      return true;
    }
    case 'medal': {
      const dead = w.soldiers.find((s) => !s.alive);
      if (!dead) return false;
      dead.alive = true;
      dead.diedAt = -1;
      dead.hp = dead.maxHp * 0.6;
      dead.x = p.x;
      dead.z = p.z;
      dead.hidden = w.boarded !== null;
      dead.cooldown = 0.3;
      w.events.push({ type: 'revive', x: p.x, z: p.z });
      return true;
    }
  }
}
