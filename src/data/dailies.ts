import type { TotalKey } from './achievements';

/** Mẫu nhiệm vụ hằng ngày: đếm theo một bộ đếm của trận đấu. */
export interface DailyDef {
  id: string;
  /** Chuỗi mô tả, `{n}` được thay bằng mục tiêu. */
  text: string;
  key: Exclude<TotalKey, 'threeStarLevels' | 'playerLevel' | 'roster'> | 'coins' | 'threeStars';
  target: number;
  reward: { coins: number; gems: number };
}

export const DAILY_POOL: DailyDef[] = [
  { id: 'kills40', text: 'Hạ {n} kẻ địch', key: 'kills', target: 40, reward: { coins: 120, gems: 0 } },
  { id: 'kills80', text: 'Hạ {n} kẻ địch', key: 'kills', target: 80, reward: { coins: 200, gems: 1 } },
  { id: 'wins2', text: 'Hoàn thành {n} nhiệm vụ', key: 'wins', target: 2, reward: { coins: 150, gems: 1 } },
  { id: 'air3', text: 'Dùng pháo kích {n} lần', key: 'airstrikes', target: 3, reward: { coins: 100, gems: 0 } },
  { id: 'barrels5', text: 'Làm nổ {n} thùng phuy', key: 'barrels', target: 5, reward: { coins: 100, gems: 0 } },
  { id: 'vehicles2', text: 'Phá hủy {n} xe địch', key: 'vehicles', target: 2, reward: { coins: 150, gems: 1 } },
  { id: 'dogs6', text: 'Hạ {n} chó nghiệp vụ', key: 'dogs', target: 6, reward: { coins: 100, gems: 0 } },
  { id: 'coins150', text: 'Nhặt {n} tiền trong trận', key: 'coins', target: 150, reward: { coins: 80, gems: 1 } },
  { id: 'stars1', text: 'Đạt 3 sao {n} lần', key: 'threeStars', target: 1, reward: { coins: 150, gems: 2 } },
  { id: 'flawless1', text: 'Thắng {n} trận không mất lính', key: 'flawless', target: 1, reward: { coins: 150, gems: 1 } },
];

/** Số nhiệm vụ mỗi ngày. */
export const DAILY_COUNT = 3;

/** Phần thưởng đăng nhập theo chuỗi 7 ngày. Ngày thứ 8 quay lại ngày 1. */
export const LOGIN_REWARDS: Array<{ coins: number; gems: number }> = [
  { coins: 50, gems: 0 }, { coins: 80, gems: 0 }, { coins: 0, gems: 2 }, { coins: 120, gems: 0 },
  { coins: 0, gems: 3 }, { coins: 200, gems: 0 }, { coins: 100, gems: 10 },
];
