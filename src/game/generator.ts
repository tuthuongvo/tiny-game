import { createRng } from '../core/rng';
import { ENEMIES } from '../data/enemies';
import {
  THEMES, barrel, bld, crate, defineLevel, fence, overlapsBox, rock, timed, truckWave, validateLevel, wall, zone,
} from '../data/levels';
import type { BuildingDef, EnemySpawn, LevelData, ObjectiveType, ObstacleDef, PickupSpawn, WaveDef } from '../data/levels';
import { NavGrid } from './nav';

/** Độ khó của màn ngẫu nhiên: 1 (dễ) đến 5 (rất khó). */
export type Tier = 1 | 2 | 3 | 4 | 5;

/** Quân số theo độ khó: mức 1 có 1 lính, mức 5 có 4 lính. Thử thách hằng ngày (mức 4) có 3 lính. */
export const SQUAD_BY_TIER: readonly number[] = [1, 2, 3, 3, 4];

const OBJECTIVE_SETS: ObjectiveType[][] = [
  ['killAll'], ['destroy'], ['rescue', 'reach'], ['bomb', 'reach'], ['defend'], ['destroy', 'killAll'], ['killBoss'],
];
const NAMES_A = ['Chiến dịch', 'Cứ điểm', 'Thung lũng', 'Đồi', 'Bến', 'Rừng', 'Trạm', 'Làng'];
const NAMES_B = ['Sấm Sét', 'Hổ Mang', 'Đại Bàng', 'Bão Cát', 'Mặt Trời', 'Rắn Lục', 'Sói Xám', 'Mũi Tên'];

/** Loại địch theo độ khó; trọng số càng lớn càng hay gặp. */
function enemyPool(tier: Tier): Array<[string, number]> {
  const p: Array<[string, number]> = [['rifleman', 5], ['gunner', 2 + tier * 0.4], ['rusher', 1.5]];
  if (tier >= 2) p.push(['dog', 2], ['grenadier', 1.5], ['turret', 1], ['bomber', 1], ['fieldMedic', 0.8]);
  if (tier >= 3) p.push(['armored', 1.5], ['sniper', 1.2], ['shield', 1], ['flamer', 1], ['miner', 0.8], ['ninja', 0.8]);
  if (tier >= 4) p.push(['enemyJeep', 0.6], ['spotter', 0.7], ['mortar', 0.7], ['officer', 0.6]);
  if (tier >= 5) p.push(['enemyTank', 0.4]);
  return p;
}

interface Draft {
  obstacles: ObstacleDef[];
  points: Array<{ x: number; z: number; r: number }>;
}

/** Chỗ trống: không chồng lên vật cản hay các điểm quan trọng đã đặt. */
function free(d: Draft, x: number, z: number, r: number): boolean {
  if (d.obstacles.some((o) => overlapsBox(x, z, o, r))) return false;
  return !d.points.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r);
}

