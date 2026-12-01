import type { Box } from '../data/levels';

export interface Point {
  x: number;
  z: number;
}

/** Hàng đợi ưu tiên nhị phân (min-heap) cho A*. */
class Heap {
  private ids: number[] = [];
  private keys: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, key: number): void {
    const { ids, keys } = this;
    ids.push(id);
    keys.push(key);
    let i = ids.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= keys[i]) break;
      [ids[p], ids[i]] = [ids[i], ids[p]];
      [keys[p], keys[i]] = [keys[i], keys[p]];
      i = p;
    }
  }

  pop(): number {
    const { ids, keys } = this;
    const top = ids[0];
    const lastId = ids.pop()!;
    const lastKey = keys.pop()!;
    if (ids.length > 0) {
      ids[0] = lastId;
      keys[0] = lastKey;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < ids.length && keys[l] < keys[m]) m = l;
        if (r < ids.length && keys[r] < keys[m]) m = r;
        if (m === i) break;
        [ids[m], ids[i]] = [ids[i], ids[m]];
        [keys[m], keys[i]] = [keys[i], keys[m]];
        i = m;
      }
    }
    return top;
  }
}

const SQRT2 = Math.SQRT2;
const DIRS: Array<[number, number, number]> = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

/**
 * Lưới điều hướng cho bản đồ. Mỗi ô `cell` đơn vị bị đánh dấu chặn nếu một vật cản
 * (đã nới rộng thêm `clearance`) phủ lên tâm ô. Gọi `rebuild` khi vật cản thay đổi.
 */
export class NavGrid {
  readonly cols: number;
  readonly rows: number;
  private blockedCells: Uint8Array;
  private readonly g: Float32Array;
  private readonly parent: Int32Array;
  private readonly stamp: Uint32Array;
  private search = 0;

  constructor(
    readonly width: number,
    readonly depth: number,
    readonly cell = 0.5,
    readonly clearance = 0.45,
  ) {
    this.cols = Math.ceil(width / cell);
    this.rows = Math.ceil(depth / cell);
    const n = this.cols * this.rows;
    this.blockedCells = new Uint8Array(n);
    this.g = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.stamp = new Uint32Array(n);
  }

  rebuild(boxes: Iterable<Box>): void {
    this.blockedCells.fill(0);
    const c = this.clearance;
    for (const b of boxes) {
      const [c0, r0] = this.toCell(b.x - b.hw - c, b.z - b.hd - c);
      const [c1, r1] = this.toCell(b.x + b.hw + c, b.z + b.hd + c);
      for (let r = r0; r <= r1; r++) {
        for (let q = c0; q <= c1; q++) {
          const p = this.center(q, r);
          if (Math.abs(p.x - b.x) <= b.hw + c && Math.abs(p.z - b.z) <= b.hd + c) this.blockedCells[r * this.cols + q] = 1;
        }
      }
    }
  }

  toCell(x: number, z: number): [number, number] {
    const q = Math.floor((x + this.width / 2) / this.cell);
    const r = Math.floor((z + this.depth / 2) / this.cell);
    return [Math.max(0, Math.min(this.cols - 1, q)), Math.max(0, Math.min(this.rows - 1, r))];
  }

  center(q: number, r: number): Point {
    return { x: (q + 0.5) * this.cell - this.width / 2, z: (r + 0.5) * this.cell - this.depth / 2 };
  }

  isBlocked(x: number, z: number): boolean {
    const [q, r] = this.toCell(x, z);
    return this.blockedCells[r * this.cols + q] === 1;
  }

