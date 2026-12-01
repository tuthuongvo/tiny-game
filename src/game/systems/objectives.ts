import { dist } from '../../core/math';
import type { ObjectiveStatus, Result } from '../types';
import type { World } from '../world';
import { explode } from './combat';
import { collide, moveToward } from './movement';
import { TUTORIAL_STEPS } from './tutorial';

/** Tốc độ xe tiếp tế. Xe dừng khi có địch trong `ESCORT_THREAT` hoặc khi đội ở xa hơn `ESCORT_LEASH`. */
export const ESCORT_SPEED = 2.6;
export const ESCORT_THREAT = 9;
export const ESCORT_LEASH = 13;
/** Đứng tại điểm đặt bom bao lâu (giây) và bom nổ sau bao lâu. */
export const BOMB_PLANT_TIME = 3;
export const BOMB_FUSE = 8;
export const BOMB_RADIUS = 6;
const BOMB_REACH = 1.6;

export function updateEscort(w: World, dt: number): void {
  const e = w.escort;
  if (!e || !e.alive || e.arrived) {
    if (e) e.moving = false;
    return;
  }
  const path = w.level.escort!.path;
  const threat = w.enemies.some((x) => x.alive && x.def.behavior !== 'transport' && dist(x.x, x.z, e.x, e.z) <= ESCORT_THREAT);
  const guarded = w.playerUnits().some((u) => dist(u.x, u.z, e.x, e.z) <= ESCORT_LEASH);
  if (threat || !guarded) {
    e.moving = false;
    return;
  }
  const t = path[e.next];
  const bx = e.x;
  const bz = e.z;
  const moving = moveToward(w, e, t.x, t.z, ESCORT_SPEED, dt, 0.1, true);
  collide(w, e, false);
  e.traveled = Math.min(e.total, e.traveled + dist(bx, bz, e.x, e.z));
  if (!moving) {
    e.next++;
    if (e.next >= path.length) {
      e.arrived = true;
      e.traveled = e.total;
      e.moving = false;
      w.xpGained += 60;
    }
  }
}

export function updateDefend(w: World, dt: number): void {
  const d = w.level.defend;
  if (!d || w.defendProgress >= d.duration) return;
  if (w.playerUnits().some((u) => dist(u.x, u.z, d.x, d.z) <= d.r)) {
    w.defendProgress = Math.min(d.duration, w.defendProgress + dt);
    if (w.defendProgress >= d.duration) w.xpGained += 60;
  }
}

export function updateBombs(w: World, dt: number): void {
  const units = w.playerUnits();
  for (const b of w.bombs) {
    if (b.exploded) continue;
    if (!b.planted) {
      // Phải đứng yên tại điểm đặt; rời đi thì phải đặt lại từ đầu.
      const here = units.some((u) => dist(u.x, u.z, b.x, b.z) <= BOMB_REACH + u.radius);
      b.plant = here ? b.plant + dt : 0;
      if (b.plant >= BOMB_PLANT_TIME) {
        b.planted = true;
        b.timer = BOMB_FUSE;
        w.events.push({ type: 'bombPlanted', x: b.x, z: b.z });
      }
      continue;
    }
    b.timer -= dt;
    if (b.timer <= 0) {
      b.exploded = true;
      b.timer = 0;
      w.tally.bombs++;
      w.xpGained += 40;
      // Bom làm hại tất cả trong bán kính, kể cả đội mình nếu chưa chạy xa.
      explode(w, b.x, b.z, BOMB_RADIUS, 600, 'all');
    }
  }
}

export function updateRescue(w: World): void {
  const units = w.playerUnits();
  for (const pr of w.prisoners) {
    if (pr.rescued) continue;
    if (units.some((u) => dist(u.x, u.z, pr.x, pr.z) <= u.radius + 1.3)) {
      pr.rescued = true;
      w.rescuedCount++;
      w.tally.rescued++;
      w.coinsCollected += 20;
      w.xpGained += 25;
      w.events.push({ type: 'rescue' });
    }
  }
}

export function updateReach(w: World): void {
  const ex = w.level.extraction;
  if (!ex || w.reached) return;
  if (!objectives(w).every((o) => o.type === 'reach' || o.done)) return;
  const a = w.anchor();
  if (a && dist(a.x, a.z, ex.x, ex.z) <= ex.r) w.reached = true;
}

