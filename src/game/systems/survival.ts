import { dist } from '../../core/math';
import type { World } from '../world';
import { collide } from './movement';
import { dropPickup } from './pickups';

/** Thời gian nghỉ (giây) trước đợt đầu và giữa các đợt. */
export const FIRST_BREAK = 3;
export const WAVE_BREAK = 7;
/** Máu kẻ địch tăng 7% mỗi đợt. */
export const hpMulForWave = (wave: number): number => 1 + 0.07 * (wave - 1);

const BOSSES = ['commander', 'warlord', 'ironGeneral'];

export interface SurvivalState {
  wave: number;
  phase: 'break' | 'fight';
  /** Thời gian nghỉ còn lại (giây). */
  timer: number;
  /** Số đợt đã vượt qua. */
  cleared: number;
}

/**
 * Thành phần một đợt: số lính tăng 2 mỗi đợt (tối đa 28), loại địch mạnh xuất hiện dần,
 * xe địch từ đợt 7, xe tăng từ đợt 9, boss mỗi 10 đợt.
 * `truck`: số lính đến bằng xe chở quân (từ đợt 5, các đợt lẻ).
 */
export function waveComposition(wave: number, rng: () => number): { foot: string[]; truck: string[]; heavy: string[] } {
  const pool: Array<[string, number, number]> = [
    ['rifleman', 1, 5], ['gunner', 2, 3], ['rusher', 2, 2], ['dog', 3, 3], ['grenadier', 4, 2], ['bomber', 4, 1.5], ['shield', 5, 1.5], ['flamer', 6, 1.5], ['spotter', 7, 1],
    ['fieldMedic', 5, 1], ['miner', 6, 1], ['mortar', 7, 1], ['ninja', 8, 1.2], ['officer', 9, 0.8], ['armored', 5, 2], ['sniper', 6, 1.5],
  ];
  const avail = pool.filter(([, from]) => wave >= from);
  const total = avail.reduce((n, [, , wgt]) => n + wgt, 0);
  const pick = () => {
    let r = rng() * total;
    for (const [type, , wgt] of avail) {
      r -= wgt;
      if (r <= 0) return type;
    }
    return avail[avail.length - 1][0];
  };
  const count = Math.min(28, 3 + 2 * wave);
  const foot = Array.from({ length: count }, pick);
  const truck = wave >= 5 && wave % 2 === 1 ? foot.splice(0, Math.min(4, foot.length)) : [];
  const heavy: string[] = [];
  if (wave >= 7 && wave % 3 === 1) for (let i = 0; i < 1 + Math.floor((wave - 7) / 9); i++) heavy.push('enemyJeep');
  if (wave >= 9 && wave % 4 === 1) heavy.push('enemyTank');
  if (wave % 10 === 0) heavy.push(BOSSES[(wave / 10 - 1) % BOSSES.length]);
  return { foot, truck, heavy };
}

/** Điểm ngẫu nhiên gần mép bản đồ, cách đội ít nhất `minDist`, không nằm trong vật cản. */
function edgePoint(w: World, minDist: number, margin = 2.5): { x: number; z: number } {
  const hw = w.level.width / 2 - margin;
  const hd = w.level.depth / 2 - margin;
  const a = w.anchor();
  let best = { x: 0, z: -hd };
  for (let i = 0; i < 40; i++) {
    const side = Math.floor(w.rng() * 4);
    const t = w.rng() * 2 - 1;
    const p = side === 0 ? { x: t * hw, z: -hd } : side === 1 ? { x: t * hw, z: hd } : side === 2 ? { x: -hw, z: t * hd } : { x: hw, z: t * hd };
    if (w.nav.isBlocked(p.x, p.z)) continue;
    best = p;
    if (!a || dist(a.x, a.z, p.x, p.z) >= minDist) return p;
  }
  return best;
}

function spawnWave(w: World, wave: number): void {
  const s = w.survival!;
  const comp = waveComposition(wave, w.rng);
  w.enemyHpMul = hpMulForWave(wave);
  for (const type of [...comp.foot, ...comp.heavy]) {
    const p = edgePoint(w, 16);
    const e = w.spawnEnemy(type, p.x + (w.rng() - 0.5) * 2, p.z + (w.rng() - 0.5) * 2, true);
    e.alert = 999;
    collide(w, e, false);
  }
  if (comp.truck.length > 0) {
    const from = edgePoint(w, 18, 1.8);
    // Xe chạy vào khoảng 40% quãng đường tới giữa bản đồ rồi thả quân.
    const to = { x: from.x * 0.6, z: from.z * 0.6 };
    const truck = w.spawnEnemy('truck', from.x, from.z, false);
    truck.cargo = comp.truck;
    truck.drop = to;
    truck.home = from;
    truck.alert = 999;
  }
  s.phase = 'fight';
  w.events.push({ type: 'survivalWave', wave });
}

export function updateSurvival(w: World, dt: number): void {
  const s = w.survival;
  if (!s) return;
  if (s.phase === 'break') {
    s.timer -= dt;
    if (s.timer <= 0) {
      s.wave++;
      spawnWave(w, s.wave);
    }
    return;
  }
  const remaining = w.enemies.filter((e) => e.alive && e.original).length + w.pendingWaveEnemies();
  if (remaining > 0) return;
  s.cleared = s.wave;
  s.phase = 'break';
  s.timer = WAVE_BREAK;
  w.xpGained += 15 * s.wave;
  // Phần thưởng giữa các đợt rơi ở giữa đấu trường.
  dropPickup(w, 'health', -2, w.level.start.z, 0);
  dropPickup(w, 'ammo', 2, w.level.start.z, 0);
  dropPickup(w, 'coin', 0, w.level.start.z + 2, 5 * s.wave);
  if (s.wave % 3 === 0) dropPickup(w, 'medkit', 0, w.level.start.z - 2, 0);
  w.events.push({ type: 'waveCleared', wave: s.wave });
}
