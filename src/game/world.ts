import { createRng } from '../core/rng';
import { clamp, dist, facingOf } from '../core/math';
import { ENEMIES } from '../data/enemies';
import type { Box, LevelData } from '../data/levels';
import { MAX_SQUAD, OBSTACLE_HP } from '../data/levels';
import { DEFAULT_ROLES, ENGINEER_GRENADE_MUL, ROLES } from '../data/roles';
import type { Role } from '../data/roles';
import { SECONDARY, WEAPONS } from '../data/weapons';
import { VEHICLES } from '../data/vehicles';
import { NavGrid } from './nav';
import type { PlayerStats } from './stats';
import { blocked, explode, hurtBuilding, hurtEnemy, hurtPlayerUnit, spawnProjectile, updateCoverFlags, updatePlayerCombat, updateProjectiles } from './systems/combat';
import { updateEnemies } from './systems/enemyAI';
import { PATH_BUDGET, collide, requestPath, updatePlayerMovement } from './systems/movement';
import { objectives, result, updateOutcome, updateReach, updateRescue } from './systems/objectives';
import { updatePickups } from './systems/pickups';
import { updateWaves } from './systems/spawner';
import { FIRST_BREAK, updateSurvival } from './systems/survival';
import type { SurvivalState } from './systems/survival';
import { updateTutorial } from './systems/tutorial';
import type { TutorialState } from './systems/tutorial';
import { emptyTally } from './types';
import type { SquadMember, Tally } from './types';
import type {
  BombSite, Building, Enemy, Escort, GameEvent, Mover, ObjectiveStatus, Obstacle, Pickup, Prisoner, Projectile, Result,
  Soldier, Status, Vehicle,
} from './types';
import { updateBombs, updateDefend, updateEscort } from './systems/objectives';

export type * from './types';

/** Hệ số theo độ khó. Mặc định (Thường) đều bằng 1. */
export interface Difficulty {
  enemyDamage: number;
  enemyDamageTaken: number;
  enemyFireInterval: number;
  enemySpeed: number;
  playerDamageTaken: number;
  reward: number;
}

export const NORMAL: Difficulty = {
  enemyDamage: 1, enemyDamageTaken: 1, enemyFireInterval: 1, enemySpeed: 1, playerDamageTaken: 1, reward: 1,
};

export interface WorldOptions {
  seed?: number;
  /** Vai trò của từng lính trong đội, theo thứ tự. Thiếu thì lấy theo đội hình mặc định. */
  roles?: Role[];
  /** Đội lấy từ doanh trại (tên, màu áo, chỉ số theo cấp). Có thì thay cho `roles`. */
  squad?: SquadMember[];
  difficulty?: Difficulty;
}

/**
 * Trạng thái một trận đấu. Logic xử lý nằm trong `systems/`; lớp này giữ dữ liệu
 * và các lệnh mà giao diện gọi tới (di chuyển, ném lựu đạn, pháo kích...).
 */
export class World {
  readonly level: LevelData;
  readonly stats: PlayerStats;
  status: Status = 'playing';
  time = 0;

  soldiers: Soldier[] = [];
  enemies: Enemy[] = [];
  vehicles: Vehicle[] = [];
  buildings: Building[] = [];
  obstacles: Obstacle[] = [];
  prisoners: Prisoner[] = [];
  escort: Escort | null = null;
  bombs: BombSite[] = [];
  /** Số giây đã giữ vùng phòng thủ. */
  defendProgress = 0;
  /** Trạng thái chế độ Sinh tồn (null ở các chế độ khác). */
  survival: SurvivalState | null = null;
  /** Hệ số máu áp cho kẻ địch mới xuất hiện (Sinh tồn tăng dần theo đợt). */
  enemyHpMul = 1;
  /** Trạng thái màn huấn luyện (null ở các màn khác). */
  tutorial: TutorialState | null = null;
  pickups: Pickup[] = [];
  projectiles: Projectile[] = [];
  events: GameEvent[] = [];

