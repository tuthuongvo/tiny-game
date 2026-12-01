import { createRng } from '../core/rng';
import { ENEMIES } from './enemies';

export type ObstacleKind = 'wall' | 'tree' | 'rock' | 'crate' | 'fence' | 'barrel';

/** Vật cản thấp: lính đứng sát có thể bắn qua, và bị bắn qua với sát thương giảm (ẩn nấp). */
export const LOW_COVER: ReadonlySet<ObstacleKind> = new Set(['wall', 'crate', 'fence', 'barrel']);
/** Máu của vật cản phá hủy được. Vật cản không có trong bảng này không thể phá bằng súng. */
/** Quân số tối đa của một đội. */
export const MAX_SQUAD = 4;
export const OBSTACLE_HP: Partial<Record<ObstacleKind, number>> = { crate: 45, barrel: 25 };

export interface Box {
  x: number;
  z: number;
  /** Nửa kích thước theo trục x và z. */
  hw: number;
  hd: number;
}

export interface ObstacleDef extends Box {
  kind: ObstacleKind;
}

export interface EnemySpawn {
  type: string;
  x: number;
  z: number;
}

export interface BuildingDef extends Box {
  kind: 'bunker' | 'radar' | 'depot';
  hp: number;
  /** Có phải mục tiêu cần phá hủy hay không. */
  target: boolean;
}

export interface VehicleSpawn {
  type: 'jeep' | 'tank';
  x: number;
  z: number;
}

export interface PickupSpawn {
  kind: 'health' | 'ammo' | 'coin';
  x: number;
  z: number;
  value?: number;
}

/** `survive`: chế độ Sinh tồn, không bao giờ hoàn thành (trận kết thúc khi cả đội chết). */
export type ObjectiveType = 'killAll' | 'destroy' | 'rescue' | 'reach' | 'killBoss' | 'escort' | 'defend' | 'bomb' | 'survive' | 'tutorial';
export type LevelTheme = LevelData['theme'];

/**
 * Đợt tiếp viện: kích hoạt khi đội đi vào vùng tròn (`zone`), sau một số giây kể từ đầu màn (`time`),
 * hoặc sau một số giây giữ vị trí ở mục tiêu phòng thủ (`defend`).
 * Có `truck` thì lính ngồi trên xe chở quân chạy từ `from` tới `to` rồi mới xuống xe.
 */
export interface WaveDef {
  trigger: { kind: 'zone'; x: number; z: number; r: number } | { kind: 'time'; at: number } | { kind: 'defend'; at: number };
  enemies: EnemySpawn[];
  truck?: { from: { x: number; z: number }; to: { x: number; z: number } };
}

/** Xe tiếp tế cần hộ tống: chạy theo các điểm của `path`. */
export interface EscortDef {
  path: Array<{ x: number; z: number }>;
  hp: number;
}

/** Vùng cần giữ: có ít nhất một lính đứng trong vùng đủ `duration` giây (cộng dồn). */
export interface DefendDef {
  x: number;
  z: number;
  r: number;
  duration: number;
}

export interface LevelData {
  id: string;
  name: string;
  briefing: string;
  /** ground: màu đất, grass: màu cỏ và bụi rậm, sun/sky: màu ánh sáng. */
  theme: { ground: number; grass: number; fog: number; accent: number; sun: number; sunPower: number; sky: number };
  width: number;
  depth: number;
  start: { x: number; z: number };
  objectives: ObjectiveType[];
  obstacles: ObstacleDef[];
  enemies: EnemySpawn[];
  buildings: BuildingDef[];
  prisoners: Array<{ x: number; z: number }>;
  pickups: PickupSpawn[];
  vehicles: VehicleSpawn[];
  extraction?: { x: number; z: number; r: number };
  waves?: WaveDef[];
  escort?: EscortDef;
  defend?: DefendDef;
  /** Các điểm cần đặt bom (đứng tại chỗ 3 giây, rồi chạy ra xa trước khi bom nổ). */
  bombSites?: Array<{ x: number; z: number }>;
  /** Số lính ra trận (1 đến MAX_SQUAD). Màn khó cho nhiều lính hơn. */
  squad: number;
  /** Thời gian chuẩn (giây) để tính điểm thưởng tốc độ. */
  parTime: number;
  /** Tiền thưởng khi hoàn thành. */
  reward: number;
}

// ---------- Hàm dựng màn chơi ----------

export const wall = (x: number, z: number, len: number, dir: 'h' | 'v'): ObstacleDef => ({
  kind: 'wall', x, z, hw: dir === 'h' ? len / 2 : 0.4, hd: dir === 'h' ? 0.4 : len / 2,
});
export const fence = (x: number, z: number, len: number, dir: 'h' | 'v'): ObstacleDef => ({
  kind: 'fence', x, z, hw: dir === 'h' ? len / 2 : 0.25, hd: dir === 'h' ? 0.25 : len / 2,
});
export const crate = (x: number, z: number): ObstacleDef => ({ kind: 'crate', x, z, hw: 0.7, hd: 0.7 });
export const rock = (x: number, z: number): ObstacleDef => ({ kind: 'rock', x, z, hw: 0.9, hd: 0.8 });
export const barrel = (x: number, z: number): ObstacleDef => ({ kind: 'barrel', x, z, hw: 0.42, hd: 0.42 });
export const zone = (x: number, z: number, r: number, enemies: EnemySpawn[]): WaveDef => ({ trigger: { kind: 'zone', x, z, r }, enemies });
export const timed = (at: number, enemies: EnemySpawn[]): WaveDef => ({ trigger: { kind: 'time', at }, enemies });

