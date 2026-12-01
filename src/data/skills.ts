export type Currency = 'coin' | 'gem';

export interface SkillDef {
  id: string;
  name: string;
  desc: string;
  maxLevel: number;
  baseCost: number;
  currency: Currency;
  requires?: { id: string; level: number };
}

export const SKILLS: SkillDef[] = [
  { id: 'damage', name: 'Hỏa lực', desc: '+12% sát thương súng mỗi cấp', maxLevel: 5, baseCost: 80, currency: 'coin' },
  { id: 'health', name: 'Thể lực', desc: '+15% máu lính mỗi cấp', maxLevel: 5, baseCost: 70, currency: 'coin' },
  { id: 'speed', name: 'Nhanh nhẹn', desc: '+6% tốc độ chạy mỗi cấp', maxLevel: 3, baseCost: 60, currency: 'coin' },
  { id: 'fireRate', name: 'Tốc độ bắn', desc: '+8% tốc độ bắn mỗi cấp', maxLevel: 4, baseCost: 90, currency: 'coin' },
  { id: 'grenades', name: 'Kho lựu đạn', desc: '+1 lựu đạn tối đa mỗi cấp', maxLevel: 4, baseCost: 60, currency: 'coin' },
  { id: 'rockets', name: 'Tên lửa', desc: 'Mở khóa tên lửa, +1 tên lửa tối đa mỗi cấp', maxLevel: 3, baseCost: 200, currency: 'coin', requires: { id: 'grenades', level: 2 } },
  { id: 'smg', name: 'Tiểu liên', desc: 'Mở khóa tiểu liên bắn nhanh', maxLevel: 1, baseCost: 220, currency: 'coin', requires: { id: 'damage', level: 2 } },
  { id: 'shotgun', name: 'Súng săn', desc: 'Mở khóa súng săn đa viên', maxLevel: 1, baseCost: 220, currency: 'coin', requires: { id: 'fireRate', level: 2 } },
  { id: 'armor', name: 'Giáp xe', desc: '+20% máu xe mỗi cấp', maxLevel: 3, baseCost: 120, currency: 'coin' },
  { id: 'airstrike', name: 'Pháo kích', desc: '-15% thời gian hồi và +25% sát thương pháo kích mỗi cấp', maxLevel: 3, baseCost: 5, currency: 'gem' },
  { id: 'medkit', name: 'Túi cứu thương', desc: '+1 hộp cứu thương mang theo mỗi cấp', maxLevel: 3, baseCost: 4, currency: 'gem' },
  { id: 'elite', name: 'Tinh nhuệ', desc: '+8% máu và sát thương mỗi cấp', maxLevel: 3, baseCost: 8, currency: 'gem' },
];

export const skillById = (id: string): SkillDef | undefined => SKILLS.find((s) => s.id === id);

/** Giá của cấp tiếp theo. Trả về null nếu đã tối đa. */
export function skillCost(def: SkillDef, currentLevel: number): number | null {
  if (currentLevel >= def.maxLevel) return null;
  return def.baseCost * (currentLevel + 1);
}

export type SkillLevels = Record<string, number>;

export interface Wallet {
  coins: number;
  gems: number;
}

export function canBuySkill(
  levels: SkillLevels,
  wallet: Wallet,
  id: string,
): { ok: boolean; reason?: 'unknown' | 'max' | 'locked' | 'coins' | 'gems' } {
  const def = skillById(id);
  if (!def) return { ok: false, reason: 'unknown' };
  const cur = levels[id] ?? 0;
  const cost = skillCost(def, cur);
  if (cost === null) return { ok: false, reason: 'max' };
  if (def.requires && (levels[def.requires.id] ?? 0) < def.requires.level) return { ok: false, reason: 'locked' };
  if (def.currency === 'coin' && wallet.coins < cost) return { ok: false, reason: 'coins' };
  if (def.currency === 'gem' && wallet.gems < cost) return { ok: false, reason: 'gems' };
  return { ok: true };
}
