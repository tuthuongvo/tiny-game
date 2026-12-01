/**
 * ranged: bắn từ xa, melee: lao vào cắn hoặc đánh, turret: đứng yên, grenadier: ném lựu đạn,
 * sniper: ngắm (hiện tia laser) rồi bắn một phát mạnh, vehicle: xe có súng, transport: xe chở quân,
 * boss: nhiều pha theo máu, suicide: lính cảm tử lao vào đội rồi tự nổ (bị bắn chết thì bom vẫn nổ sau `deathFuse` giây),
 * flamer: phun lửa hình nón ở tầm gần, spotter: đứng xa gọi pháo kích xuống vị trí của đội,
 * medic: hồi máu cho đồng đội ở gần, miner: rải mìn, stealth: tàng hình rồi áp sát chém,
 * mortar: bắn đạn cối vòng cầu qua vật cản.
 */
export type EnemyBehavior =
  | 'ranged' | 'melee' | 'turret' | 'grenadier' | 'sniper' | 'vehicle' | 'transport' | 'boss' | 'suicide' | 'flamer' | 'spotter'
  | 'medic' | 'miner' | 'stealth' | 'mortar';
/** Hình dạng để renderer chọn model. Không có nghĩa là lính bộ binh. */
export type EnemyModel = 'dog' | 'jeep' | 'tank' | 'truck';

export interface BossPhase {
  /** Pha này đang hoạt động khi tỉ lệ máu lớn hơn ngưỡng này (liệt kê giảm dần). */
  minFrac: number;
  fireInterval: number;
  pellets: number;
  spread: number;
  speedMul: number;
  /** Chu kỳ gọi lính (giây). 0 là không gọi. */
  summonEvery: number;
  /** Bắn đạn pháo nổ (dùng `shellAoe` của boss) thay vì đạn thường. */
  shell?: boolean;
}

export interface EnemyDef {
  id: string;
  name: string;
  behavior: EnemyBehavior;
  hp: number;
  speed: number;
  radius: number;
  sight: number;
  range: number;
  damage: number;
  fireInterval: number;
  bulletSpeed: number;
  /** Hệ số sát thương nhận vào (giáp). */
  damageTaken: number;
  score: number;
  coin: number;
  scale: number;
  color: number;
  aoe?: number;
  summonType?: string;
  phases?: BossPhase[];
  model?: EnemyModel;
  /** Bán kính nổ của đạn pháo (xe tăng). Không có thì bắn đạn thường. */
  shellAoe?: number;
  /** Thời gian ngắm (giây) của lính bắn tỉa trước khi bắn. */
  aimTime?: number;
  /** Lính cảm tử: số giây từ lúc kích nổ (đứng sát đội) tới khi nổ. */
  fuse?: number;
  /** Lính cảm tử: số giây từ lúc bị hạ tới khi quả bom rơi ra phát nổ. */
  deathFuse?: number;
  /**
   * Khiên chắn đạn phía trước: đạn bắn tới trong góc `arc` (radian, tính cả hai bên) quanh hướng mặt
   * chỉ gây `mul` lần sát thương. Vụ nổ (lựu đạn, tên lửa, pháo kích) và đạn từ bên hông hoặc sau lưng không bị chặn.
   */
  shield?: { arc: number; mul: number };
  /** Lính phun lửa: nửa góc của hình nón lửa (radian). Sát thương `damage` là mỗi giây. */
  flameHalfAngle?: number;
  /** Lính gọi pháo kích: số quả đạn, bán kính nổ, sát thương mỗi quả và thời gian báo trước (giây). */
  barrage?: { shells: number; aoe: number; damage: number; delay: number; spread: number };
  /** Lính cứu thương địch: hồi `perSec` máu mỗi giây cho đồng đội trong bán kính `range` (không hồi boss và xe). */
  heal?: { range: number; perSec: number };
  /** Lính đặt mìn: tối đa `max` quả cùng lúc, `every` giây đặt một quả; bán kính nổ và sát thương của mìn. */
  mine?: { max: number; every: number; aoe: number; damage: number };
  /**
   * Tàng hình: đội không tự nhắm được khi lính này ở xa hơn `reveal`.
   * Bị trúng đòn hoặc vừa chém thì hiện hình `afterHit` giây.
   */
  cloak?: { reveal: number; afterHit: number };
  /** Súng cối: không bắn khi mục tiêu gần hơn `minRange` (lùi ra xa), đạn bay `flight` giây, lệch tối đa `spread`. */
  mortar?: { minRange: number; flight: number; aoe: number; spread: number };
  /** Sĩ quan: đồng đội trong bán kính `range` có thời gian giữa hai phát bắn nhân `fireMul`, sát thương nhận vào nhân `armorMul`. */
  aura?: { range: number; fireMul: number; armorMul: number };
}

