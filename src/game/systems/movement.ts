import { clamp, dist, facingOf } from '../../core/math';
import { circleHitsBox, formationOffset, pushOutOfBox } from '../geometry';
import type { Mover } from '../types';
import type { World } from '../world';

/** Số lần tính A* tối đa trong một bước cập nhật, để nhiều địch cùng tìm đường không làm giật khung hình. */
export const PATH_BUDGET = 4;
/** Sai số cho phép khi so sánh khoảng cách tới đích. */
const ARRIVE_EPS = 1e-3;

/** Vòng tròn (x, z, r) có chạm vật cản nào không. Xe tăng bỏ qua hàng rào. */
export function blockedCircle(w: World, x: number, z: number, r: number, crush: boolean): boolean {
  for (const o of w.obstacles) {
    if (crush && o.kind === 'fence') continue;
    if (circleHitsBox(x, z, r, o)) return true;
  }
  for (const b of w.buildings) if (b.alive && circleHitsBox(x, z, r, b)) return true;
  return false;
}

/**
 * Di chuyển tới (tx, tz). Khi `steer` bật, thử xoay hướng đi sang hai bên để vòng qua vật cản
 * ở gần (bổ sung cho tìm đường, vì lưới điều hướng không tính tới kích thước từng đơn vị).
 */
export function moveToward(
  w: World, m: Mover, tx: number, tz: number, speed: number, dt: number, stop: number, steer = false,
): boolean {
  const dx = tx - m.x;
  const dz = tz - m.z;
  const d = Math.hypot(dx, dz);
  // Có sai số nhỏ: bước cuối dừng đúng ở khoảng cách `stop`, nhưng do làm tròn số thực
  // khoảng cách đo lại có thể lớn hơn `stop` một chút, khiến đơn vị không bao giờ "tới nơi".
  if (d <= stop + ARRIVE_EPS) {
    m.moving = false;
    return false;
  }
  const step = Math.min(speed * dt, d - stop);
  let ang = facingOf(dx, dz);
  if (steer) {
    const crush = m === w.boarded && w.boarded.def.crush;
    const look = Math.min(d, Math.max(step * 4, m.radius + 0.6));
    const free = (a: number) => !blockedCircle(w, m.x + Math.sin(a) * look, m.z + Math.cos(a) * look, m.radius * 0.9, crush);
    // Đã chọn bên thì giữ trong một khoảng thời gian, tránh đổi bên liên tục khi đứng sát tường.
    const committed = m.steer !== undefined && (m.steerT ?? 0) > 0;
    if (committed) m.steerT = (m.steerT ?? 0) - dt;
    if (!committed && free(ang)) {
      m.steer = undefined;
    } else {
      const first = m.steer ?? (m.id % 2 === 0 ? 1 : -1);
      // Thử hết các góc bên đã chọn trước, rồi mới sang bên kia.
      search: for (const sg of [first, -first]) {
        for (const k of [0, 0.5, 1.0, 1.5, 2.0, 2.5]) {
          if (free(ang + sg * k)) {
            if (k > 0 && !committed) {
              m.steer = sg;
              m.steerT = 1.2;
            }
            ang += sg * k;
            break search;
          }
        }
      }
    }
  }
  m.x += Math.sin(ang) * step;
  m.z += Math.cos(ang) * step;
  m.facing = ang;
  m.moving = true;
  return true;
}

/**
 * Tính đường A* cho `m` tới (tx, tz) nếu còn lượt trong bước này.
 * `force` bỏ qua giới hạn (dùng cho lệnh trực tiếp của người chơi).
 */
export function requestPath(w: World, m: Mover, tx: number, tz: number, force = false): boolean {
  if (!force && w.pathBudget <= 0) return false;
  if (!force) w.pathBudget--;
  m.path = w.nav.findPath(m.x, m.z, tx, tz) ?? undefined;
  return !!m.path;
}

/** Đi theo đường đã tính. Trả về false khi đã tới cuối đường (hoặc không có đường). */
export function followPath(w: World, m: Mover, speed: number, dt: number, stop: number): boolean {
  const path = m.path;
  if (!path || path.length === 0) {
    m.moving = false;
    return false;
  }
  let next = path[0];
  // Tới gần điểm trung gian thì chuyển sang điểm tiếp theo.
  while (path.length > 1 && dist(m.x, m.z, next.x, next.z) < 0.35) {
    path.shift();
    next = path[0];
  }
  const last = path.length === 1;
  const moving = moveToward(w, m, next.x, next.z, speed, dt, last ? stop : 0.05, true);
  if (!moving && last) {
    m.path = undefined;
    return false;
  }
  return true;
}

/**
 * Đuổi theo điểm (tx, tz): đi thẳng nếu không có vật cản ở giữa, nếu không thì dùng A*
 * (tính lại mỗi `repath` giây, theo giới hạn lượt chung).
 */
