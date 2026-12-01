import { WEAPONS } from '../data/weapons';
import type { SkillLevels } from '../data/skills';

export interface PlayerStats {
  maxHp: number;
  speed: number;
  damageMul: number;
  fireRateMul: number;
  grenadeCap: number;
  rocketCap: number;
  medkitCap: number;
  weaponId: string;
  vehicleHpMul: number;
  /** Thời gian hồi (giây) của pháo kích. */
  airstrikeCooldown: number;
  /** Sát thương mỗi quả đạn pháo kích. */
  airstrikeDamage: number;
}

/** Danh sách vũ khí đã mở khóa. */
export function availableWeapons(skills: SkillLevels): string[] {
  const list = ['rifle'];
  if ((skills.smg ?? 0) > 0) list.push('smg');
  if ((skills.shotgun ?? 0) > 0) list.push('shotgun');
  return list;
}

/** Tính chỉ số từ kỹ năng, vũ khí đang chọn và cấp độ người chơi (mỗi cấp trên 1 cho +2% máu và sát thương). */
export function computePlayerStats(skills: SkillLevels, weaponId: string, playerLevel = 1): PlayerStats {
  const lv = (id: string) => skills[id] ?? 0;
  const owned = availableWeapons(skills);
  const rockets = lv('rockets');
  const levelMul = 1 + 0.02 * (Math.max(1, playerLevel) - 1);
  const elite = 1 + 0.08 * lv('elite');
  return {
    maxHp: Math.round(100 * (1 + 0.15 * lv('health')) * levelMul * elite),
    speed: 5 * (1 + 0.06 * lv('speed')),
    damageMul: (1 + 0.12 * lv('damage')) * levelMul * elite,
    fireRateMul: 1 + 0.08 * lv('fireRate'),
    grenadeCap: 2 + lv('grenades'),
    rocketCap: rockets > 0 ? rockets + 1 : 0,
    medkitCap: 2 + lv('medkit'),
    weaponId: owned.includes(weaponId) && WEAPONS[weaponId] ? weaponId : 'rifle',
    vehicleHpMul: 1 + 0.2 * lv('armor'),
    airstrikeCooldown: 24 * Math.pow(0.85, lv('airstrike')),
    airstrikeDamage: 90 * (1 + 0.25 * lv('airstrike')),
  };
}
