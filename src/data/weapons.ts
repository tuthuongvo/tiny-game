export interface WeaponDef {
  id: string;
  name: string;
  damage: number;
  fireInterval: number;
  range: number;
  bulletSpeed: number;
  pellets: number;
  spread: number;
}

export const WEAPONS: Record<string, WeaponDef> = {
  rifle: { id: 'rifle', name: 'Súng trường', damage: 12, fireInterval: 0.3, range: 11, bulletSpeed: 28, pellets: 1, spread: 0.04 },
  smg: { id: 'smg', name: 'Tiểu liên', damage: 7, fireInterval: 0.13, range: 9.5, bulletSpeed: 26, pellets: 1, spread: 0.1 },
  shotgun: { id: 'shotgun', name: 'Súng săn', damage: 8, fireInterval: 0.8, range: 7, bulletSpeed: 24, pellets: 5, spread: 0.28 },
  // Hai vũ khí dưới đây chỉ dành cho vai trò xạ thủ và bắn tỉa, không chọn được ở màn chọn nhiệm vụ.
  mg: { id: 'mg', name: 'Súng máy', damage: 6, fireInterval: 0.1, range: 10, bulletSpeed: 26, pellets: 1, spread: 0.13 },
  sniper: { id: 'sniper', name: 'Súng bắn tỉa', damage: 48, fireInterval: 1.5, range: 17, bulletSpeed: 45, pellets: 1, spread: 0.01 },
};

export interface SecondaryDef {
  id: 'grenade' | 'rocket';
  name: string;
  damage: number;
  radius: number;
  range: number;
  cooldown: number;
  flightTime: number;
  speed: number;
}

export const SECONDARY: Record<'grenade' | 'rocket', SecondaryDef> = {
  grenade: { id: 'grenade', name: 'Lựu đạn', damage: 75, radius: 3.2, range: 14, cooldown: 1.2, flightTime: 0.75, speed: 0 },
  rocket: { id: 'rocket', name: 'Tên lửa', damage: 140, radius: 2.7, range: 20, cooldown: 2, flightTime: 0, speed: 20 },
};
