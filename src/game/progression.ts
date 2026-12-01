/** Cấp độ tối đa của người chơi. */
export const MAX_LEVEL = 30;

/** Kinh nghiệm cần để đi từ cấp `level` lên cấp tiếp theo. */
export function xpForLevel(level: number): number {
  return 100 + 60 * (level - 1);
}

/** Tính cấp độ từ tổng kinh nghiệm. */
export function levelFromXp(totalXp: number): { level: number; into: number; need: number } {
  let level = 1;
  let rest = Math.max(0, Math.floor(totalXp));
  while (level < MAX_LEVEL && rest >= xpForLevel(level)) {
    rest -= xpForLevel(level);
    level++;
  }
  const need = level >= MAX_LEVEL ? 0 : xpForLevel(level);
  return { level, into: level >= MAX_LEVEL ? 0 : rest, need };
}

/** Kinh nghiệm nhận khi hạ một kẻ địch có điểm `score`. */
export const xpForKill = (score: number): number => Math.max(5, Math.round(score / 5));
