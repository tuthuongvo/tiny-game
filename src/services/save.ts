import { FREE_OUTFITS, OUTFITS } from '../data/outfits';
import { ROLES } from '../data/roles';
import type { Role } from '../data/roles';
import { SKILLS, canBuySkill, skillById, skillCost } from '../data/skills';
import type { SkillLevels } from '../data/skills';

export const SAVE_VERSION = 5;

/** Kỹ năng "Tuyển thêm lính" đã bỏ (quân số nay do màn quy định): giá từng cấp để hoàn tiền. */
const REMOVED_SQUAD_SKILL_COST = 250;

import type { DifficultyId } from '../data/difficulty';

export type { DifficultyId };

/** Một lính trong doanh trại. */
export interface SoldierRecord {
  id: string;
  name: string;
  role: Role;
  xp: number;
  outfit: string;
  /** Số trận còn phải nghỉ vì bị thương (chỉ xảy ra ở độ khó Khó). */
  injured: number;
}

export interface DailyState {
  /** Ngày (YYYY-MM-DD theo giờ máy) của bộ nhiệm vụ hiện tại. */
  date: string;
  missions: Array<{ id: string; progress: number; claimed: boolean }>;
}
const STORAGE_KEY = 'tiny-game-save';

export interface Settings {
  volume: number;
  muted: boolean;
  quality: 'low' | 'high' | 'ultra';
  /** Rung điện thoại khi nổ hoặc trúng đạn. */
  vibration: boolean;
  /** Đảo bố cục HUD: joystick bên phải, các nút bên trái. */
  leftHanded: boolean;
}

export interface SaveData {
  version: number;
  coins: number;
  gems: number;
  /** Tổng kinh nghiệm tích lũy. */
  xp: number;
  skills: SkillLevels;
  /** Số màn đã mở khóa (màn đầu tiên luôn mở, giá trị tối thiểu là 1). */
  unlockedLevels: number;
  bestScores: Record<string, number>;
  stars: Record<string, number>;
  weapon: string;
  playerName: string;
  settings: Settings;
  roster: SoldierRecord[];
  /** Thứ tự lính ra trận (id). Chỉ những lính đầu tiên vừa số chỗ trong đội được ra trận. */
  squad: string[];
  nextSoldierId: number;
  outfits: string[];
  daily: DailyState;
  login: { lastClaim: string; streak: number };
  /** Bộ đếm trọn đời cho thành tích. */
  totals: Record<string, number>;
  achievements: string[];
  difficulty: DifficultyId;
  /** Đợt Sinh tồn cao nhất đã vượt qua. */
  survivalBest: number;
  /** Ngày gần nhất đã hoàn thành Thử thách hằng ngày (YYYY-MM-DD). */
  dailyChallengeDone: string;
  /** Đã hoàn thành màn huấn luyện chưa. */
  tutorialDone: boolean;
}

/** Đội ban đầu: lính trường, xạ thủ, cứu thương, bắn tỉa. */
export function defaultRoster(): SoldierRecord[] {
  return [
    { id: 's1', name: 'Tùng', role: 'rifleman', xp: 0, outfit: 'desert', injured: 0 },
    { id: 's2', name: 'Hải', role: 'gunner', xp: 0, outfit: 'jungle', injured: 0 },
    { id: 's3', name: 'Lan', role: 'medic', xp: 0, outfit: 'redBeret', injured: 0 },
    { id: 's4', name: 'Minh', role: 'sniper', xp: 0, outfit: 'steel', injured: 0 },
  ];
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    coins: 0,
    gems: 0,
    xp: 0,
    skills: {},
    unlockedLevels: 1,
    bestScores: {},
    stars: {},
    weapon: 'rifle',
    playerName: '',
    settings: { volume: 0.6, muted: false, quality: 'high', vibration: true, leftHanded: false },
    roster: defaultRoster(),
    squad: ['s1', 's2', 's3', 's4'],
    nextSoldierId: 5,
    outfits: [...FREE_OUTFITS],
    daily: { date: '', missions: [] },
    login: { lastClaim: '', streak: 0 },
    totals: {},
    achievements: [],
    difficulty: 'normal',
    survivalBest: 0,
    dailyChallengeDone: '',
    tutorialDone: false,
  };
}