export interface Spec extends Omit<LevelData, 'obstacles'> {
  obstacles: ObstacleDef[];
  trees: { seed: number; count: number };
}

export function overlapsBox(x: number, z: number, b: Box, pad: number): boolean {
  return Math.abs(x - b.x) < b.hw + pad && Math.abs(z - b.z) < b.hd + pad;
}

/** Lấy mẫu dọc đường đi mỗi 1,5 đơn vị (để không đặt cây chắn đường xe hộ tống). */
function samplePath(path: Array<{ x: number; z: number }>): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i];
    const b = path[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.5));
    for (let k = 0; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

export function defineLevel(spec: Spec): LevelData {
  const { trees, ...rest } = spec;
  const rng = createRng(trees.seed);
  const avoid: Array<{ x: number; z: number }> = [
    spec.start,
    ...spec.enemies,
    ...spec.prisoners,
    ...spec.pickups,
    ...spec.vehicles,
    ...spec.buildings,
    ...(spec.extraction ? [spec.extraction] : []),
    ...(spec.waves ?? []).flatMap((w) => [...w.enemies, ...(w.truck ? [w.truck.from, w.truck.to] : [])]),
    ...(spec.bombSites ?? []),
    ...(spec.defend ? [spec.defend] : []),
    ...samplePath(spec.escort?.path ?? []),
  ];
  const placed: ObstacleDef[] = [...spec.obstacles];
  let tries = 0;
  let added = 0;
  while (added < trees.count && tries < trees.count * 40) {
    tries++;
    const x = (rng() - 0.5) * (spec.width - 4);
    const z = (rng() - 0.5) * (spec.depth - 16) - 2;
    if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < 3.5)) continue;
    if (spec.buildings.some((b) => overlapsBox(x, z, b, 2))) continue;
    if (placed.some((o) => overlapsBox(x, z, o, 1.6))) continue;
    placed.push({ kind: 'tree', x, z, hw: 0.45, hd: 0.45 });
    added++;
  }
  return { ...rest, obstacles: placed };
}

export const bld = (
  kind: BuildingDef['kind'], x: number, z: number, hw: number, hd: number, hp: number, target = true,
): BuildingDef => ({ kind, x, z, hw, hd, hp, target });

export const en = (type: string, pts: Array<[number, number]>): EnemySpawn[] => pts.map(([x, z]) => ({ type, x, z }));

// ---------- Các màn chơi ----------

const level1 = defineLevel({
  id: 'l1',
  name: 'Làng ven rừng',
  briefing: 'Quét sạch lính địch đang chiếm đóng ngôi làng ven rừng.',
  theme: { ground: 0xdcc08a, grass: 0x6f9a3c, fog: 0xbfd8c8, accent: 0xd9c27a, sun: 0xfff0d0, sunPower: 2.8, sky: 0xd8ecff },
  width: 40, depth: 80, start: { x: 0, z: 36 },
  objectives: ['killAll'],
  obstacles: [
    wall(-11, 20, 8, 'h'), wall(11, 12, 8, 'h'), crate(-4, 22), crate(4, 26), rock(-14, 0), rock(13, -6),
    wall(0, -8, 10, 'h'), wall(-12, -24, 10, 'h'), wall(12, -24, 10, 'h'),
    barrel(-6, -9), barrel(6.2, -9.2), barrel(-12, -22.8), barrel(10, -14),
  ],
  enemies: [
    ...en('rifleman', [[-12, 10], [2, 0], [14, -10], [-14, -14], [0, -18], [10, -30], [-10, -32], [0, -36]]),
    ...en('gunner', [[6, -20]]),
  ],
  buildings: [], prisoners: [],
  pickups: [
    { kind: 'ammo', x: 0, z: 28 }, { kind: 'health', x: -6, z: 4 }, { kind: 'coin', x: 8, z: 18, value: 10 },
    { kind: 'health', x: 4, z: -14 }, { kind: 'coin', x: -8, z: -18, value: 15 }, { kind: 'health', x: -2, z: -26 },
  ],
  vehicles: [],
  waves: [zone(0, -12, 6, en('rifleman', [[-12, -37], [12, -37]]))],
  squad: 1, parTime: 150, reward: 60, trees: { seed: 11, count: 26 },
});