function attempt(seed: number, tier: Tier): LevelData {
  const rng = createRng(seed);
  const rnd = (a: number, b: number) => a + rng() * (b - a);
  const pickOne = <T>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length) % arr.length];
  const width = Math.round(rnd(44, 54) / 2) * 2;
  const depth = Math.round(rnd(84, 104) / 2) * 2;
  const hw = width / 2;
  const hd = depth / 2;
  const start = { x: 0, z: hd - 5 };
  const objectives = tier < 3 ? pickOne(OBJECTIVE_SETS.slice(0, 5)) : pickOne(OBJECTIVE_SETS);
  const d: Draft = { obstacles: [], points: [{ ...start, r: 6 }] };
  const place = (r: number, zMin: number, zMax: number, xPad = 3): { x: number; z: number } | null => {
    for (let i = 0; i < 60; i++) {
      const x = rnd(-hw + xPad, hw - xPad);
      const z = rnd(zMin, zMax);
      if (free(d, x, z, r)) return { x, z };
    }
    return null;
  };

  // Các tuyến bao cát ngang chia bản đồ thành nhiều đoạn, luôn chừa lối đi.
  const lines = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < lines; i++) {
    const z = hd - 14 - ((depth - 26) * (i + 0.5)) / lines + rnd(-3, 3);
    const gap = rnd(-hw + 10, hw - 10);
    const left = gap - 3.5 - (-hw + 2);
    const right = hw - 2 - (gap + 3.5);
    if (left > 3) d.obstacles.push(wall(-hw + 2 + left / 2, z, left * rnd(0.45, 0.9), 'h'));
    if (right > 3) d.obstacles.push(wall(gap + 3.5 + right / 2, z, right * rnd(0.45, 0.9), 'h'));
  }
  // Tường dọc ngắn, đá, thùng gỗ kèm thùng phuy.
  for (let i = 0; i < 3 + tier; i++) {
    const p = place(3, -hd + 8, hd - 12);
    if (!p) continue;
    const r = rng();
    if (r < 0.3) d.obstacles.push(wall(p.x, p.z, rnd(4, 7), 'v'));
    else if (r < 0.55) d.obstacles.push(rock(p.x, p.z));
    else if (r < 0.75) d.obstacles.push(fence(p.x, p.z, rnd(5, 9), rng() < 0.5 ? 'h' : 'v'));
    else {
      d.obstacles.push(crate(p.x, p.z));
      if (free(d, p.x + 1.6, p.z, 0.6)) d.obstacles.push(barrel(p.x + 1.6, p.z));
    }
  }
  for (let i = 0; i < 2 + tier; i++) {
    const p = place(1.5, -hd + 6, hd - 14);
    if (p) d.obstacles.push(barrel(p.x, p.z));
  }

  // Mục tiêu.
  const buildings: BuildingDef[] = [];
  const prisoners: Array<{ x: number; z: number }> = [];
  const bombSites: Array<{ x: number; z: number }> = [];
  const enemies: EnemySpawn[] = [];
  let defend: LevelData['defend'];
  let extraction: LevelData['extraction'];
  if (objectives.includes('reach')) {
    extraction = { x: rnd(-hw + 8, hw - 8), z: -hd + 5, r: 3 };
    d.points.push({ ...extraction, r: 5 });
  }
  if (objectives.includes('destroy')) {
    for (let i = 0; i < 2 + (tier >= 4 ? 1 : 0); i++) {
      const p = place(4.5, -hd + 8, hd * 0.2);
      if (!p) continue;
      const kind = pickOne(['bunker', 'radar', 'depot'] as const);
      const [bw, bd] = kind === 'bunker' ? [3, 2] : kind === 'radar' ? [1.5, 1.5] : [2, 1.5];
      buildings.push(bld(kind, p.x, p.z, bw, bd, 160 + tier * 50));
      d.points.push({ ...p, r: Math.max(bw, bd) + 1.5 });
    }
  }
  if (objectives.includes('rescue')) {
    for (let i = 0; i < 2 + (tier >= 3 ? 1 : 0); i++) {
      const p = place(2, -hd + 10, hd * 0.4);
      if (p) {
        prisoners.push(p);
        d.points.push({ ...p, r: 2.5 });
      }
    }
  }
  if (objectives.includes('bomb')) {
    for (let i = 0; i < 2 + (tier >= 4 ? 1 : 0); i++) {
      const p = place(3, -hd + 10, hd * 0.3);
      if (p) {
        bombSites.push(p);
        d.points.push({ ...p, r: 3 });
      }
    }
  }
  if (objectives.includes('defend')) {
    defend = { x: rnd(-6, 6), z: rnd(-hd * 0.3, hd * 0.1), r: 5, duration: 30 + tier * 5 };
    d.points.push({ ...defend, r: 7 });
  }
  if (objectives.includes('killBoss')) {
    const boss = pickOne(['commander', 'warlord', 'ironGeneral']);
    const p = place(3, -hd + 6, -hd + 14) ?? { x: 0, z: -hd + 8 };
    enemies.push({ type: boss, ...p });
    d.points.push({ ...p, r: 3 });
  }

  // Kẻ địch thành từng cụm, dày dần về phía bắc.
  const pool = enemyPool(tier);
  const totalW = pool.reduce((n, [, wgt]) => n + wgt, 0);
  const pickEnemy = () => {
    let r = rng() * totalW;
    for (const [t, wgt] of pool) if ((r -= wgt) <= 0) return t;
    return 'rifleman';
  };
  const groups = 4 + tier;
  for (let g = 0; g < groups; g++) {
    const center = place(2, -hd + 6, hd - 18);
    if (!center) continue;
    const size = 2 + Math.floor(rng() * (1 + tier * 0.6));
    for (let i = 0; i < size; i++) {
      const type = pickEnemy();
      const r = ENEMIES[type].radius + 0.6;
      const x = center.x + rnd(-3, 3);
      const z = center.z + rnd(-3, 3);
      if (Math.abs(x) > hw - 2 || Math.abs(z) > hd - 2 || !free(d, x, z, r)) continue;
      enemies.push({ type, x, z });
      d.points.push({ x, z, r: 0.6 });
    }
  }

  // Đợt tiếp viện: một vùng giữa bản đồ, thêm đợt theo thời gian ở độ khó cao.
  const waves: WaveDef[] = [];
  const edge = (side: number) => ({ x: side * (hw - 2), z: rnd(-hd * 0.6, hd * 0.2) });
  const waveEnemies = (n: number) => Array.from({ length: n }, (_, i) => {
    const p = edge(i % 2 === 0 ? -1 : 1);
    return { type: pickEnemy(), x: p.x, z: p.z };
  }).filter((e) => free(d, e.x, e.z, 0.8));
  const midZone = { x: rnd(-6, 6), z: rnd(-hd * 0.2, hd * 0.2) };
  const w1 = waveEnemies(2 + tier);
  if (w1.length > 0) waves.push(defend ? { trigger: { kind: 'defend', at: 8 }, enemies: w1 } : zone(midZone.x, midZone.z, 7, w1));
  if (tier >= 3) {
    const from = { x: rnd(-hw + 4, hw - 4), z: -hd + 2.5 };
    const to = { x: from.x * 0.5, z: -hd * 0.3 };
    if (free(d, from.x, from.z, 1.5) && free(d, to.x, to.z, 1.5)) {
      waves.push(truckWave(defend ? { kind: 'defend', at: 18 } : { kind: 'time', at: 60 + rng() * 40 }, [from.x, from.z], [to.x, to.z],
        Array.from({ length: 3 + tier - 2 }, () => pickEnemy()).filter((t) => ENEMIES[t].behavior !== 'vehicle' && t !== 'turret')));
    }
  } else if (tier >= 2) {
    const w2 = waveEnemies(2);
    if (w2.length > 0) waves.push(timed(70, w2));
  }

  // Vật phẩm rải dọc bản đồ.
  const pickups: PickupSpawn[] = [];
  for (let i = 0; i < 4 + Math.floor(depth / 30); i++) {
    const p = place(1, -hd + 6, hd - 8);
    if (!p) continue;
    const kind = pickOne(['health', 'ammo', 'health', 'coin'] as const);
    pickups.push({ kind, x: p.x, z: p.z, ...(kind === 'coin' ? { value: 15 + tier * 5 } : {}) });
    d.points.push({ ...p, r: 1 });
  }

  // Xe phe ta ở điểm xuất phát (độ khó cao).
  const vehicles: LevelData['vehicles'] = [];
  if (tier >= 3 && rng() < 0.6) vehicles.push({ type: tier >= 4 && rng() < 0.5 ? 'tank' : 'jeep', x: start.x + 6, z: start.z - 2 });

  return defineLevel({
    id: `r${seed}`,
    name: `${pickOne(NAMES_A)} ${pickOne(NAMES_B)}`,
    briefing: '',
    theme: pickOne(THEMES),
    width, depth, start, objectives,
    obstacles: d.obstacles,
    enemies, buildings, prisoners, pickups, vehicles,
    ...(extraction ? { extraction } : {}),
    ...(defend ? { defend } : {}),
    ...(bombSites.length ? { bombSites } : {}),
    ...(waves.length ? { waves } : {}),
    squad: SQUAD_BY_TIER[tier - 1],
    parTime: 150 + tier * 40,
    reward: 80 + tier * 40,
    trees: { seed: seed ^ 0x5bd1, count: 14 + Math.floor(rng() * 12) },
  });
}

