/** Các bộ đếm trọn đời dùng cho thành tích. */
export type TotalKey =
  | 'kills' | 'dogs' | 'vehicles' | 'bosses' | 'airstrikes' | 'barrels' | 'rescued' | 'wins' | 'flawless'
  | 'bombs' | 'threeStarLevels' | 'playerLevel' | 'roster';

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  key: TotalKey;
  target: number;
  /** Phần thưởng kim cương, nhận tự động khi đạt. */
  gems: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'firstBlood', name: 'Phát súng đầu tiên', desc: 'Hạ 1 kẻ địch', key: 'kills', target: 1, gems: 1 },
  { id: 'kills100', name: 'Xạ thủ', desc: 'Hạ 100 kẻ địch', key: 'kills', target: 100, gems: 3 },
  { id: 'kills500', name: 'Chiến binh', desc: 'Hạ 500 kẻ địch', key: 'kills', target: 500, gems: 8 },
  { id: 'kills2000', name: 'Huyền thoại', desc: 'Hạ 2000 kẻ địch', key: 'kills', target: 2000, gems: 20 },
  { id: 'win1', name: 'Nhiệm vụ đầu tiên', desc: 'Hoàn thành 1 nhiệm vụ', key: 'wins', target: 1, gems: 2 },
  { id: 'win10', name: 'Lính lão luyện', desc: 'Hoàn thành 10 nhiệm vụ', key: 'wins', target: 10, gems: 5 },
  { id: 'win30', name: 'Chỉ huy dày dạn', desc: 'Hoàn thành 30 nhiệm vụ', key: 'wins', target: 30, gems: 12 },
  { id: 'stars5', name: 'Hoàn hảo', desc: 'Đạt 3 sao ở 5 màn', key: 'threeStarLevels', target: 5, gems: 6 },
  { id: 'stars10', name: 'Bậc thầy chiến trường', desc: 'Đạt 3 sao ở 10 màn', key: 'threeStarLevels', target: 10, gems: 15 },
  { id: 'boss1', name: 'Hạ bệ', desc: 'Hạ gục 1 boss', key: 'bosses', target: 1, gems: 3 },
  { id: 'boss5', name: 'Thợ săn boss', desc: 'Hạ gục 5 boss', key: 'bosses', target: 5, gems: 10 },
  { id: 'air10', name: 'Gọi pháo', desc: 'Dùng pháo kích 10 lần', key: 'airstrikes', target: 10, gems: 3 },
  { id: 'air50', name: 'Mưa pháo', desc: 'Dùng pháo kích 50 lần', key: 'airstrikes', target: 50, gems: 8 },
  { id: 'barrels25', name: 'Pháo hoa', desc: 'Làm nổ 25 thùng phuy', key: 'barrels', target: 25, gems: 4 },
  { id: 'vehicles10', name: 'Diệt tăng', desc: 'Phá hủy 10 xe địch', key: 'vehicles', target: 10, gems: 6 },
  { id: 'dogs30', name: 'Không sợ chó', desc: 'Hạ 30 chó nghiệp vụ', key: 'dogs', target: 30, gems: 4 },
  { id: 'rescue10', name: 'Người hùng', desc: 'Giải cứu 10 tù binh', key: 'rescued', target: 10, gems: 5 },
  { id: 'bombs10', name: 'Chuyên gia chất nổ', desc: 'Cho nổ 10 quả bom', key: 'bombs', target: 10, gems: 5 },
  { id: 'flawless5', name: 'Không ai bị bỏ lại', desc: 'Thắng 5 nhiệm vụ mà không mất lính nào', key: 'flawless', target: 5, gems: 8 },
  { id: 'level10', name: 'Sĩ quan', desc: 'Đạt cấp 10', key: 'playerLevel', target: 10, gems: 6 },
  { id: 'level20', name: 'Tướng quân', desc: 'Đạt cấp 20', key: 'playerLevel', target: 20, gems: 15 },
  { id: 'roster6', name: 'Đại đội', desc: 'Có 6 lính trong doanh trại', key: 'roster', target: 6, gems: 5 },
];
