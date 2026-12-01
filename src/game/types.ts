import type { EnemyDef } from '../data/enemies';
import type { Box, ObjectiveType, ObstacleDef } from '../data/levels';
import type { Headgear } from '../data/outfits';
import type { Role } from '../data/roles';
import type { VehicleDef } from '../data/vehicles';
import type { WeaponDef } from '../data/weapons';
import type { Point } from './nav';

export type Team = 'player' | 'enemy';

export type GameEvent =
  | { type: 'shot'; team: Team; x: number; z: number; heavy: boolean }
  | { type: 'explosion'; x: number; z: number; radius: number }
  | { type: 'hit'; x: number; z: number }
  | { type: 'death'; kind: 'soldier' | 'enemy' | 'building' | 'vehicle' | 'boss'; x: number; z: number }
  | { type: 'destroyed'; kind: 'crate' | 'barrel' | 'fence'; x: number; z: number }
  | { type: 'pickup'; kind: string }
  | { type: 'rescue' }
  | { type: 'revive'; x: number; z: number }
  | { type: 'board' }
  | { type: 'dismount' }
  | { type: 'crush'; x: number; z: number }
  | { type: 'bossPhase' }
  | { type: 'heal' }
  | { type: 'strikeCalled'; x: number; z: number }
  | { type: 'reinforce'; count: number }
  | { type: 'bombPlanted'; x: number; z: number }
  | { type: 'aim'; x: number; z: number }
  /** Bom của lính cảm tử bắt đầu đếm ngược (kích nổ hoặc rơi ra khi lính bị hạ). */
  | { type: 'fuse'; x: number; z: number }
  /** Đạn trúng khiên của lính khiên (x, z là điểm trên mặt khiên). */
  | { type: 'blocked'; x: number; z: number }
  /** Lính phun lửa đang phun. */
  | { type: 'flame'; x: number; z: number }
  /** Lính gọi pháo kích đã gọi pháo xuống điểm (x, z). */
  | { type: 'barrage'; x: number; z: number }
  /** Lính cứu thương địch vừa hồi máu cho đồng đội ở (x, z). */
  | { type: 'enemyHeal'; x: number; z: number }
  /** Lính súng cối vừa bắn. */
  | { type: 'mortar'; x: number; z: number }
  /** Ninja hiện hình. */
  | { type: 'reveal'; x: number; z: number }
  | { type: 'survivalWave'; wave: number }
  | { type: 'waveCleared'; wave: number }
  | { type: 'tutorialStep'; step: number }
  | { type: 'win' }
  | { type: 'lose' };

export interface Mover {
  id: number;
  x: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  facing: number;
  hitFlash: number;
  moving: boolean;
  /** Hướng vòng vật cản đang chọn (-1 hoặc 1), giữ để không đổi bên liên tục. */
  steer?: number;
  /** Thời gian còn lại (giây) giữ nguyên bên đã chọn khi vòng vật cản. */
  steerT?: number;
  /** Các điểm còn lại trên đường đi tìm bằng A*. */
  path?: Point[];
  /** Thời điểm (giây của thế giới) được tính lại đường đi. */
  repathAt?: number;
  /** Thời điểm (giây của thế giới) bắn lần cuối, dùng cho hoạt ảnh giật súng. */
  shotAt: number;
  /** Thời điểm chết, -1 nếu còn sống. */
  diedAt: number;
}

export interface Soldier extends Mover {
  alive: boolean;
  hidden: boolean;
  cooldown: number;
  role: Role;
  weapon: WeaponDef;
  name: string;
  /** Màu áo và kiểu mũ (theo trang phục). */
  tint: number;
  headgear: Headgear;
  /** Hệ số sát thương riêng theo cấp của lính. */
  dmgMul: number;
  /** Id của lính trong doanh trại (rỗng nếu không dùng doanh trại). */
  recordId: string;
  /** Đang núp sau vật cản thấp so với kẻ địch gần nhất (để HUD hiện khiên). */
  inCover: boolean;
}

export interface Enemy extends Mover {
  type: string;
  def: EnemyDef;
  alive: boolean;
  /** Tính vào mục tiêu "tiêu diệt kẻ địch" (lính có sẵn và lính tiếp viện, không gồm lính do boss gọi). */
  original: boolean;
  cooldown: number;
  alert: number;
  phase: number;
  summonTimer: number;
  inCover: boolean;
  /** Lính bắn tỉa: thời gian đã ngắm và điểm đang ngắm (để vẽ tia laser). */
  aimT: number;
  aimX: number;
  aimZ: number;
  /** Xe chở quân: loại lính đang chở, điểm thả quân và điểm xuất phát (để chạy về). */
  cargo?: string[];
  drop?: { x: number; z: number };
  home?: { x: number; z: number };
  leaving?: boolean;
  /** Lính cảm tử: số giây còn lại trước khi tự nổ. Không có nghĩa là chưa kích nổ. */
  fuse?: number;
  /** Ninja: đang tàng hình (đội không tự nhắm được) và số giây còn phải hiện hình. */
  cloaked?: boolean;
  revealT?: number;
  /** Đang ở gần sĩ quan: hệ số thời gian giữa hai phát bắn và hệ số sát thương nhận vào. */
  aura?: { fire: number; armor: number };
  /** Lính đặt mìn: số giây tới lần đặt mìn tiếp theo. Lính cứu thương: số giây tới lần báo hiệu hồi máu. */
  actionT?: number;
}

