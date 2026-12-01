import type { Box } from '../data/levels';

/** Đẩy vòng tròn (x, z, r) ra khỏi hộp. Trả về vị trí mới và cờ cho biết có va chạm. */
export function pushOutOfBox(x: number, z: number, r: number, b: Box): { x: number; z: number; hit: boolean } {
  const cx = Math.max(b.x - b.hw, Math.min(x, b.x + b.hw));
  const cz = Math.max(b.z - b.hd, Math.min(z, b.z + b.hd));
  const dx = x - cx;
  const dz = z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return { x, z, hit: false };
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const push = r - d;
    return { x: x + (dx / d) * push, z: z + (dz / d) * push, hit: true };
  }
  // Tâm nằm trong hộp: đẩy ra theo cạnh gần nhất.
  const left = x - (b.x - b.hw);
  const right = b.x + b.hw - x;
  const top = z - (b.z - b.hd);
  const bottom = b.z + b.hd - z;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { x: b.x - b.hw - r, z, hit: true };
  if (m === right) return { x: b.x + b.hw + r, z, hit: true };
  if (m === top) return { x, z: b.z - b.hd - r, hit: true };
  return { x, z: b.z + b.hd + r, hit: true };
}

/** Vòng tròn có chạm hộp không. */
export function circleHitsBox(x: number, z: number, r: number, b: Box): boolean {
  const cx = Math.max(b.x - b.hw, Math.min(x, b.x + b.hw));
  const cz = Math.max(b.z - b.hd, Math.min(z, b.z + b.hd));
  const dx = x - cx;
  const dz = z - cz;
  return dx * dx + dz * dz < r * r;
}

/** Đoạn thẳng (x1,z1)-(x2,z2) có cắt hộp không (thuật toán slab). */
export function segmentHitsBox(x1: number, z1: number, x2: number, z2: number, b: Box): boolean {
  let tMin = 0;
  let tMax = 1;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const axes: Array<[number, number, number, number]> = [
    [x1, dx, b.x - b.hw, b.x + b.hw],
    [z1, dz, b.z - b.hd, b.z + b.hd],
  ];
  for (const [p, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (p < lo || p > hi) return false;
    } else {
      let t1 = (lo - p) / d;
      let t2 = (hi - p) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }
  }
  return true;
}

/** Khoảng cách từ điểm tới hộp (0 nếu nằm trong). */
export function distToBox(x: number, z: number, b: Box): number {
  const cx = Math.max(b.x - b.hw, Math.min(x, b.x + b.hw));
  const cz = Math.max(b.z - b.hd, Math.min(z, b.z + b.hd));
  return Math.hypot(x - cx, z - cz);
}

/** Vị trí ô đội hình cho lính thứ k (k >= 1) so với người dẫn đầu, theo hướng `facing`. */
export function formationOffset(k: number, facing: number): { dx: number; dz: number } {
  const row = Math.ceil(k / 2);
  const side = k % 2 === 1 ? -1 : 1;
  const back = -1.3 * row;
  const lateral = 0.95 * side;
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  // Vector bên phải vuông góc với hướng tiến.
  const rx = fz;
  const rz = -fx;
  return { dx: fx * back + rx * lateral, dz: fz * back + rz * lateral };
}
