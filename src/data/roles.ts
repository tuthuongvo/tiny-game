export type Role = 'rifleman' | 'gunner' | 'sniper' | 'medic' | 'engineer';

export interface RoleDef {
  id: Role;
  name: string;
  desc: string;
  /** Vũ khí cố định của vai trò. `null`: dùng vũ khí người chơi chọn ở màn chọn nhiệm vụ. */
  weapon: string | null;
  hpMul: number;
  speedMul: number;
}

export const ROLES: Record<Role, RoleDef> = {
  rifleman: { id: 'rifleman', name: 'Lính trường', desc: 'Dùng vũ khí bạn chọn', weapon: null, hpMul: 1, speedMul: 1 },
  gunner: { id: 'gunner', name: 'Xạ thủ', desc: 'Súng máy bắn nhanh, máu trâu, chạy hơi chậm', weapon: 'mg', hpMul: 1.15, speedMul: 0.95 },
  sniper: { id: 'sniper', name: 'Bắn tỉa', desc: 'Tầm bắn xa, sát thương lớn, máu ít', weapon: 'sniper', hpMul: 0.85, speedMul: 1 },
  medic: { id: 'medic', name: 'Cứu thương', desc: 'Tự hồi máu cho đồng đội ở gần', weapon: 'smg', hpMul: 1, speedMul: 1.05 },
  engineer: { id: 'engineer', name: 'Công binh', desc: 'Lựu đạn mạnh hơn, +1 lựu đạn, sửa xe đang lái', weapon: 'shotgun', hpMul: 1.05, speedMul: 1 },
};

/** Đội hình mặc định khi chưa có doanh trại: dẫn đầu là lính trường. */
export const DEFAULT_ROLES: Role[] = ['rifleman', 'gunner', 'medic', 'sniper'];

/** Máu hồi mỗi giây cho mỗi đồng đội trong bán kính của lính cứu thương. */
export const MEDIC_HEAL_PER_SEC = 3;
export const MEDIC_RADIUS = 5;
/** Phần trăm máu xe được công binh sửa mỗi giây khi đang lái. */
export const ENGINEER_REPAIR_PER_SEC = 0.03;
export const ENGINEER_GRENADE_MUL = 1.4;