const str = (v: unknown, fallback: string, max = 40): string => (typeof v === 'string' ? v.slice(0, max) : fallback);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function migrateRoster(raw: unknown): SoldierRecord[] {
  if (!Array.isArray(raw)) return defaultRoster();
  const seen = new Set<string>();
  const out: SoldierRecord[] = [];
  for (const r of raw) {
    if (!isObj(r) || typeof r.id !== 'string' || seen.has(r.id)) continue;
    const role = typeof r.role === 'string' && r.role in ROLES ? (r.role as Role) : 'rifleman';
    const outfit = typeof r.outfit === 'string' && OUTFITS.some((o) => o.id === r.outfit) ? r.outfit : 'desert';
    seen.add(r.id);
    out.push({
      id: r.id.slice(0, 12), name: str(r.name, 'Lính', 16) || 'Lính', role, xp: Math.max(0, Math.floor(num(r.xp, 0))),
      outfit, injured: Math.max(0, Math.min(3, Math.floor(num(r.injured, 0)))),
    });
  }
  return out.length > 0 ? out : defaultRoster();
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function numberMap(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (isObj(v)) for (const [k, val] of Object.entries(v)) if (typeof val === 'number' && Number.isFinite(val)) out[k] = val;
  return out;
}

/** Đưa dữ liệu lưu (mọi phiên bản, kể cả hỏng) về dạng hiện tại. */
export function migrate(raw: unknown): SaveData {
  const base = defaultSave();
  if (!isObj(raw)) return base;
  const skills = numberMap(raw.skills);
  // Phiên bản 4 trở về trước có kỹ năng "Tuyển thêm lính" (tối đa 2 cấp, cấp n giá 250 × n): hoàn lại tiền.
  const squadLv = Math.max(0, Math.min(2, Math.floor(skills.squad ?? 0)));
  const refund = REMOVED_SQUAD_SKILL_COST * (squadLv * (squadLv + 1)) / 2;
  for (const s of SKILLS) {
    if (skills[s.id] !== undefined) skills[s.id] = Math.max(0, Math.min(s.maxLevel, Math.floor(skills[s.id])));
  }
  for (const k of Object.keys(skills)) if (!skillById(k)) delete skills[k];
  const settings = isObj(raw.settings) ? raw.settings : {};
  // Phiên bản 1 lưu "unlockedLevel" (chỉ số từ 0). Chuyển thành số lượng màn đã mở.
  const unlocked = raw.unlockedLevels !== undefined ? num(raw.unlockedLevels, 1) : num(raw.unlockedLevel, 0) + 1;
  return {
    version: SAVE_VERSION,
    coins: Math.max(0, Math.floor(num(raw.coins, 0))) + refund,
    // Phiên bản 2 trở về trước chưa có kim cương và kinh nghiệm.
    gems: Math.max(0, Math.floor(num(raw.gems, 0))),
    xp: Math.max(0, Math.floor(num(raw.xp, 0))),
    skills,
    unlockedLevels: Math.max(1, Math.floor(unlocked)),
    bestScores: numberMap(raw.bestScores),
    stars: numberMap(raw.stars),
    weapon: typeof raw.weapon === 'string' ? raw.weapon : 'rifle',
    playerName: typeof raw.playerName === 'string' ? raw.playerName.slice(0, 16) : '',
    settings: {
      volume: Math.max(0, Math.min(1, num(settings.volume, base.settings.volume))),
      muted: settings.muted === true,
      quality: settings.quality === 'low' || settings.quality === 'ultra' ? settings.quality : 'high',
      vibration: settings.vibration !== false,
      leftHanded: settings.leftHanded === true,
    },
    // Phiên bản 3 trở về trước chưa có doanh trại: tạo đội mặc định.
    ...migrateMeta(raw),
  };
}

function migrateMeta(raw: Record<string, unknown>): Pick<
  SaveData, 'roster' | 'squad' | 'nextSoldierId' | 'outfits' | 'daily' | 'login' | 'totals' | 'achievements' | 'difficulty'
  | 'survivalBest' | 'dailyChallengeDone' | 'tutorialDone'
> {
  const roster = migrateRoster(raw.roster);
  const ids = new Set(roster.map((r) => r.id));
  const squadRaw = Array.isArray(raw.squad) ? raw.squad.filter((x): x is string => typeof x === 'string') : [];
  const squad = [...new Set(squadRaw.filter((x) => ids.has(x)))];
  const maxId = Math.max(0, ...roster.map((r) => Number(r.id.replace(/\D/g, '')) || 0));
  const outfits = Array.isArray(raw.outfits) ? raw.outfits.filter((o): o is string => typeof o === 'string' && OUTFITS.some((d) => d.id === o)) : [];
  const daily = isObj(raw.daily) ? raw.daily : {};
  const missions = Array.isArray(daily.missions)
    ? daily.missions.filter(isObj).map((m) => ({
      id: str(m.id, '', 20), progress: Math.max(0, Math.floor(num(m.progress, 0))), claimed: m.claimed === true,
    })).filter((m) => m.id)
    : [];
  const login = isObj(raw.login) ? raw.login : {};
  const lastClaim = typeof login.lastClaim === 'string' && DATE_RE.test(login.lastClaim) ? login.lastClaim : '';
  const diff = raw.difficulty === 'easy' || raw.difficulty === 'hard' ? raw.difficulty : 'normal';
  return {
    roster,
    squad: squad.length > 0 ? squad : roster.slice(0, 4).map((r) => r.id),
    nextSoldierId: Math.max(Math.floor(num(raw.nextSoldierId, 0)), maxId + 1),
    outfits: [...new Set([...FREE_OUTFITS, ...outfits])],
    daily: { date: typeof daily.date === 'string' && DATE_RE.test(daily.date) ? daily.date : '', missions },
    login: { lastClaim, streak: Math.max(0, Math.min(7, Math.floor(num(login.streak, 0)))) },
    totals: numberMap(raw.totals),
    achievements: Array.isArray(raw.achievements) ? [...new Set(raw.achievements.filter((a): a is string => typeof a === 'string'))] : [],
    difficulty: diff,
    survivalBest: Math.max(0, Math.floor(num(raw.survivalBest, 0))),
    dailyChallengeDone: typeof raw.dailyChallengeDone === 'string' && DATE_RE.test(raw.dailyChallengeDone) ? raw.dailyChallengeDone : '',
    // Người chơi cũ đã qua màn 1 thì coi như không cần huấn luyện.
    tutorialDone: raw.tutorialDone === true || num(raw.unlockedLevels, 1) > 1,
  };
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class SaveService {
  data: SaveData;

  constructor(private readonly store: KeyValueStore | null = defaultStore()) {
    this.data = this.load();
  }

  private load(): SaveData {
    if (!this.store) return defaultSave();
    try {
      const text = this.store.getItem(STORAGE_KEY);
      return text ? migrate(JSON.parse(text)) : defaultSave();
    } catch {
      return defaultSave();
    }
  }

  save(): void {
    if (!this.store) return;
    try {
      this.store.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Bộ nhớ đầy hoặc bị chặn: bỏ qua, game vẫn chạy được.
    }
  }

  buySkill(id: string): boolean {
    const check = canBuySkill(this.data.skills, this.data, id);
    if (!check.ok) return false;
    const def = skillById(id)!;
    const cost = skillCost(def, this.data.skills[id] ?? 0)!;
    if (def.currency === 'gem') this.data.gems -= cost;
    else this.data.coins -= cost;
    this.data.skills[id] = (this.data.skills[id] ?? 0) + 1;
    this.save();
    return true;
  }
}

function defaultStore(): KeyValueStore | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}