  moveTarget: { x: number; z: number } | null = null;
  boarded: Vehicle | null = null;
  grenades: number;
  rockets: number;
  medkits: number;
  /** Số lựu đạn tối đa (công binh cho thêm 1). */
  readonly grenadeCap: number;
  /** Hướng di chuyển từ joystick hoặc bàn phím (độ dài 0..1). Ưu tiên hơn `moveTarget`. */
  moveInput: { x: number; z: number } = { x: 0, z: 0 };
  /** Thời gian còn lại (giây) trước khi dùng lại được pháo kích. */
  specialCooldown = 0;

  kills = 0;
  killScore = 0;
  coinsCollected = 0;
  gemsCollected = 0;
  xpGained = 0;
  rescuedCount = 0;
  soldiersLost = 0;
  reached = false;
  tally: Tally = emptyTally();

  // ---------- Trạng thái nội bộ, dùng bởi các hệ thống ----------
  readonly rng: () => number;
  readonly nav: NavGrid;
  navDirty = true;
  /** Số lần tính A* còn lại trong bước cập nhật hiện tại. */
  pathBudget = PATH_BUDGET;
  boardTarget: Vehicle | null = null;
  /** Sau khi xuống xe, không tự lên lại cho tới khi đi ra xa. */
  boardLock: Vehicle | null = null;
  wavesFired: boolean[] = [];
  pendingBlasts: Array<{ x: number; z: number; radius: number; damage: number; at: number }> = [];
  readonly difficultyEnemyDamage: number;
  readonly difficultyEnemyDamageTaken: number;
  readonly difficultyEnemyFireInterval: number;
  readonly difficultyEnemySpeed: number;
  readonly difficultyPlayerDamageTaken: number;
  readonly difficultyReward: number;

  private nextId = 1;
  private secondaryCooldown = 0;
  private medkitCooldown = 0;