const level2 = defineLevel({
  id: 'l2',
  name: 'Trại tù trong rừng',
  briefing: 'Giải cứu 3 tù binh rồi rút về điểm đón ở cuối bản đồ.',
  theme: { ground: 0xd8b67e, grass: 0x7a9a3a, fog: 0xe8cfa0, accent: 0xe0a040, sun: 0xffd090, sunPower: 2.9, sky: 0xffe6c0 },
  width: 44, depth: 90, start: { x: 0, z: 41 },
  objectives: ['rescue', 'reach'],
  obstacles: [
    wall(-12, 28, 10, 'h'), wall(12, 28, 10, 'h'), wall(0, 14, 12, 'h'), wall(-20, -2, 8, 'v'),
    wall(8, -4, 6, 'v'), wall(-8, -10, 6, 'h'), rock(-4, -16), rock(4, -30), crate(-10, -30),
    barrel(-11, 21.6), barrel(13, 3.5), barrel(-7, -11.6),
  ],
  enemies: [
    ...en('rifleman', [[-10, 22], [-16, 8], [12, 2], [16, -8], [-12, -14]]),
    ...en('grenadier', [[6, -24]]),
    ...en('rusher', [[-14, -24], [14, -26]]),
    ...en('gunner', [[0, -34]]),
  ],
  buildings: [],
  prisoners: [{ x: -14, z: 10 }, { x: 14, z: -12 }, { x: 0, z: -30 }],
  pickups: [
    { kind: 'ammo', x: 0, z: 32 }, { kind: 'health', x: 4, z: 18 }, { kind: 'coin', x: -4, z: 4, value: 15 },
    { kind: 'health', x: -4, z: -22 }, { kind: 'ammo', x: 10, z: -10 },
  ],
  vehicles: [], extraction: { x: 0, z: -40, r: 3 },
  waves: [
    timed(70, en('rusher', [[-21, -10], [20, -6]])),
    zone(0, -30, 5, en('rifleman', [[-18, -42], [18, -42]])),
  ],
  squad: 1, parTime: 200, reward: 90, trees: { seed: 23, count: 30 },
});

const level3 = defineLevel({
  id: 'l3',
  name: 'Căn cứ radar',
  briefing: 'Phá hai trạm radar và hầm chỉ huy, rồi hạ gục tên Chỉ huy. Có xe jeep ở điểm xuất phát.',
  theme: { ground: 0xe0c592, grass: 0x8a9a44, fog: 0xe2d2a8, accent: 0x5da0d0, sun: 0xfff2c8, sunPower: 3.0, sky: 0xf2e6c8 },
  width: 48, depth: 100, start: { x: 0, z: 46 },
  objectives: ['destroy', 'killBoss'],
  obstacles: [
    wall(-10, 32, 12, 'h'), wall(10, 32, 12, 'h'), wall(0, 18, 8, 'h'), wall(-14, 6, 6, 'v'), wall(14, -6, 6, 'v'),
    crate(-4, -12), crate(4, -20), rock(-18, -16), rock(18, 12),
    barrel(-3.4, -13.4), barrel(5.4, -20.6), barrel(-12, -8),
  ],
  enemies: [
    ...en('rifleman', [[-12, 24], [12, 22], [-6, 12], [6, 10], [18, 2], [-18, 0]]),
    ...en('fieldMedic', [[-10, -6]]),
    ...en('armored', [[0, 0], [10, -18], [-8, -20]]),
    ...en('gunner', [[-14, -22], [14, -14], [16, -26], [-16, -30]]),
    ...en('turret', [[-6, -38], [6, -38]]),
    ...en('grenadier', [[0, -24], [-4, -30]]),
    ...en('commander', [[0, -34]]),
  ],
  buildings: [bld('radar', -14, -10, 1.5, 1.5, 180), bld('radar', 16, -30, 1.5, 1.5, 180), bld('bunker', 0, -42, 3, 2, 320)],
  prisoners: [],
  pickups: [
    { kind: 'ammo', x: 4, z: 38 }, { kind: 'health', x: -8, z: 24 }, { kind: 'coin', x: 8, z: 0, value: 20 },
    { kind: 'health', x: 8, z: -8 }, { kind: 'ammo', x: -8, z: -16 }, { kind: 'coin', x: 0, z: -28, value: 25 },
  ],
  vehicles: [{ type: 'jeep', x: 6, z: 42 }],
  waves: [zone(0, -2, 7, en('rifleman', [[-22, -14], [22, -14], [-22, -18], [22, -18]]))],
  squad: 2, parTime: 280, reward: 140, trees: { seed: 37, count: 30 },
});