/** Các điểm đội phải tới được: kẻ địch, tù binh, điểm bom, điểm đón, vùng phòng thủ, công trình. */
function keyPoints(l: LevelData): Array<{ x: number; z: number }> {
  return [
    ...l.enemies.filter((e) => ENEMIES[e.type].behavior !== 'turret'),
    ...l.prisoners, ...(l.bombSites ?? []), ...(l.extraction ? [l.extraction] : []), ...(l.defend ? [l.defend] : []),
  ];
}

/** Màn chơi có đường đi từ điểm xuất phát tới mọi điểm quan trọng (công trình: tới được sát bên). */
export function isReachable(l: LevelData): boolean {
  const nav = new NavGrid(l.width, l.depth);
  nav.rebuild([...l.obstacles, ...l.buildings]);
  const ok = (x: number, z: number) => {
    const p = nav.findPath(l.start.x, l.start.z, x, z, 40000);
    if (!p) return false;
    const end = p[p.length - 1];
    return Math.hypot(end.x - x, end.z - z) < 3;
  };
  if (!keyPoints(l).every((p) => ok(p.x, p.z))) return false;
  return l.buildings.every((b) => ok(b.x, b.z + b.hd + 1.5) || ok(b.x, b.z - b.hd - 1.5) || ok(b.x + b.hw + 1.5, b.z));
}

