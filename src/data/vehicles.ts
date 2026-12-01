export interface VehicleDef {
  id: 'jeep' | 'tank';
  name: string;
  hp: number;
  speed: number;
  radius: number;
  damage: number;
  fireInterval: number;
  range: number;
  bulletSpeed: number;
  /** Bán kính nổ của đạn (0 là đạn thường). */
  aoe: number;
  crush: boolean;
}

export const VEHICLES: Record<'jeep' | 'tank', VehicleDef> = {
  jeep: { id: 'jeep', name: 'Xe jeep', hp: 260, speed: 8, radius: 1.1, damage: 9, fireInterval: 0.12, range: 12, bulletSpeed: 28, aoe: 0, crush: false },
  tank: { id: 'tank', name: 'Xe tăng', hp: 520, speed: 4.8, radius: 1.5, damage: 55, fireInterval: 0.95, range: 14, bulletSpeed: 24, aoe: 2, crush: true },
};