const level4 = defineLevel({
  id: 'l4',
  name: 'Bãi container',
  briefing: 'Dùng xe tăng húc đổ hàng rào, phá hai hầm pháo và tiêu diệt lực lượng địch.',
  theme: { ground: 0xc2b394, grass: 0x6a8a44, fog: 0xb8c0c4, accent: 0xc05030, sun: 0xeef2f8, sunPower: 2.6, sky: 0xd8e2ee },
  width: 52, depth: 100, start: { x: 0, z: 46 },
  objectives: ['destroy', 'killAll'],
  obstacles: [
    fence(0, 30, 24, 'h'), wall(-20, 30, 12, 'h'), wall(20, 30, 12, 'h'),
    fence(0, -4, 30, 'h'), wall(-22, -4, 8, 'h'), wall(22, -4, 8, 'h'),
    crate(-6, 16), crate(6, -20), rock(-18, 10), rock(18, -16),
    barrel(-4.6, 16.8), barrel(7.4, -20.4), barrel(-14, -26.8), barrel(14, -31.4),
  ],
  enemies: [
    ...en('turret', [[-8, -8], [8, -8], [-18, -28], [18, -14]]),
    ...en('armored', [[0, 10], [-10, -2], [10, -24], [0, -30]]),
    ...en('gunner', [[-14, 16], [14, 18], [-6, -18], [6, -36], [-10, -38]]),
    ...en('rifleman', [[-20, 22], [20, 24], [0, 22]]),
    ...en('miner', [[-12, -12], [12, 0]]),
    ...en('grenadier', [[0, -14], [-14, -30], [14, -24]]),
  ],
  buildings: [bld('bunker', -16, -20, 3, 2.5, 380), bld('bunker', 16, -34, 3, 2.5, 380)],
  prisoners: [],
  pickups: [
    { kind: 'ammo', x: -4, z: 38 }, { kind: 'health', x: 10, z: 22 }, { kind: 'coin', x: -10, z: 8, value: 25 },
    { kind: 'health', x: -4, z: 0 }, { kind: 'ammo', x: 4, z: -12 }, { kind: 'coin', x: 0, z: -40, value: 30 },
  ],
  vehicles: [{ type: 'tank', x: 6, z: 40 }],
  waves: [
    zone(0, -4, 6, en('armored', [[-24, -40], [24, -40]])),
    timed(120, [...en('rusher', [[-24, 0], [24, 0]]), ...en('bomber', [[-24, 6], [24, 6]])]),
  ],
  squad: 2, parTime: 320, reward: 180, trees: { seed: 41, count: 24 },
});

const level5 = defineLevel({
  id: 'l5',
  name: 'Pháo đài Đại tướng',
  briefing: 'Tấn công pháo đài và hạ gục Đại tướng. Xe tăng và xe jeep đang chờ ở điểm xuất phát.',
  theme: { ground: 0xcaa27a, grass: 0x6a7a3c, fog: 0xc8a0a0, accent: 0xb040a0, sun: 0xffb888, sunPower: 2.8, sky: 0xd8c0e0 },
  width: 56, depth: 110, start: { x: 0, z: 51 },
  objectives: ['killBoss'],
  obstacles: [
    wall(-16, 40, 16, 'h'), wall(16, 40, 16, 'h'), wall(0, 16, 10, 'h'), wall(-22, -10, 10, 'v'), wall(22, -10, 10, 'v'),
    fence(0, -30, 24, 'h'), wall(-22, -30, 8, 'h'), wall(22, -30, 8, 'h'),
    crate(-6, 28), crate(6, 4), rock(-12, -2), rock(12, -18),
    barrel(-4.6, 28.6), barrel(7.4, 4.6), barrel(-16, -31.4), barrel(16, -31.4),
  ],
  enemies: [
    ...en('rifleman', [[-4, 34], [4, 34], [0, 30]]),
    ...en('gunner', [[-18, 10], [18, 10], [10, 24]]),
    ...en('officer', [[-10, 24]]),
    ...en('rusher', [[-24, 0], [24, 0]]),
    ...en('mortar', [[-6, -4], [6, -4]]),
    ...en('shield', [[-8, -14], [8, -14]]),
    ...en('armored', [[0, -24]]),
    ...en('turret', [[-14, -34], [14, -34], [-20, -20], [20, -20]]),
    ...en('warlord', [[0, -44]]),
  ],
  buildings: [],
  prisoners: [],
  pickups: [
    { kind: 'ammo', x: 0, z: 44 }, { kind: 'health', x: -10, z: 32 }, { kind: 'coin', x: 10, z: 20, value: 30 },
    { kind: 'health', x: 0, z: 8 }, { kind: 'ammo', x: -14, z: -6 }, { kind: 'health', x: 14, z: -6 }, { kind: 'coin', x: 0, z: -18, value: 40 },
  ],
  vehicles: [{ type: 'tank', x: -6, z: 46 }, { type: 'jeep', x: 6, z: 46 }],
  waves: [
    zone(0, 10, 7, en('gunner', [[-26, -6], [26, -6], [-26, 0]])),
    zone(0, -24, 6, [...en('rusher', [[-26, -40], [26, -40]]), ...en('bomber', [[-26, -44], [26, -44]])]),
  ],
  squad: 3, parTime: 420, reward: 300, trees: { seed: 53, count: 20 },
});

export const truckWave = (
  trigger: WaveDef['trigger'], from: [number, number], to: [number, number], types: string[],
): WaveDef => ({
  trigger,
  enemies: types.map((type) => ({ type, x: to[0], z: to[1] })),
  truck: { from: { x: from[0], z: from[1] }, to: { x: to[0], z: to[1] } },
});