  /** Ô trống gần nhất quanh (x, z), tìm theo các vòng vuông mở rộng dần. */
  nearestFree(x: number, z: number, maxRing = 12): [number, number] | null {
    const [q0, r0] = this.toCell(x, z);
    if (!this.blockedCells[r0 * this.cols + q0]) return [q0, r0];
    for (let ring = 1; ring <= maxRing; ring++) {
      let best: [number, number] | null = null;
      let bd = Infinity;
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dq = -ring; dq <= ring; dq++) {
          if (Math.max(Math.abs(dq), Math.abs(dr)) !== ring) continue;
          const q = q0 + dq;
          const r = r0 + dr;
          if (q < 0 || r < 0 || q >= this.cols || r >= this.rows || this.blockedCells[r * this.cols + q]) continue;
          const d = dq * dq + dr * dr;
          if (d < bd) {
            bd = d;
            best = [q, r];
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** Đường thẳng giữa hai điểm có đi qua ô bị chặn không (lấy mẫu mỗi nửa ô). */
  lineClear(ax: number, az: number, bx: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(d / (this.cell * 0.5)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (this.isBlocked(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }

  /**
   * Tìm đường A* (8 hướng, không cắt góc) từ (sx, sz) tới (tx, tz). Nếu đích nằm trong vật cản,
   * đi tới ô trống gần đích nhất. Trả về danh sách điểm đã rút gọn (không gồm điểm xuất phát),
   * hoặc null nếu không có đường hay vượt quá `maxNodes` ô được mở.
   */
  findPath(sx: number, sz: number, tx: number, tz: number, maxNodes = 6000): Point[] | null {
    const start = this.nearestFree(sx, sz, 3);
    const goal = this.nearestFree(tx, tz);
    if (!start || !goal) return null;
    const cols = this.cols;
    const s = start[1] * cols + start[0];
    const gIdx = goal[1] * cols + goal[0];
    const targetIsFree = !this.isBlocked(tx, tz);
    const finalPoint: Point = targetIsFree ? { x: tx, z: tz } : this.center(goal[0], goal[1]);
    if (s === gIdx) return [finalPoint];

    this.search++;
    const stampId = this.search;
    const { g, parent, stamp, blockedCells } = this;
    const closed = new Set<number>();
    const heap = new Heap();
    const h = (i: number) => {
      const dq = Math.abs((i % cols) - goal[0]);
      const dr = Math.abs(Math.floor(i / cols) - goal[1]);
      return Math.max(dq, dr) + (SQRT2 - 1) * Math.min(dq, dr);
    };
    stamp[s] = stampId;
    g[s] = 0;
    parent[s] = -1;
    heap.push(s, h(s));
    let expanded = 0;
    let found = false;
    while (heap.size > 0) {
      const cur = heap.pop();
      if (closed.has(cur)) continue;
      if (cur === gIdx) {
        found = true;
        break;
      }
      closed.add(cur);
      if (++expanded > maxNodes) return null;
      const cq = cur % cols;
      const cr = Math.floor(cur / cols);
      for (const [dq, dr, cost] of DIRS) {
        const q = cq + dq;
        const r = cr + dr;
        if (q < 0 || r < 0 || q >= cols || r >= this.rows) continue;
        const ni = r * cols + q;
        if (blockedCells[ni] || closed.has(ni)) continue;
        // Đi chéo chỉ khi hai ô cạnh đều trống, để không lách qua góc vật cản.
        if (dq !== 0 && dr !== 0 && (blockedCells[cr * cols + q] || blockedCells[r * cols + cq])) continue;
        const ng = g[cur] + cost;
        if (stamp[ni] === stampId && ng >= g[ni]) continue;
        stamp[ni] = stampId;
        g[ni] = ng;
        parent[ni] = cur;
        heap.push(ni, ng + h(ni));
      }
    }
    if (!found) return null;

    const cells: Point[] = [];
    for (let i = gIdx; i !== -1 && i !== s; i = parent[i]) cells.push(this.center(i % cols, Math.floor(i / cols)));
    cells.reverse();
    cells[cells.length - 1] = finalPoint;
    return this.smooth(sx, sz, cells);
  }

  /** Bỏ các điểm trung gian khi có thể đi thẳng (kéo dây). */
  private smooth(sx: number, sz: number, pts: Point[]): Point[] {
    const out: Point[] = [];
    let ax = sx;
    let az = sz;
    let i = 0;
    while (i < pts.length) {
      let j = pts.length - 1;
      while (j > i && !this.lineClear(ax, az, pts[j].x, pts[j].z)) j--;
      out.push(pts[j]);
      ax = pts[j].x;
      az = pts[j].z;
      i = j + 1;
    }
    return out;
  }
}
