import { ACHIEVEMENTS } from '../data/achievements';
import type { AchievementDef } from '../data/achievements';
import { DAILY_COUNT, DAILY_POOL, LOGIN_REWARDS } from '../data/dailies';
import type { DailyDef } from '../data/dailies';
import { OUTFITS } from '../data/outfits';
import { createRng } from '../core/rng';
import type { SaveData } from '../services/save';
import { levelFromXp } from './progression';
import type { Result, Tally } from './types';

/** Ngày theo giờ trên máy, dạng YYYY-MM-DD. */
export function dateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Số ngày giữa hai ngày YYYY-MM-DD (b - a). */
export function daysBetween(a: string, b: string): number {
  const ta = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const tb = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((tb - ta) / 86_400_000);
}

const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 17);

/** Chọn `DAILY_COUNT` nhiệm vụ khác nhau cho ngày `date` (cố định theo ngày, mọi máy giống nhau). */
export function pickDailies(date: string): DailyDef[] {
  const rng = createRng(hash(date));
  const pool = [...DAILY_POOL];
  const out: DailyDef[] = [];
  while (out.length < DAILY_COUNT && pool.length > 0) {
    const d = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    // Không chọn hai nhiệm vụ cùng bộ đếm trong một ngày.
    if (out.some((o) => o.key === d.key)) continue;
    out.push(d);
  }
  return out;
}

export const dailyDef = (id: string): DailyDef | undefined => DAILY_POOL.find((d) => d.id === id);

/** Tạo bộ nhiệm vụ mới nếu đã sang ngày khác. */
export function ensureDaily(save: SaveData, date: string): void {
  if (save.daily.date === date && save.daily.missions.length > 0) return;
  save.daily = { date, missions: pickDailies(date).map((d) => ({ id: d.id, progress: 0, claimed: false })) };
}

/** Bộ đếm của một trận theo các khóa dùng cho nhiệm vụ và thành tích. */
export function matchCounters(tally: Tally, result: Result): Record<string, number> {
  return {
    ...tally,
    wins: result.won ? 1 : 0,
    coins: result.coins,
    threeStars: result.won && result.stars === 3 ? 1 : 0,
    flawless: result.won && result.soldiersLost === 0 ? 1 : 0,
  };
}

/** Cập nhật các bộ đếm trạng thái (không cộng dồn theo trận) rồi mở khóa thành tích mới đạt. */
export function refreshAchievements(save: SaveData): AchievementDef[] {
  const t = save.totals;
  t.playerLevel = Math.max(t.playerLevel ?? 0, levelFromXp(save.xp).level);
  t.threeStarLevels = Object.values(save.stars).filter((s) => s >= 3).length;
  t.roster = save.roster.length;
  const unlocked: AchievementDef[] = [];
  for (const a of ACHIEVEMENTS) {
    if (save.achievements.includes(a.id) || (t[a.key] ?? 0) < a.target) continue;
    save.achievements.push(a.id);
    save.gems += a.gems;
    unlocked.push(a);
  }
  return unlocked;
}

/** Ghi nhận một trận: tiến độ nhiệm vụ hằng ngày, bộ đếm trọn đời và thành tích. */
export function recordMatch(
  save: SaveData, tally: Tally, result: Result, date: string,
): { missionsDone: DailyDef[]; achievements: AchievementDef[] } {
  ensureDaily(save, date);
  const c = matchCounters(tally, result);
  const missionsDone: DailyDef[] = [];
  for (const m of save.daily.missions) {
    const def = dailyDef(m.id);
    if (!def || m.claimed || m.progress >= def.target) continue;
    m.progress = Math.min(def.target, m.progress + (c[def.key] ?? 0));
    if (m.progress >= def.target) missionsDone.push(def);
  }
  for (const [k, v] of Object.entries(c)) {
    if (k === 'coins' || k === 'threeStars' || k === 'grenades' || k === 'medkits') continue;
    save.totals[k] = (save.totals[k] ?? 0) + v;
  }
  return { missionsDone, achievements: refreshAchievements(save) };
}

/** Nhận thưởng nhiệm vụ hằng ngày đã hoàn thành. */
export function claimDaily(save: SaveData, index: number): { coins: number; gems: number } | null {
  const m = save.daily.missions[index];
  const def = m && dailyDef(m.id);
  if (!m || !def || m.claimed || m.progress < def.target) return null;
  m.claimed = true;
  save.coins += def.reward.coins;
  save.gems += def.reward.gems;
  return def.reward;
}

/** Trạng thái thưởng đăng nhập hôm nay. `day` là ngày thứ mấy trong chuỗi 7 ngày (1..7). */
export function loginState(save: SaveData, date: string): { canClaim: boolean; day: number; reward: { coins: number; gems: number } } {
  const last = save.login.lastClaim;
  if (last === date) {
    const day = ((save.login.streak - 1) % 7) + 1;
    return { canClaim: false, day, reward: LOGIN_REWARDS[day - 1] };
  }
  // Đăng nhập liên tiếp (hôm qua đã nhận) thì nối chuỗi, bỏ một ngày thì bắt đầu lại.
  const consecutive = last !== '' && daysBetween(last, date) === 1;
  const day = consecutive ? (save.login.streak % 7) + 1 : 1;
  return { canClaim: true, day, reward: LOGIN_REWARDS[day - 1] };
}

export function claimLogin(save: SaveData, date: string): { coins: number; gems: number } | null {
  const st = loginState(save, date);
  if (!st.canClaim) return null;
  save.login = { lastClaim: date, streak: st.day };
  save.coins += st.reward.coins;
  save.gems += st.reward.gems;
  return st.reward;
}

export function buyOutfit(save: SaveData, id: string): boolean {
  const o = OUTFITS.find((x) => x.id === id);
  if (!o || save.outfits.includes(id) || save.gems < o.cost) return false;
  save.gems -= o.cost;
  save.outfits.push(id);
  return true;
}