const level6 = defineLevel({
  id: 'l6',
  name: 'Đường mòn tiếp tế',
  briefing: 'Hộ tống xe tiếp tế tới cuối đường mòn. Xe chỉ chạy khi đội ở gần và không có địch quanh xe.',
  theme: { ground: 0xd6b884, grass: 0x6a9a3a, fog: 0xc8dcc0, accent: 0x8ac060, sun: 0xfff0d0, sunPower: 2.8, sky: 0xd8ecff },
  width: 44, depth: 100, start: { x: 0, z: 46 },
  objectives: ['escort'],
  obstacles: [
    wall(-15, 30, 8, 'h'), wall(18, 20, 6, 'v'), rock(16, 6), rock(-16, 4), crate(-12, -6), crate(14, -20),
    barrel(-10.4, -6), barrel(15.5, -20), wall(14, -34, 8, 'h'), wall(-16, -40, 8, 'h'),
  ],
  enemies: [
    ...en('rifleman', [[-10, 22]]),
    ...en('miner', [[14, 10]]),
    ...en('flamer', [[-12, 2], [12, -8]]),
    ...en('dog', [[16, -2], [-14, -18]]),
    ...en('sniper', [[-16, -28], [16, -26]]),
    ...en('fieldMedic', [[2, -24]]),
  ],
  buildings: [], prisoners: [],
  pickups: [
    { kind: 'health', x: 2, z: 22 }, { kind: 'ammo', x: -2, z: 2 }, { kind: 'health', x: 2, z: -20 }, { kind: 'coin', x: 6, z: -36, value: 30 },
  ],
  vehicles: [],
  escort: { path: [{ x: -4, z: 43 }, { x: -4, z: 30 }, { x: 8, z: 18 }, { x: 8, z: 0 }, { x: -6, z: -14 }, { x: -6, z: -30 }, { x: 4, z: -44 }], hp: 600 },
  waves: [
    truckWave({ kind: 'zone', x: 8, z: 8, r: 6 }, [20, -24], [12, -14], ['rifleman', 'rifleman', 'grenadier']),
    timed(90, en('dog', [[-20, 0], [-20, 4], [20, 30]])),
  ],
  squad: 3, parTime: 260, reward: 220, trees: { seed: 61, count: 22 },
});

const level7 = defineLevel({
  id: 'l7',
  name: 'Đồi bắn tỉa',
  briefing: 'Lính bắn tỉa giữ các tuyến bao cát. Núp sau bao cát mà tiến lên, coi chừng tia laser đỏ.',
  theme: { ground: 0xd8bc86, grass: 0x7a9a40, fog: 0xd8d0b0, accent: 0xc0a040, sun: 0xfff4d8, sunPower: 3.0, sky: 0xf0e8d0 },
  width: 48, depth: 100, start: { x: 0, z: 46 },
  objectives: ['killAll'],
  obstacles: [
    wall(-12, 34, 8, 'h'), wall(10, 32, 8, 'h'), wall(0, 20, 10, 'h'), wall(-16, 10, 8, 'h'), wall(16, 8, 8, 'h'),
    wall(0, -4, 10, 'h'), wall(-14, -18, 8, 'h'), wall(14, -20, 8, 'h'), wall(0, -32, 12, 'h'),
    barrel(-6, 20), barrel(6, -4), barrel(-7.2, -32), crate(8, 14), crate(-8, -10),
  ],
  enemies: [
    ...en('sniper', [[-12, 6], [14, 4], [0, -8], [-14, -22], [14, -24]]),
    ...en('spotter', [[0, -36]]),
    ...en('rifleman', [[-10, 28], [10, 26]]),
    ...en('shield', [[-4, 14], [4, 14]]),
    ...en('ninja', [[-18, 0], [18, -10]]),
    ...en('dog', [[0, -14]]),
    ...en('officer', [[-8, -28]]),
    ...en('gunner', [[8, -28]]),
  ],
  buildings: [], prisoners: [],
  pickups: [
    { kind: 'health', x: 0, z: 26 }, { kind: 'ammo', x: -10, z: 0 }, { kind: 'health', x: 10, z: -12 }, { kind: 'coin', x: 0, z: -26, value: 30 },
  ],
  vehicles: [],
  waves: [zone(0, 0, 6, en('rifleman', [[-22, -44], [22, -44], [-22, -40], [22, -40]]))],
  squad: 3, parTime: 300, reward: 240, trees: { seed: 71, count: 20 },
});