export const ENEMIES: Record<string, EnemyDef> = {
  rifleman: {
    id: 'rifleman', name: 'Lính bộ binh', behavior: 'ranged', hp: 30, speed: 2.6, radius: 0.42, sight: 13, range: 9,
    damage: 6, fireInterval: 1.1, bulletSpeed: 16, damageTaken: 1, score: 50, coin: 5, scale: 1, color: 0xb04a3a,
  },
  gunner: {
    id: 'gunner', name: 'Xạ thủ', behavior: 'ranged', hp: 40, speed: 2.2, radius: 0.45, sight: 14, range: 10,
    damage: 4, fireInterval: 0.35, bulletSpeed: 18, damageTaken: 1, score: 80, coin: 8, scale: 1.05, color: 0x8a3a6a,
  },
  grenadier: {
    id: 'grenadier', name: 'Lính ném lựu đạn', behavior: 'grenadier', hp: 35, speed: 2.3, radius: 0.42, sight: 14, range: 11,
    damage: 28, fireInterval: 3.2, bulletSpeed: 0, damageTaken: 1, score: 90, coin: 8, scale: 1, color: 0xc08a2a, aoe: 2.4,
  },
  rusher: {
    id: 'rusher', name: 'Lính xung phong', behavior: 'melee', hp: 25, speed: 4.4, radius: 0.4, sight: 12, range: 1,
    damage: 12, fireInterval: 0.8, bulletSpeed: 0, damageTaken: 1, score: 60, coin: 5, scale: 0.95, color: 0xd0602a,
  },
  bomber: {
    id: 'bomber', name: 'Lính cảm tử', behavior: 'suicide', hp: 22, speed: 4.6, radius: 0.42, sight: 13, range: 1.1,
    damage: 60, fireInterval: 99, bulletSpeed: 0, damageTaken: 1, score: 70, coin: 6, scale: 0.95, color: 0x2e2a26,
    aoe: 2.8, fuse: 0.8, deathFuse: 1.6,
  },
  shield: {
    id: 'shield', name: 'Lính khiên', behavior: 'ranged', hp: 70, speed: 2.1, radius: 0.5, sight: 13, range: 7.5,
    damage: 5, fireInterval: 0.6, bulletSpeed: 17, damageTaken: 1, score: 130, coin: 12, scale: 1.05, color: 0x3a4a5a,
    shield: { arc: (120 * Math.PI) / 180, mul: 0.1 },
  },
  flamer: {
    id: 'flamer', name: 'Lính phun lửa', behavior: 'flamer', hp: 60, speed: 2.8, radius: 0.46, sight: 12, range: 4.5,
    damage: 32, fireInterval: 0.1, bulletSpeed: 0, damageTaken: 0.9, score: 120, coin: 10, scale: 1.05, color: 0x7a5020,
    flameHalfAngle: 0.42,
  },
  spotter: {
    id: 'spotter', name: 'Lính gọi pháo', behavior: 'spotter', hp: 35, speed: 2.2, radius: 0.42, sight: 17, range: 15,
    damage: 0, fireInterval: 9, bulletSpeed: 0, damageTaken: 1, score: 140, coin: 12, scale: 1, color: 0x4a5a3a,
    barrage: { shells: 3, aoe: 2.4, damage: 40, delay: 2.2, spread: 1.6 },
  },
  fieldMedic: {
    id: 'fieldMedic', name: 'Lính cứu thương địch', behavior: 'medic', hp: 40, speed: 2.6, radius: 0.42, sight: 13, range: 8,
    damage: 3, fireInterval: 0.9, bulletSpeed: 16, damageTaken: 1, score: 110, coin: 10, scale: 1, color: 0xe8e8e0,
    heal: { range: 3.5, perSec: 14 },
  },
  miner: {
    id: 'miner', name: 'Lính đặt mìn', behavior: 'miner', hp: 35, speed: 3, radius: 0.42, sight: 13, range: 8.5,
    damage: 5, fireInterval: 1.1, bulletSpeed: 16, damageTaken: 1, score: 100, coin: 9, scale: 1, color: 0x5a4a30,
    mine: { max: 3, every: 3.5, aoe: 2.2, damage: 50 },
  },
  ninja: {
    id: 'ninja', name: 'Ninja', behavior: 'stealth', hp: 40, speed: 5, radius: 0.4, sight: 14, range: 1,
    damage: 30, fireInterval: 0.9, bulletSpeed: 0, damageTaken: 1, score: 130, coin: 12, scale: 0.95, color: 0x1a1a22,
    cloak: { reveal: 4, afterHit: 1.5 },
  },
  mortar: {
    id: 'mortar', name: 'Lính súng cối', behavior: 'mortar', hp: 45, speed: 1.8, radius: 0.5, sight: 18, range: 17,
    damage: 40, fireInterval: 4.5, bulletSpeed: 0, damageTaken: 1, score: 130, coin: 12, scale: 1, color: 0x5a5a3a,
    mortar: { minRange: 5, flight: 1.8, aoe: 2.6, spread: 1.4 },
  },
  officer: {
    id: 'officer', name: 'Sĩ quan', behavior: 'ranged', hp: 55, speed: 2.2, radius: 0.44, sight: 14, range: 9,
    damage: 6, fireInterval: 0.8, bulletSpeed: 17, damageTaken: 1, score: 160, coin: 15, scale: 1.05, color: 0x6a5a20,
    aura: { range: 7, fireMul: 0.8, armorMul: 0.85 },
  },
  armored: {
    id: 'armored', name: 'Lính giáp nặng', behavior: 'ranged', hp: 90, speed: 2, radius: 0.55, sight: 13, range: 8.5,
    damage: 8, fireInterval: 0.9, bulletSpeed: 17, damageTaken: 0.6, score: 140, coin: 14, scale: 1.3, color: 0x4a4a58,
  },
  turret: {
    id: 'turret', name: 'Ổ súng', behavior: 'turret', hp: 80, speed: 0, radius: 0.8, sight: 13, range: 12,
    damage: 7, fireInterval: 0.55, bulletSpeed: 20, damageTaken: 0.8, score: 120, coin: 10, scale: 1, color: 0x55595f,
  },
  sniper: {
    id: 'sniper', name: 'Lính bắn tỉa', behavior: 'sniper', hp: 28, speed: 1.8, radius: 0.42, sight: 20, range: 18,
    damage: 30, fireInterval: 2.4, bulletSpeed: 42, damageTaken: 1, score: 110, coin: 10, scale: 1, color: 0x3a4a30, aimTime: 1.2,
  },
  dog: {
    id: 'dog', name: 'Chó nghiệp vụ', behavior: 'melee', hp: 20, speed: 6.4, radius: 0.36, sight: 14, range: 1,
    damage: 8, fireInterval: 0.55, bulletSpeed: 0, damageTaken: 1, score: 40, coin: 3, scale: 0.8, color: 0x6a4a2a, model: 'dog',
  },
  enemyJeep: {
    id: 'enemyJeep', name: 'Xe jeep địch', behavior: 'vehicle', hp: 170, speed: 5.2, radius: 1.1, sight: 16, range: 11,
    damage: 5, fireInterval: 0.16, bulletSpeed: 24, damageTaken: 0.8, score: 250, coin: 25, scale: 1.2, color: 0x6a3028, model: 'jeep',
  },
  enemyTank: {
    id: 'enemyTank', name: 'Xe tăng địch', behavior: 'vehicle', hp: 450, speed: 2.4, radius: 1.5, sight: 16, range: 13,
    damage: 32, fireInterval: 2.4, bulletSpeed: 16, damageTaken: 0.6, score: 500, coin: 50, scale: 1.4, color: 0x7a3a2a,
    model: 'tank', shellAoe: 2.2,
  },
  truck: {
    id: 'truck', name: 'Xe chở quân', behavior: 'transport', hp: 220, speed: 5, radius: 1.3, sight: 99, range: 0,
    damage: 0, fireInterval: 99, bulletSpeed: 0, damageTaken: 0.8, score: 200, coin: 20, scale: 1.4, color: 0x5a3a2a, model: 'truck',
  },
  commander: {
    id: 'commander', name: 'Chỉ huy', behavior: 'boss', hp: 650, speed: 2.1, radius: 0.95, sight: 16, range: 10,
    damage: 7, fireInterval: 1, bulletSpeed: 16, damageTaken: 0.8, score: 800, coin: 120, scale: 2, color: 0x7a1f1f,
    summonType: 'rifleman',
    phases: [
      { minFrac: 0.6, fireInterval: 1.0, pellets: 3, spread: 0.5, speedMul: 1, summonEvery: 0 },
      { minFrac: 0.3, fireInterval: 0.8, pellets: 5, spread: 0.8, speedMul: 1.2, summonEvery: 9 },
      { minFrac: 0, fireInterval: 0.6, pellets: 5, spread: 1, speedMul: 1.5, summonEvery: 6 },
    ],
  },
  warlord: {
    id: 'warlord', name: 'Đại tướng', behavior: 'boss', hp: 1500, speed: 2.2, radius: 1.1, sight: 18, range: 11,
    damage: 9, fireInterval: 0.9, bulletSpeed: 17, damageTaken: 0.7, score: 2000, coin: 300, scale: 2.4, color: 0x301030,
    summonType: 'rusher',
    phases: [
      { minFrac: 0.7, fireInterval: 0.9, pellets: 5, spread: 0.9, speedMul: 1, summonEvery: 10 },
      { minFrac: 0.35, fireInterval: 0.65, pellets: 7, spread: 1.2, speedMul: 1.3, summonEvery: 7 },
      { minFrac: 0, fireInterval: 0.45, pellets: 9, spread: 1.6, speedMul: 1.6, summonEvery: 5 },
    ],
  },
  ironGeneral: {
    id: 'ironGeneral', name: 'Tướng Thép', behavior: 'boss', hp: 2200, speed: 2, radius: 1.7, sight: 20, range: 13,
    damage: 9, fireInterval: 1, bulletSpeed: 18, damageTaken: 0.6, score: 3000, coin: 400, scale: 1.8, color: 0x2a2a2a,
    model: 'tank', shellAoe: 2.6, summonType: 'dog',
    phases: [
      { minFrac: 0.66, fireInterval: 1.8, pellets: 1, spread: 0, speedMul: 1, summonEvery: 0, shell: true },
      { minFrac: 0.33, fireInterval: 0.5, pellets: 7, spread: 1.2, speedMul: 1.2, summonEvery: 8 },
      { minFrac: 0, fireInterval: 1.3, pellets: 3, spread: 0.7, speedMul: 1.4, summonEvery: 6, shell: true },
    ],
  },
};

/** Trả về chỉ số pha của boss theo tỉ lệ máu. */
export function bossPhaseIndex(def: EnemyDef, hpFrac: number): number {
  const phases = def.phases ?? [];
  for (let i = 0; i < phases.length; i++) {
    if (hpFrac > phases[i].minFrac) return i;
  }
  return Math.max(0, phases.length - 1);
}