/** Diễn đạt lý do trong phần giới thiệu nhiệm vụ. */
function briefing(l: LevelData): string {
  const parts: Record<ObjectiveType, string> = {
    killAll: 'quét sạch kẻ địch', destroy: 'phá hủy các công trình có cờ đỏ', rescue: 'giải cứu tù binh',
    reach: 'rút về điểm đón', killBoss: 'hạ gục chỉ huy địch', escort: 'hộ tống xe tiếp tế', defend: 'giữ vị trí',
    bomb: 'đặt bom các kho đạn', survive: 'cầm cự', tutorial: 'tập luyện',
  };
  const s = l.objectives.map((o) => parts[o]).join(', rồi ');
  return `Nhiệm vụ ngẫu nhiên: ${s}.`;
}

/**
 * Tạo màn ngẫu nhiên từ hạt giống. Thử tối đa 25 hạt giống liên tiếp cho tới khi màn hợp lệ
 * và đi được tới mọi mục tiêu. Cùng `seed` và `tier` luôn cho cùng một màn.
 */
export function generateLevel(seed: number, tier: Tier): LevelData {
  for (let i = 0; i < 25; i++) {
    const s = (seed + i * 7919) >>> 0;
    const l = attempt(s, tier);
    if (validateLevel(l).length === 0 && isReachable(l)) {
      return { ...l, id: `r${seed}`, briefing: briefing(l) };
    }
  }
  throw new Error(`Không tạo được màn hợp lệ từ hạt giống ${seed}`);
}

/** Hạt giống của Thử thách hằng ngày, giống nhau trên mọi máy trong cùng một ngày. */
export function dailySeed(date: string): number {
  return [...date].reduce((h, c) => (Math.imul(h, 33) + c.charCodeAt(0)) >>> 0, 5381);
}

/** Độ khó màn ngẫu nhiên theo số màn chiến dịch đã mở. */
export function tierFor(unlockedLevels: number): Tier {
  return Math.max(1, Math.min(5, Math.ceil(unlockedLevels / 2))) as Tier;
}