const level8 = defineLevel({
  id: 'l8',
  name: 'Giữ ngã ba',
  briefing: 'Chiếm ngã ba và giữ vị trí trong vòng tròn 45 giây trước các đợt phản công, kể cả xe chở quân.',
  theme: { ground: 0xcfb07c, grass: 0x6a8a3a, fog: 0xc0c8b8, accent: 0x50a0e0, sun: 0xffe8c0, sunPower: 2.7, sky: 0xe0e4f0 },
  width: 46, depth: 90, start: { x: 0, z: 41 },
  objectives: ['defend'],
  obstacles: [
    wall(0, -6, 8, 'h'), wall(-7, 0, 6, 'v'), wall(7, 0, 6, 'v'), crate(-3, 3), crate(3, 3),
    barrel(-10, -8), barrel(10, -8), wall(-14, 24, 8, 'h'), wall(14, 26, 8, 'h'), rock(-18, -20), rock(18, -24),
  ],
  enemies: [
    ...en('rifleman', [[-8, 20], [8, 22], [-12, -10]]),
    ...en('mortar', [[0, -14]]),
    ...en('gunner', [[12, -12]]),
  ],
  buildings: [], prisoners: [],
  pickups: [
    { kind: 'health', x: 0, z: 10 }, { kind: 'ammo', x: 0, z: -2 }, { kind: 'health', x: 14, z: 4 }, { kind: 'ammo', x: -14, z: 4 },
  ],
  vehicles: [{ type: 'jeep', x: 6, z: 36 }],
  defend: { x: 0, z: 0, r: 5, duration: 45 },
  waves: [
    truckWave({ kind: 'defend', at: 5 }, [-20, -40], [-8, -16], ['rifleman', 'rifleman', 'flamer', 'flamer']),
    { trigger: { kind: 'defend', at: 15 }, enemies: [...en('dog', [[-22, -30], [22, -30]]), ...en('ninja', [[-22, -34], [22, -34]])] },
    { trigger: { kind: 'defend', at: 25 }, enemies: [...en('enemyJeep', [[0, -40]]), ...en('rifleman', [[-10, -42], [10, -42]])] },
    { trigger: { kind: 'defend', at: 30 }, enemies: en('bomber', [[-22, -40], [22, -40], [0, -44]]) },
    truckWave({ kind: 'defend', at: 35 }, [20, -40], [10, -16], ['gunner', 'gunner', 'grenadier', 'grenadier']),
  ],
  squad: 4, parTime: 160, reward: 260, trees: { seed: 83, count: 22 },
});

const level9 = defineLevel({
  id: 'l9',
  name: 'Kho đạn',
  briefing: 'Đặt bom ở 3 kho đạn (đứng yên 3 giây), chạy xa trước khi bom nổ, rồi rút về điểm đón.',
  theme: { ground: 0xbca684, grass: 0x6a8040, fog: 0xb8b4a8, accent: 0xe08030, sun: 0xffe4c0, sunPower: 2.6, sky: 0xd8d4e0 },
  width: 52, depth: 110, start: { x: 0, z: 51 },
  objectives: ['bomb', 'reach'],
  obstacles: [
    wall(-10, 30, 10, 'h'), wall(12, 28, 8, 'h'), fence(0, 18, 12, 'h'), wall(-22, 0, 8, 'v'), wall(22, -20, 8, 'v'),
    crate(6, 10), crate(-6, -14), barrel(-17.5, 10), barrel(17.5, -8), barrel(4, -30), rock(18, 14), rock(-18, -24),
  ],
  enemies: [
    ...en('rifleman', [[-12, 24], [12, 22]]),
    ...en('mortar', [[-16, 2]]),
    ...en('miner', [[16, -2]]),
    ...en('fieldMedic', [[6, -22]]),
    ...en('flamer', [[-4, -20]]),
    ...en('spotter', [[0, -40]]),
    ...en('enemyJeep', [[-8, -4]]),
    ...en('enemyTank', [[10, -38]]),
    ...en('dog', [[-20, -10], [20, 6]]),
    ...en('turret', [[-8, -42], [8, -42]]),
    ...en('sniper', [[0, -46]]),
  ],
  buildings: [
    bld('depot', -14, 14, 2, 1.5, 300, false), bld('depot', 14, -12, 2, 1.5, 300, false), bld('depot', 0, -34, 2, 1.5, 300, false),
  ],
  prisoners: [],
  pickups: [
    { kind: 'ammo', x: 0, z: 40 }, { kind: 'health', x: -6, z: 22 }, { kind: 'health', x: 8, z: 0 }, { kind: 'ammo', x: -8, z: -22 },
    { kind: 'coin', x: 0, z: -20, value: 40 },
  ],
  vehicles: [{ type: 'tank', x: 6, z: 44 }],
  bombSites: [{ x: -14, z: 10 }, { x: 14, z: -8 }, { x: 0, z: -30 }],
  extraction: { x: 0, z: -50, r: 3 },
  waves: [truckWave({ kind: 'zone', x: 0, z: -20, r: 7 }, [-24, -50], [-10, -38], ['rifleman', 'rifleman', 'bomber', 'grenadier'])],
  squad: 4, parTime: 360, reward: 320, trees: { seed: 97, count: 20 },
});