  constructor(level: LevelData, stats: PlayerStats, seedOrOptions: number | WorldOptions = 1) {
    const opts: WorldOptions = typeof seedOrOptions === 'number' ? { seed: seedOrOptions } : seedOrOptions;
    const diff = opts.difficulty ?? NORMAL;
    this.difficultyEnemyDamage = diff.enemyDamage;
    this.difficultyEnemyDamageTaken = diff.enemyDamageTaken;
    this.difficultyEnemyFireInterval = diff.enemyFireInterval;
    this.difficultyEnemySpeed = diff.enemySpeed;
    this.difficultyPlayerDamageTaken = diff.playerDamageTaken;
    this.difficultyReward = diff.reward;
    this.level = level;
    this.stats = stats;
    this.rng = createRng(opts.seed ?? 1);
    this.nav = new NavGrid(level.width, level.depth);
    this.wavesFired = (level.waves ?? []).map(() => false);
    if (level.objectives.includes('survive')) this.survival = { wave: 0, phase: 'break', timer: FIRST_BREAK, cleared: 0 };
    if (level.objectives.includes('tutorial')) this.tutorial = { step: 0, targets: [], started: false };

    for (const o of level.obstacles) {
      const hp = OBSTACLE_HP[o.kind];
      this.obstacles.push({ ...o, id: this.nextId++, ...(hp ? { hp, maxHp: hp, hitFlash: 0 } : {}) });
    }
    for (const b of level.buildings) {
      this.buildings.push({ ...b, id: this.nextId++, maxHp: b.hp, alive: true, hitFlash: 0 });
    }
    for (const p of level.prisoners) this.prisoners.push({ id: this.nextId++, x: p.x, z: p.z, rescued: false });
    for (const p of level.pickups) {
      const value = p.value ?? (p.kind === 'coin' ? 10 : 0);
      this.pickups.push({ id: this.nextId++, kind: p.kind, x: p.x, z: p.z, value });
    }
    for (const v of level.vehicles) {
      const def = VEHICLES[v.type];
      const maxHp = Math.round(def.hp * stats.vehicleHpMul);
      this.vehicles.push({
        id: this.nextId++, def, x: v.x, z: v.z, radius: def.radius, hp: maxHp, maxHp, facing: Math.PI,
        hitFlash: 0, moving: false, shotAt: -10, diedAt: -1, alive: true, occupied: false, cooldown: 0,
      });
    }
    for (const e of level.enemies) this.spawnEnemy(e.type, e.x, e.z, true);
    if (level.escort) {
      const path = level.escort.path;
      let total = 0;
      for (let i = 1; i < path.length; i++) total += dist(path[i - 1].x, path[i - 1].z, path[i].x, path[i].z);
      const hp = level.escort.hp;
      this.escort = {
        id: this.nextId++, x: path[0].x, z: path[0].z, radius: 1.1, hp, maxHp: hp,
        facing: facingOf(path[1].x - path[0].x, path[1].z - path[0].z), hitFlash: 0, moving: false, shotAt: -10, diedAt: -1,
        alive: true, next: 1, arrived: false, traveled: 0, total,
      };
    }
    for (const b of level.bombSites ?? []) {
      this.bombs.push({ id: this.nextId++, x: b.x, z: b.z, plant: 0, planted: false, timer: 0, exploded: false });
    }

    const defaultTints = [0xb39a62, 0x5a7a2a, 0xa0302a, 0x4f6272];
    // Quân số do màn chơi quy định.
    const size = Math.max(1, Math.min(MAX_SQUAD, Math.floor(level.squad)));
    const members: SquadMember[] = opts.squad && opts.squad.length > 0
      ? opts.squad.slice(0, size)
      : Array.from({ length: size }, (_, i) => ({
        role: opts.roles?.[i] ?? DEFAULT_ROLES[i % DEFAULT_ROLES.length], name: '', tint: defaultTints[i % 4],
        headgear: i === 2 ? 'beret' as const : 'helmet' as const, hpMul: 1, dmgMul: 1, recordId: '',
      }));
    const roles = members.map((m) => m.role);
    members.forEach((m, i) => {
      const def = ROLES[m.role];
      const weapon = WEAPONS[def.weapon ?? stats.weaponId] ?? WEAPONS.rifle;
      const maxHp = Math.round(stats.maxHp * def.hpMul * m.hpMul);
      const x = level.start.x + (i - (members.length - 1) / 2) * 1.1;
      this.soldiers.push({
        id: this.nextId++, x, z: level.start.z + (i === 0 ? 0 : 0.6), radius: 0.4, hp: maxHp, maxHp,
        facing: Math.PI, hitFlash: 0, moving: false, shotAt: -10, diedAt: -1, alive: true, hidden: false,
        cooldown: this.rng() * 0.2, role: m.role, weapon, inCover: false, name: m.name, tint: m.tint,
        headgear: m.headgear, dmgMul: m.dmgMul, recordId: m.recordId,
      });
    });
    this.grenadeCap = stats.grenadeCap + (roles.includes('engineer') ? 1 : 0);
    this.grenades = this.grenadeCap;
    this.rockets = stats.rocketCap;
    this.medkits = stats.medkitCap;
  }

  // ---------- Truy vấn ----------

  newId(): number {
    return this.nextId++;
  }

  /** Người dẫn đầu khi đi bộ. */
  leader(): Soldier | undefined {
    return this.soldiers.find((s) => s.alive && !s.hidden);
  }

  /** Điểm mà camera và các điều kiện vị trí bám theo. */
  anchor(): Mover | undefined {
    return this.boarded ?? this.leader();
  }

  aliveSoldiers(): Soldier[] {
    return this.soldiers.filter((s) => s.alive);
  }

  boss(): Enemy | undefined {
    return this.enemies.find((e) => e.def.behavior === 'boss');
  }

  /** Tốc độ của cả đội: theo lính chậm nhất còn sống. */
  squadSpeed(): number {
    const alive = this.soldiers.filter((s) => s.alive);
    const mul = alive.length ? Math.min(...alive.map((s) => ROLES[s.role].speedMul)) : 1;
    return this.stats.speed * mul;
  }

  playerUnits(): Mover[] {
    if (this.boarded) return [this.boarded];
    return this.soldiers.filter((s) => s.alive && !s.hidden);
  }

  /** Những gì kẻ địch có thể nhắm bắn: đội (hoặc xe đang lái) và xe tiếp tế cần hộ tống. */
  enemyTargets(): Mover[] {
    const list = this.playerUnits();
    if (this.escort?.alive) list.push(this.escort);
    return list;
  }