export function objectives(w: World): ObjectiveStatus[] {
  const list: ObjectiveStatus[] = [];
  for (const type of w.level.objectives) {
    switch (type) {
      case 'killAll': {
        // Lính tiếp viện chưa xuất hiện vẫn phải bị hạ, nên được cộng vào tổng ngay từ đầu.
        const orig = w.enemies.filter((e) => e.original);
        const dead = orig.filter((e) => !e.alive).length;
        const total = orig.length + w.pendingWaveEnemies();
        list.push({ type, done: dead === total, current: dead, total, active: true });
        break;
      }
      case 'destroy': {
        const t = w.buildings.filter((b) => b.target);
        const dead = t.filter((b) => !b.alive).length;
        list.push({ type, done: dead === t.length, current: dead, total: t.length, active: true });
        break;
      }
      case 'rescue':
        list.push({
          type, done: w.rescuedCount >= w.prisoners.length, current: w.rescuedCount, total: w.prisoners.length, active: true,
        });
        break;
      case 'killBoss': {
        const boss = w.boss();
        list.push({ type, done: !!boss && !boss.alive, current: boss && !boss.alive ? 1 : 0, total: 1, active: true });
        break;
      }
      case 'reach':
        list.push({ type, done: w.reached, current: w.reached ? 1 : 0, total: 1, active: false });
        break;
      case 'escort': {
        const e = w.escort;
        const pct = e && e.total > 0 ? Math.floor((e.traveled / e.total) * 100) : 0;
        list.push({ type, done: !!e?.arrived, current: e?.arrived ? 100 : pct, total: 100, active: true });
        break;
      }
      case 'defend': {
        const d = w.level.defend;
        const total = d?.duration ?? 0;
        list.push({ type, done: w.defendProgress >= total, current: Math.floor(w.defendProgress), total, active: true });
        break;
      }
      case 'tutorial': {
        const t = w.tutorial;
        const total = TUTORIAL_STEPS.length;
        list.push({ type, done: !!t && t.step >= total, current: Math.min(total, t?.step ?? 0), total, active: true });
        break;
      }
      case 'survive': {
        // Không bao giờ hoàn thành: trận Sinh tồn chỉ kết thúc khi cả đội chết.
        const s = w.survival;
        list.push({ type, done: false, current: s?.wave ?? 0, total: 0, active: true });
        break;
      }
      case 'bomb': {
        const done = w.bombs.filter((b) => b.exploded).length;
        list.push({ type, done: done === w.bombs.length, current: done, total: w.bombs.length, active: true });
        break;
      }
    }
  }
  const othersDone = list.every((o) => o.type === 'reach' || o.done);
  for (const o of list) if (o.type === 'reach') o.active = othersDone;
  return list;
}

export function updateOutcome(w: World): void {
  // Thất bại được xét trước: cả đội chết cùng lúc với mục tiêu hoàn thành (ví dụ đứng trên bom) vẫn là thua.
  if ((!w.boarded && w.aliveSoldiers().length === 0) || (w.escort && !w.escort.alive)) {
    w.status = 'lost';
    w.events.push({ type: 'lose' });
    return;
  }
  if (objectives(w).every((o) => o.done)) {
    w.status = 'won';
    w.events.push({ type: 'win' });
  }
}

export function result(w: World): Result {
  const won = w.status === 'won';
  const survivors = w.aliveSoldiers().length;
  const total = w.soldiers.length;
  let score = w.killScore + w.coinsCollected * 2 + w.rescuedCount * 100;
  if (won) score += survivors * 150 + Math.max(0, Math.round(w.level.parTime - w.time)) * 5;
  // Sinh tồn: mỗi đợt vượt qua được 300 điểm.
  if (w.survival) score += w.survival.cleared * 300;
  score *= w.difficultyReward;
  const stars = !won ? 0 : survivors >= total ? 3 : survivors >= Math.ceil(total / 2) ? 2 : 1;
  // Thắng được thêm kinh nghiệm hoàn thành. Thua chỉ giữ một nửa kinh nghiệm đã kiếm.
  // Sinh tồn luôn kết thúc bằng thua, nên được giữ toàn bộ kinh nghiệm.
  const xp = won ? w.xpGained + 50 + stars * 20 : w.survival ? w.xpGained : Math.floor(w.xpGained / 2);
  return {
    won, score: Math.round(score), kills: w.kills, coins: w.coinsCollected, gems: w.gemsCollected, xp,
    rescued: w.rescuedCount, soldiersLost: w.soldiersLost, survivors, time: w.time, stars,
  };
}