const level10 = defineLevel({
  id: 'l10',
  name: 'Tướng Thép',
  briefing: 'Tướng Thép chỉ huy xe tăng hạng nặng và đàn chó nghiệp vụ. Dùng xe tăng của ta và pháo kích để hạ hắn.',
  theme: { ground: 0xb8987a, grass: 0x5a6a38, fog: 0xa89890, accent: 0xd04030, sun: 0xffb890, sunPower: 2.7, sky: 0xc8b8d8 },
  width: 56, depth: 110, start: { x: 0, z: 51 },
  objectives: ['killBoss'],
  obstacles: [
    wall(-14, 38, 12, 'h'), wall(14, 38, 12, 'h'), wall(0, 22, 8, 'h'), wall(-20, 4, 8, 'v'), wall(20, 4, 8, 'v'),
    wall(0, -18, 10, 'h'), wall(-12, -30, 8, 'h'), wall(12, -30, 8, 'h'),
    barrel(-5, 22), barrel(5, 22), barrel(-6, -18), barrel(6, -18), crate(-8, 0), crate(8, -6), rock(-24, -10), rock(24, -14),
  ],
  enemies: [
    ...en('enemyTank', [[-14, -20], [14, -24]]),
    ...en('enemyJeep', [[-10, 10], [12, 8]]),
    ...en('dog', [[-18, 20], [18, 22]]),
    ...en('ninja', [[0, -10]]),
    ...en('shield', [[-6, 30], [6, 30]]),
    // Sĩ quan đứng phía sau, chỉ huy tuyến bảo vệ Tướng Thép.
    ...en('officer', [[0, -26]]),
    ...en('gunner', [[-16, -34], [16, -34]]),
    ...en('spotter', [[-20, -44]]),
    ...en('sniper', [[20, -44]]),
    ...en('ironGeneral', [[0, -40]]),
  ],
  buildings: [], prisoners: [],
  pickups: [
    { kind: 'ammo', x: 0, z: 44 }, { kind: 'health', x: -10, z: 30 }, { kind: 'health', x: 10, z: 14 }, { kind: 'ammo', x: -14, z: -8 },
    { kind: 'health', x: 14, z: -10 }, { kind: 'coin', x: 0, z: -26, value: 50 },
  ],
  vehicles: [{ type: 'tank', x: -6, z: 46 }, { type: 'jeep', x: 6, z: 46 }],
  waves: [
    truckWave({ kind: 'zone', x: 0, z: -10, r: 8 }, [26, -50], [12, -40], ['rifleman', 'rifleman', 'gunner', 'gunner']),
    timed(150, en('dog', [[-26, -30], [26, -30], [-26, -26], [26, -26]])),
  ],
  squad: 4, parTime: 480, reward: 450, trees: { seed: 109, count: 18 },
});

export const LEVELS: LevelData[] = [level1, level2, level3, level4, level5, level6, level7, level8, level9, level10];

/** Bảng màu của các màn chiến dịch, dùng lại cho màn ngẫu nhiên. */
export const THEMES: LevelTheme[] = LEVELS.map((l) => l.theme);

/** Đấu trường của chế độ Sinh tồn: vòng bao cát ở giữa, thùng phuy và thùng gỗ để ẩn nấp. */
export const SURVIVAL_LEVEL: LevelData = defineLevel({
  id: 'survival',
  name: 'Sinh tồn',
  briefing: 'Địch kéo đến theo từng đợt, mạnh dần. Cầm cự càng lâu càng tốt.',
  theme: { ground: 0xd2b47e, grass: 0x6a8a3a, fog: 0xc8c0a8, accent: 0xe0a040, sun: 0xffe0b0, sunPower: 2.8, sky: 0xe0d8e8 },
  width: 50, depth: 60, start: { x: 0, z: 2 },
  objectives: ['survive'],
  obstacles: [
    wall(0, -6, 8, 'h'), wall(0, 10, 8, 'h'), wall(-9, 2, 6, 'v'), wall(9, 2, 6, 'v'),
    crate(-16, -14), crate(16, -14), crate(-16, 18), crate(16, 18), rock(-20, 2), rock(20, 2),
    barrel(-14.6, -14), barrel(14.6, -14), barrel(-6, -20), barrel(6, 20), fence(0, -22, 10, 'h'), fence(0, 24, 10, 'h'),
  ],
  enemies: [],
  buildings: [], prisoners: [],
  pickups: [{ kind: 'ammo', x: -3, z: 2 }, { kind: 'health', x: 3, z: 2 }],
  vehicles: [],
  squad: 4, parTime: 0, reward: 0, trees: { seed: 131, count: 12 },
});

// ---------- Kiểm tra dữ liệu ----------