  nearestPlayerUnit(x: number, z: number): { unit: Mover; d: number } | null {
    let best: Mover | null = null;
    let bd = Infinity;
    for (const u of this.enemyTargets()) {
      const d = dist(x, z, u.x, u.z);
      if (d < bd) {
        bd = d;
        best = u;
      }
    }
    return best ? { unit: best, d: bd } : null;
  }

  /** Số lính tiếp viện chưa xuống chiến trường: đợt chưa kích hoạt và lính còn ngồi trên xe chở quân. */
  pendingWaveEnemies(): number {
    const waiting = (this.level.waves ?? []).reduce((n, w, i) => n + (this.wavesFired[i] ? 0 : w.enemies.length), 0);
    const riding = this.enemies.reduce((n, e) => n + (e.alive && e.cargo ? e.cargo.length : 0), 0);
    return waiting + riding;
  }

  spawnEnemy(type: string, x: number, z: number, original: boolean): Enemy {
    const def = ENEMIES[type];
    const e: Enemy = {
      id: this.nextId++, type, def, x, z, radius: def.radius, hp: def.hp * this.enemyHpMul, maxHp: def.hp * this.enemyHpMul, facing: Math.PI,
      hitFlash: 0, moving: false, shotAt: -10, diedAt: -1, alive: true, original, cooldown: this.rng() * Math.min(3, def.fireInterval),
      alert: 0, phase: 0, summonTimer: 0, inCover: false, aimT: 0, aimX: 0, aimZ: 0, cloaked: def.cloak ? true : undefined,
    };
    this.enemies.push(e);
    return e;
  }

  removeObstacle(index: number): void {
    this.obstacles.splice(index, 1);
    this.navDirty = true;
  }

  /** Có vật cản chặn tầm nhìn giữa hai điểm không (vật cản thấp không chặn khi đứng sát). */
  blocked(x1: number, z1: number, x2: number, z2: number, ignore?: Box): boolean {
    return blocked(this, x1, z1, x2, z2, ignore);
  }

  // ---------- Lệnh của người chơi ----------

  setMoveTarget(x: number, z: number): void {
    if (this.status !== 'playing') return;
    const hw = this.level.width / 2 - 0.5;
    const hd = this.level.depth / 2 - 0.5;
    const tx = clamp(x, -hw, hw);
    const tz = clamp(z, -hd, hd);
    this.boardTarget = null;
    if (!this.boarded) {
      const v = this.vehicles.find((veh) => veh.alive && !veh.occupied && dist(tx, tz, veh.x, veh.z) <= veh.radius + 1.2);
      if (v) this.boardTarget = v;
    }
    this.moveTarget = { x: tx, z: tz };
    // Tìm đường ngay cho người dẫn đầu (hoặc xe) để vòng qua tường chữ U.
    const a = this.anchor();
    if (a) {
      this.refreshNav();
      if (!this.nav.lineClear(a.x, a.z, tx, tz)) requestPath(this, a, tx, tz, true);
      else a.path = undefined;
    }
  }

  /** Ném lựu đạn hoặc bắn tên lửa tới điểm (x, z). Trả về true nếu thực hiện được. */
  fireSecondary(kind: 'grenade' | 'rocket', x: number, z: number): boolean {
    if (this.status !== 'playing' || this.secondaryCooldown > 0) return false;
    const a = this.anchor();
    if (!a) return false;
    const def = SECONDARY[kind];
    if (kind === 'grenade' ? this.grenades <= 0 : this.rockets <= 0) return false;
    const dx = x - a.x;
    const dz = z - a.z;
    const d = Math.hypot(dx, dz) || 0.001;
    this.secondaryCooldown = def.cooldown;
    let dmg = def.damage * this.stats.damageMul;
    if (kind === 'grenade' && this.soldiers.some((s) => s.alive && s.role === 'engineer')) dmg *= ENGINEER_GRENADE_MUL;
    if (kind === 'grenade') {
      this.grenades--;
      this.tally.grenades++;
      const reach = Math.min(d, def.range);
      const tx = a.x + (dx / d) * reach;
      const tz = a.z + (dz / d) * reach;
      this.projectiles.push({
        id: this.nextId++, kind: 'grenade', team: 'player', x: a.x, z: a.z, vx: 0, vz: 0, damage: dmg, aoe: def.radius,
        life: def.flightTime, sx: a.x, sz: a.z, tx, tz, t: 0, dur: def.flightTime,
      });
    } else {
      this.rockets--;
      spawnProjectile(this, 'rocket', 'player', a.x, a.z, facingOf(dx, dz), def.speed, dmg, def.range / def.speed, def.radius);
    }
    this.events.push({ type: 'shot', team: 'player', x: a.x, z: a.z, heavy: true });
    return true;
  }