export function pursue(w: World, m: Mover, tx: number, tz: number, speed: number, dt: number, stop: number, repath = 0.8): void {
  if (w.nav.lineClear(m.x, m.z, tx, tz)) {
    m.path = undefined;
    moveToward(w, m, tx, tz, speed, dt, stop, true);
    return;
  }
  if (!m.path || (m.repathAt ?? 0) <= w.time) {
    if (requestPath(w, m, tx, tz)) m.repathAt = w.time + repath + w.rng() * 0.3;
  }
  if (m.path) followPath(w, m, speed, dt, stop);
  else moveToward(w, m, tx, tz, speed, dt, stop, true);
}

/** Đẩy vật thể ra khỏi vật cản và giữ trong bản đồ. `crush`: nghiền hàng rào. */
export function collide(w: World, m: Mover, crush: boolean): void {
  const hw = w.level.width / 2 - m.radius;
  const hd = w.level.depth / 2 - m.radius;
  m.x = clamp(m.x, -hw, hw);
  m.z = clamp(m.z, -hd, hd);
  for (let i = w.obstacles.length - 1; i >= 0; i--) {
    const o = w.obstacles[i];
    if (crush && o.kind === 'fence' && circleHitsBox(m.x, m.z, m.radius, o)) {
      w.removeObstacle(i);
      w.events.push({ type: 'crush', x: o.x, z: o.z });
      continue;
    }
    const r = pushOutOfBox(m.x, m.z, m.radius, o);
    if (r.hit) {
      m.x = r.x;
      m.z = r.z;
    }
  }
  for (const b of w.buildings) {
    if (!b.alive) continue;
    const r = pushOutOfBox(m.x, m.z, m.radius, b);
    if (r.hit) {
      m.x = r.x;
      m.z = r.z;
    }
  }
}

export function separate(list: Mover[]): void {
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const min = a.radius + b.radius;
      if (d < min && d > 1e-6) {
        const push = (min - d) / 2;
        a.x -= (dx / d) * push;
        a.z -= (dz / d) * push;
        b.x += (dx / d) * push;
        b.z += (dz / d) * push;
      }
    }
  }
}

/** Đi theo điểm đến đã chọn bằng chạm: theo đường A* nếu có, nếu không thì đi thẳng có vòng vật cản. */
function goToTarget(w: World, m: Mover, speed: number, dt: number, stop: number): void {
  const t = w.moveTarget!;
  const moving = m.path ? followPath(w, m, speed, dt, stop) : moveToward(w, m, t.x, t.z, speed, dt, stop, true);
  if (!moving) {
    w.moveTarget = null;
    m.path = undefined;
  }
}

export function updatePlayerMovement(w: World, dt: number): void {
  const mi = w.moveInput;
  const mag = Math.hypot(mi.x, mi.z);
  if (w.boarded) {
    const v = w.boarded;
    if (mag > 0) {
      v.path = undefined;
      moveToward(w, v, v.x + (mi.x / mag) * 3, v.z + (mi.z / mag) * 3, v.def.speed * mag, dt, 0, true);
    } else if (w.moveTarget) goToTarget(w, v, v.def.speed, dt, 0.25);
    else v.moving = false;
    collide(w, v, v.def.crush);
    for (const s of w.soldiers) {
      s.x = v.x;
      s.z = v.z;
    }
    return;
  }
  const leader = w.leader();
  if (!leader) return;
  const speed = w.squadSpeed();
  if (mag > 0) {
    leader.path = undefined;
    moveToward(w, leader, leader.x + (mi.x / mag) * 3, leader.z + (mi.z / mag) * 3, speed * mag, dt, 0, true);
    // Đi vào một chiếc xe trống thì lên xe.
    const v = w.vehicles.find(
      (veh) => veh.alive && !veh.occupied && veh !== w.boardLock &&
        dist(leader.x, leader.z, veh.x, veh.z) <= veh.radius + leader.radius + 0.35,
    );
    if (v) {
      w.board(v);
      return;
    }
  } else if (w.moveTarget) goToTarget(w, leader, speed, dt, 0.12);
  else leader.moving = false;
  const lock = w.boardLock;
  if (lock && (!lock.alive || dist(leader.x, leader.z, lock.x, lock.z) > lock.radius + 2.5)) w.boardLock = null;

  const bt = w.boardTarget;
  if (bt) {
    if (!bt.alive || bt.occupied) w.boardTarget = null;
    else if (dist(leader.x, leader.z, bt.x, bt.z) <= bt.radius + leader.radius + 0.8) {
      w.board(bt);
      return;
    }
  }

  const followers = w.soldiers.filter((s) => s.alive && !s.hidden && s !== leader);
  followers.forEach((f, i) => {
    const off = formationOffset(i + 1, leader.facing);
    const tx = leader.x + off.dx;
    const tz = leader.z + off.dz;
    const d = dist(f.x, f.z, tx, tz);
    const fs = speed * (d > 3 ? 1.6 : 1.15);
    // Bị tụt lại sau vật cản thì tìm đường về phía người dẫn đầu.
    if (d > 3) pursue(w, f, tx, tz, fs, dt, 0.08, 0.6);
    else {
      f.path = undefined;
      moveToward(w, f, tx, tz, fs, dt, 0.08, true);
    }
  });
  const group = [leader, ...followers];
  separate(group);
  for (const s of group) collide(w, s, false);
}
