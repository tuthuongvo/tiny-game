import { dist } from '../core/math';
import type { World } from './world';

/** Điểm mục tiêu gần nhất để chỉ hướng cho người chơi. */
export function objectiveTarget(world: World): { x: number; z: number } | null {
  const a = world.anchor();
  if (!a) return null;
  const ex = world.level.extraction;
  const status = world.objectives();
  const reach = status.find((o) => o.type === 'reach');
  if (reach && reach.active && !reach.done && ex) return { x: ex.x, z: ex.z };

  const points: Array<{ x: number; z: number }> = [];
  for (const o of status) {
    if (o.done) continue;
    if (o.type === 'killAll') for (const e of world.enemies) if (e.alive && e.original) points.push(e);
    if (o.type === 'destroy') for (const b of world.buildings) if (b.alive && b.target) points.push(b);
    if (o.type === 'rescue') for (const p of world.prisoners) if (!p.rescued) points.push(p);
    if (o.type === 'escort' && world.escort?.alive) points.push(world.escort);
    if (o.type === 'defend' && world.level.defend) points.push(world.level.defend);
    if (o.type === 'bomb') for (const b of world.bombs) if (!b.planted) points.push(b);
    if (o.type === 'killBoss') {
      const boss = world.boss();
      if (boss && boss.alive) points.push(boss);
    }
  }
  let best: { x: number; z: number } | null = null;
  let bd = Infinity;
  for (const p of points) {
    const d = dist(a.x, a.z, p.x, p.z);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}