/** Trả về danh sách lỗi của dữ liệu màn chơi (rỗng nếu hợp lệ). */
export function validateLevel(level: LevelData): string[] {
  const errors: string[] = [];
  const hw = level.width / 2;
  const hd = level.depth / 2;
  const inside = (x: number, z: number, m = 0.5) => Math.abs(x) <= hw - m && Math.abs(z) <= hd - m;
  const blocked = (x: number, z: number) =>
    level.obstacles.some((o) => overlapsBox(x, z, o, 0.45)) || level.buildings.some((b) => overlapsBox(x, z, b, 0.45));

  if (level.width <= 0 || level.depth <= 0) errors.push('Kích thước bản đồ không hợp lệ');
  if (!inside(level.start.x, level.start.z)) errors.push('Điểm xuất phát nằm ngoài bản đồ');
  if (blocked(level.start.x, level.start.z)) errors.push('Điểm xuất phát bị vật cản chặn');
  if (level.objectives.length === 0) errors.push('Thiếu mục tiêu');

  level.enemies.forEach((e, i) => {
    if (!ENEMIES[e.type]) errors.push(`Kẻ địch #${i}: loại không tồn tại "${e.type}"`);
    if (!inside(e.x, e.z)) errors.push(`Kẻ địch #${i} nằm ngoài bản đồ`);
    else if (blocked(e.x, e.z)) errors.push(`Kẻ địch #${i} (${e.type}) bị vật cản chặn tại (${e.x}, ${e.z})`);
  });
  level.prisoners.forEach((p, i) => {
    if (!inside(p.x, p.z) || blocked(p.x, p.z)) errors.push(`Tù binh #${i} đặt sai vị trí`);
  });
  level.pickups.forEach((p, i) => {
    if (!inside(p.x, p.z) || blocked(p.x, p.z)) errors.push(`Vật phẩm #${i} đặt sai vị trí`);
  });
  level.vehicles.forEach((v, i) => {
    if (!inside(v.x, v.z, 1.5) || blocked(v.x, v.z)) errors.push(`Xe #${i} đặt sai vị trí`);
  });
  level.buildings.forEach((b, i) => {
    if (!inside(b.x, b.z, 1)) errors.push(`Công trình #${i} nằm ngoài bản đồ`);
  });

  for (const o of level.objectives) {
    if (o === 'destroy' && !level.buildings.some((b) => b.target)) errors.push('Mục tiêu phá hủy nhưng không có công trình mục tiêu');
    if (o === 'rescue' && level.prisoners.length === 0) errors.push('Mục tiêu giải cứu nhưng không có tù binh');
    if (o === 'reach' && !level.extraction) errors.push('Mục tiêu rút quân nhưng thiếu điểm đón');
    if (o === 'killBoss' && !level.enemies.some((e) => ENEMIES[e.type]?.behavior === 'boss')) errors.push('Mục tiêu hạ boss nhưng không có boss');
    if (o === 'escort' && (!level.escort || level.escort.path.length < 2)) errors.push('Mục tiêu hộ tống nhưng thiếu đường đi');
    if (o === 'defend' && !level.defend) errors.push('Mục tiêu phòng thủ nhưng thiếu vùng cần giữ');
    if (o === 'bomb' && !(level.bombSites && level.bombSites.length > 0)) errors.push('Mục tiêu đặt bom nhưng thiếu điểm đặt');
    if ((o === 'survive' || o === 'tutorial') && level.objectives.length > 1) errors.push(`Mục tiêu ${o} không đi kèm mục tiêu khác`);
  }
  if (level.extraction && !inside(level.extraction.x, level.extraction.z, level.extraction.r)) errors.push('Điểm đón nằm ngoài bản đồ');
  if (!Number.isInteger(level.squad) || level.squad < 1 || level.squad > MAX_SQUAD) errors.push(`Quân số phải từ 1 đến ${MAX_SQUAD}`);
  const esc = level.escort;
  if (esc) {
    esc.path.forEach((p, i) => {
      if (!inside(p.x, p.z, 1.5)) errors.push(`Điểm #${i} của đường hộ tống nằm ngoài bản đồ`);
    });
    // Xe hộ tống rộng khoảng 1,1 đơn vị: đường đi phải cách mọi vật cản ít nhất chừng đó.
    for (const p of samplePath(esc.path)) {
      const hit = [...level.obstacles, ...level.buildings].find((o) => overlapsBox(p.x, p.z, o, 1.1));
      if (hit) {
        errors.push(`Đường hộ tống bị chặn gần (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
        break;
      }
    }
  }
  if (level.defend && (!inside(level.defend.x, level.defend.z, level.defend.r) || level.defend.duration <= 0)) {
    errors.push('Vùng phòng thủ không hợp lệ');
  }
  (level.bombSites ?? []).forEach((b, i) => {
    if (!inside(b.x, b.z) || blocked(b.x, b.z)) errors.push(`Điểm đặt bom #${i} đặt sai vị trí`);
  });
  (level.waves ?? []).forEach((w, i) => {
    if (w.enemies.length === 0) errors.push(`Đợt tiếp viện #${i} không có kẻ địch`);
    if (w.trigger.kind === 'zone' && !inside(w.trigger.x, w.trigger.z)) errors.push(`Vùng kích hoạt đợt #${i} nằm ngoài bản đồ`);
    if (w.trigger.kind !== 'zone' && w.trigger.at <= 0) errors.push(`Thời điểm đợt #${i} không hợp lệ`);
    if (w.trigger.kind === 'defend' && !level.defend) errors.push(`Đợt #${i} chờ mục tiêu phòng thủ nhưng màn không có`);
    if (w.truck) {
      for (const p of [w.truck.from, w.truck.to]) {
        if (!inside(p.x, p.z, 1.5) || blocked(p.x, p.z)) errors.push(`Xe chở quân của đợt #${i} đặt sai vị trí (${p.x}, ${p.z})`);
      }
      // Lính ngồi trên xe nên vị trí riêng của từng lính không cần kiểm tra.
      return;
    }
    w.enemies.forEach((e, j) => {
      if (!ENEMIES[e.type]) errors.push(`Đợt #${i}, kẻ địch #${j}: loại không tồn tại "${e.type}"`);
      else if (!inside(e.x, e.z) || blocked(e.x, e.z)) errors.push(`Đợt #${i}, kẻ địch #${j} đặt sai vị trí (${e.x}, ${e.z})`);
    });
  });
  return errors;
}