/** Xe tiếp tế phe ta cần hộ tống. */
export interface Escort extends Mover {
  alive: boolean;
  /** Chỉ số điểm tiếp theo trên đường đi. */
  next: number;
  arrived: boolean;
  /** Quãng đường đã đi và tổng chiều dài đường (để tính phần trăm). */
  traveled: number;
  total: number;
}

export interface BombSite {
  id: number;
  x: number;
  z: number;
  /** Thời gian đã đứng đặt bom (giây). */
  plant: number;
  planted: boolean;
  /** Thời gian còn lại trước khi bom nổ. */
  timer: number;
  exploded: boolean;
}

export interface Vehicle extends Mover {
  def: VehicleDef;
  alive: boolean;
  occupied: boolean;
  cooldown: number;
}

export interface Building extends Box {
  id: number;
  kind: 'bunker' | 'radar' | 'depot';
  hp: number;
  maxHp: number;
  target: boolean;
  alive: boolean;
  hitFlash: number;
}

export interface Obstacle extends ObstacleDef {
  id: number;
  /** Máu còn lại. Không có nghĩa là không phá được bằng súng. */
  hp?: number;
  maxHp?: number;
  hitFlash?: number;
}

export interface Prisoner {
  id: number;
  x: number;
  z: number;
  rescued: boolean;
}

export interface Pickup {
  id: number;
  kind: 'health' | 'ammo' | 'coin' | 'medal' | 'gem' | 'medkit';
  x: number;
  z: number;
  value: number;
}

export interface Projectile {
  id: number;
  /**
   * `strike`: đạn pháo kích rơi thẳng từ trên trời xuống điểm (x, z) sau `dur` giây.
   * `bomb`: bom của lính cảm tử nằm yên tại chỗ, nổ sau `dur` giây và làm hại cả hai phe.
   * `mine`: mìn, sẵn sàng sau `dur` giây; `life` < 0 là chưa bị kích, kích rồi thì `life` là số giây còn lại tới khi nổ.
   * `mortar`: đạn cối bay vòng cầu từ (sx, sz) tới (tx, tz) trong `dur` giây, không bị vật cản chặn.
   */
  kind: 'bullet' | 'shell' | 'grenade' | 'rocket' | 'strike' | 'bomb' | 'mine' | 'mortar';
  /** Mìn: id của lính đặt (để giới hạn số mìn mỗi lính). */
  owner?: number;
  team: Team;
  x: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  aoe: number;
  life: number;
  sx: number;
  sz: number;
  tx: number;
  tz: number;
  t: number;
  dur: number;
  /** Đã bay qua vật cản thấp mà mục tiêu đang núp: sát thương giảm một nửa. */
  covered?: boolean;
}

export interface ObjectiveStatus {
  type: ObjectiveType;
  done: boolean;
  current: number;
  total: number;
  /** Mục tiêu rút quân chỉ kích hoạt sau khi xong các mục tiêu khác. */
  active: boolean;
}

export interface Result {
  won: boolean;
  score: number;
  kills: number;
  coins: number;
  gems: number;
  xp: number;
  rescued: number;
  soldiersLost: number;
  survivors: number;
  time: number;
  stars: number;
}

export type Status = 'playing' | 'won' | 'lost';

/** Bộ đếm trong một trận, dùng cho nhiệm vụ hằng ngày và thành tích. */
export interface Tally {
  kills: number;
  dogs: number;
  vehicles: number;
  bosses: number;
  airstrikes: number;
  barrels: number;
  bombs: number;
  rescued: number;
  grenades: number;
  medkits: number;
}

export const emptyTally = (): Tally => ({
  kills: 0, dogs: 0, vehicles: 0, bosses: 0, airstrikes: 0, barrels: 0, bombs: 0, rescued: 0, grenades: 0, medkits: 0,
});

/** Thông tin một lính khi ra trận (lấy từ doanh trại). */
export interface SquadMember {
  role: Role;
  name: string;
  tint: number;
  headgear: Headgear;
  hpMul: number;
  dmgMul: number;
  recordId: string;
}