  /** Đặt hướng di chuyển từ joystick (x sang phải, z xuống dưới màn hình). Độ dài lớn hơn 1 bị cắt về 1. */
  setMoveInput(x: number, z: number): void {
    const len = Math.hypot(x, z);
    if (len < 0.15) {
      this.moveInput = { x: 0, z: 0 };
      return;
    }
    const k = Math.min(1, len) / len;
    this.moveInput = { x: x * k, z: z * k };
    this.moveTarget = null;
    this.boardTarget = null;
  }

  /** Dùng một hộp cứu thương: hồi 60% máu cho cả đội (và 40% cho xe đang lái). */
  useMedkit(): boolean {
    if (this.status !== 'playing' || this.medkits <= 0 || this.medkitCooldown > 0) return false;
    const hurt = this.soldiers.filter((s) => s.alive && s.hp < s.maxHp);
    const veh = this.boarded && this.boarded.hp < this.boarded.maxHp ? this.boarded : null;
    if (hurt.length === 0 && !veh) return false;
    for (const s of hurt) s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.6);
    if (veh) veh.hp = Math.min(veh.maxHp, veh.hp + veh.maxHp * 0.4);
    this.medkits--;
    this.tally.medkits++;
    this.medkitCooldown = 1;
    this.events.push({ type: 'heal' });
    return true;
  }

  /** Tâm của cụm kẻ địch đông nhất trong tầm, hoặc điểm phía trước nếu không thấy địch. */
  strikeTarget(): { x: number; z: number } | null {
    const a = this.anchor();
    if (!a) return null;
    const near = this.enemies.filter((e) => e.alive && !e.cloaked && dist(a.x, a.z, e.x, e.z) <= 17);
    if (near.length === 0) {
      return { x: a.x + Math.sin(a.facing) * 8, z: a.z + Math.cos(a.facing) * 8 };
    }
    let best = near[0];
    let bestScore = -1;
    for (const e of near) {
      const score = near.filter((o) => dist(o.x, o.z, e.x, e.z) <= 4).length + (e.def.behavior === 'boss' ? 2 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return { x: best.x, z: best.z };
  }

  /** Tâm cụm địch gần nhất trong tầm `range` mà đội nhìn thấy, dùng để tự ngắm lựu đạn và tên lửa. */
  autoAimTarget(range: number): { x: number; z: number } | null {
    const a = this.anchor();
    if (!a) return null;
    const visible = this.enemies.filter(
      (e) => e.alive && !e.cloaked && dist(a.x, a.z, e.x, e.z) <= range && !this.blocked(a.x, a.z, e.x, e.z),
    );
    if (visible.length === 0) return null;
    let best = visible[0];
    let bestScore = -Infinity;
    for (const e of visible) {
      const crowd = visible.filter((o) => dist(o.x, o.z, e.x, e.z) <= 3).length;
      const score = crowd * 4 - dist(a.x, a.z, e.x, e.z);
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return { x: best.x, z: best.z };
  }

  /** Gọi pháo kích: 6 quả đạn rơi quanh mục tiêu trong khoảng 1,5 giây. */
  callAirstrike(): boolean {
    if (this.status !== 'playing' || this.specialCooldown > 0) return false;
    const t = this.strikeTarget();
    if (!t) return false;
    this.specialCooldown = this.stats.airstrikeCooldown;
    this.tally.airstrikes++;
    const pattern: Array<[number, number]> = [[0, 0], [2, 1.2], [-2, 1], [1.4, -1.8], [-1.6, -1.6], [0, 2.6]];
    pattern.forEach(([dx, dz], i) => {
      const x = clamp(t.x + dx, -this.level.width / 2, this.level.width / 2);
      const z = clamp(t.z + dz, -this.level.depth / 2, this.level.depth / 2);
      const dur = 0.7 + i * 0.16;
      this.projectiles.push({
        id: this.nextId++, kind: 'strike', team: 'player', x, z, vx: 0, vz: 0, damage: this.stats.airstrikeDamage, aoe: 2.6,
        life: dur, sx: x, sz: z, tx: x, tz: z, t: 0, dur,
      });
    });
    this.events.push({ type: 'strikeCalled', x: t.x, z: t.z });
    return true;
  }

  /** Xuống xe. */
  dismount(): void {
    const v = this.boarded;
    if (!v) return;
    v.occupied = false;
    this.boarded = null;
    this.boardLock = v;
    this.moveTarget = null;
    const alive = this.soldiers.filter((s) => s.alive);
    alive.forEach((s, i) => {
      const ang = v.facing + Math.PI / 2 + (i / Math.max(1, alive.length)) * Math.PI * 2;
      const r = v.radius + 0.9;
      s.hidden = false;
      s.path = undefined;
      s.x = v.x + Math.sin(ang) * r;
      s.z = v.z + Math.cos(ang) * r;
      collide(this, s, false);
    });
    this.events.push({ type: 'dismount' });
  }

  board(v: Vehicle): void {
    v.occupied = true;
    this.boarded = v;
    this.boardTarget = null;
    this.moveTarget = null;
    for (const s of this.soldiers) {
      s.hidden = true;
      s.x = v.x;
      s.z = v.z;
    }
    this.events.push({ type: 'board' });
  }

  // ---------- Vòng cập nhật ----------

  private refreshNav(): void {
    if (!this.navDirty) return;
    this.navDirty = false;
    this.nav.rebuild([...this.obstacles, ...this.buildings.filter((b) => b.alive)]);
  }

  update(dt: number): void {
    if (this.status !== 'playing') return;
    this.time += dt;
    this.pathBudget = PATH_BUDGET;
    this.refreshNav();
    this.secondaryCooldown = Math.max(0, this.secondaryCooldown - dt);
    this.medkitCooldown = Math.max(0, this.medkitCooldown - dt);
    this.specialCooldown = Math.max(0, this.specialCooldown - dt);
    updateWaves(this);
    updateSurvival(this, dt);
    updateTutorial(this);
    updatePlayerMovement(this, dt);
    updateEscort(this, dt);
    updateCoverFlags(this);
    updateEnemies(this, dt);
    updatePlayerCombat(this, dt);
    updateProjectiles(this, dt);
    updatePickups(this);
    updateRescue(this);
    updateReach(this);
    updateDefend(this, dt);
    updateBombs(this, dt);
    this.decay(dt);
    updateOutcome(this);
  }

  private decay(dt: number): void {
    for (const s of this.soldiers) s.hitFlash = Math.max(0, s.hitFlash - dt);
    for (const e of this.enemies) e.hitFlash = Math.max(0, e.hitFlash - dt);
    for (const b of this.buildings) b.hitFlash = Math.max(0, b.hitFlash - dt);
    for (const v of this.vehicles) v.hitFlash = Math.max(0, v.hitFlash - dt);
    for (const o of this.obstacles) if (o.hitFlash) o.hitFlash = Math.max(0, o.hitFlash - dt);
    if (this.escort) this.escort.hitFlash = Math.max(0, this.escort.hitFlash - dt);
  }

  // ---------- Sát thương (dùng trực tiếp trong test và hiệu ứng) ----------

  hurtEnemy(e: Enemy, dmg: number): void {
    hurtEnemy(this, e, dmg);
  }

  hurtBuilding(b: Building, dmg: number): void {
    hurtBuilding(this, b, dmg);
  }

  hurtPlayerUnit(u: Mover, dmg: number): void {
    hurtPlayerUnit(this, u, dmg);
  }

  explode(x: number, z: number, radius: number, damage: number, team: 'player' | 'enemy' | 'all'): void {
    explode(this, x, z, radius, damage, team);
  }

  // ---------- Mục tiêu và kết quả ----------

  objectives(): ObjectiveStatus[] {
    return objectives(this);
  }

  result(): Result {
    return result(this);
  }

  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}
