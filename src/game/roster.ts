import { outfitById, OUTFITS } from '../data/outfits';
import { ROLES } from '../data/roles';
import type { Role } from '../data/roles';
import type { SaveData, SoldierRecord } from '../services/save';
import type { SquadMember } from './types';

export const SOLDIER_MAX_LEVEL = 10;
export const MAX_ROSTER = 12;

const NAMES = [
  'Tùng', 'Hải', 'Lan', 'Minh', 'Long', 'Quân', 'Dũng', 'Sơn', 'Phong', 'Nam', 'Khoa', 'Huy', 'Bảo', 'Lâm', 'Đạt',
  'Tuấn', 'Vũ', 'Hùng', 'Thắng', 'Linh', 'Trang', 'Mai', 'Hoa', 'Thảo', 'Kiên', 'Cường', 'Việt', 'Trung', 'An', 'Ngọc',
];

/** Kinh nghiệm cần để lính đi từ cấp `level` lên cấp tiếp theo. */
export const soldierXpFor = (level: number): number => 80 * level;

export function soldierLevel(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (level < SOLDIER_MAX_LEVEL && rest >= soldierXpFor(level)) {
    rest -= soldierXpFor(level);
    level++;
  }
  return level >= SOLDIER_MAX_LEVEL ? { level, into: 0, need: 0 } : { level, into: rest, need: soldierXpFor(level) };
}

/** Mỗi cấp của lính trên cấp 1 cho thêm 4% máu và 4% sát thương. */
export const soldierBonus = (level: number) => ({ hpMul: 1 + 0.04 * (level - 1), dmgMul: 1 + 0.04 * (level - 1) });

/** Giá tuyển lính mới, tăng dần theo quân số. */
export const recruitCost = (rosterSize: number): number => 150 + 100 * Math.max(0, rosterSize - 4);

export function recruit(save: SaveData, rng: () => number = Math.random): SoldierRecord | 'full' | 'coins' {
  if (save.roster.length >= MAX_ROSTER) return 'full';
  const cost = recruitCost(save.roster.length);
  if (save.coins < cost) return 'coins';
  const used = new Set(save.roster.map((r) => r.name));
  const free = NAMES.filter((n) => !used.has(n));
  const pool = free.length > 0 ? free : NAMES;
  const roles = Object.keys(ROLES) as Role[];
  const record: SoldierRecord = {
    id: `s${save.nextSoldierId++}`,
    name: pool[Math.floor(rng() * pool.length) % pool.length],
    role: roles[Math.floor(rng() * roles.length) % roles.length],
    xp: 0,
    outfit: OUTFITS[Math.floor(rng() * 4) % 4].id,
    injured: 0,
  };
  save.coins -= cost;
  save.roster.push(record);
  save.squad.push(record.id);
  return record;
}

const find = (save: SaveData, id: string) => save.roster.find((r) => r.id === id);

export function setRole(save: SaveData, id: string, role: Role): void {
  const r = find(save, id);
  if (r && role in ROLES) r.role = role;
}

export function setOutfit(save: SaveData, id: string, outfit: string): boolean {
  const r = find(save, id);
  if (!r || !save.outfits.includes(outfit)) return false;
  r.outfit = outfit;
  return true;
}

/** Đưa lính lên đầu hàng chờ ra trận, hoặc xuống cuối nếu đã ở trong `slots` vị trí đầu. */
export function toggleDeploy(save: SaveData, id: string, slots: number): void {
  if (!find(save, id)) return;
  const order = save.squad.filter((x) => x !== id);
  const idx = save.squad.indexOf(id);
  if (idx >= 0 && idx < slots) order.push(id);
  else order.splice(Math.min(slots - 1, order.length), 0, id);
  save.squad = order;
}

/** Danh sách lính sẽ ra trận: theo thứ tự `squad`, bỏ lính đang bị thương, tối đa `slots` người. */
export function deployedRecords(save: SaveData, slots: number): SoldierRecord[] {
  const order = [...save.squad, ...save.roster.map((r) => r.id).filter((id) => !save.squad.includes(id))];
  const out: SoldierRecord[] = [];
  for (const id of order) {
    const r = find(save, id);
    if (r && r.injured === 0 && !out.includes(r)) out.push(r);
    if (out.length >= slots) break;
  }
  return out;
}

export function toSquadMember(r: SoldierRecord): SquadMember {
  const o = outfitById(r.outfit);
  const b = soldierBonus(soldierLevel(r.xp).level);
  return { role: r.role, name: r.name, tint: o.color, headgear: o.headgear, hpMul: b.hpMul, dmgMul: b.dmgMul, recordId: r.id };
}

/**
 * Cập nhật doanh trại sau trận: lính ra trận còn sống được cộng kinh nghiệm.
 * Ở độ khó Khó, lính chết trong trận bị thương và nghỉ 1 trận. Lính đang nghỉ thì hồi phục dần.
 */
export function applyMatchToRoster(
  save: SaveData, deployed: Array<{ recordId: string; alive: boolean }>, xp: number, hard: boolean,
): Array<{ name: string; level: number }> {
  const levelUps: Array<{ name: string; level: number }> = [];
  const deployedIds = new Set(deployed.map((d) => d.recordId));
  for (const r of save.roster) {
    if (!deployedIds.has(r.id) && r.injured > 0) r.injured--;
  }
  for (const d of deployed) {
    const r = find(save, d.recordId);
    if (!r) continue;
    if (d.alive) {
      const before = soldierLevel(r.xp).level;
      r.xp += Math.max(0, Math.floor(xp));
      const after = soldierLevel(r.xp).level;
      if (after > before) levelUps.push({ name: r.name, level: after });
    } else if (hard) {
      r.injured = 1;
    }
  }
  return levelUps;
}
