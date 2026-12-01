import type { Difficulty } from '../game/world';

export type DifficultyId = 'easy' | 'normal' | 'hard';

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  desc: string;
  mods: Difficulty;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyDef> = {
  easy: {
    id: 'easy', name: 'Dễ', desc: 'Địch yếu và bắn chậm hơn. Thưởng giảm 25%.',
    mods: { enemyDamage: 0.6, enemyDamageTaken: 1.25, enemyFireInterval: 1.25, enemySpeed: 0.9, playerDamageTaken: 1, reward: 0.75 },
  },
  normal: {
    id: 'normal', name: 'Thường', desc: 'Độ khó cân bằng.',
    mods: { enemyDamage: 1, enemyDamageTaken: 1, enemyFireInterval: 1, enemySpeed: 1, playerDamageTaken: 1, reward: 1 },
  },
  hard: {
    id: 'hard', name: 'Khó', desc: 'Địch mạnh và nhanh hơn. Lính chết trong trận phải nghỉ 1 trận. Thưởng tăng 40%.',
    mods: { enemyDamage: 1.35, enemyDamageTaken: 0.85, enemyFireInterval: 0.85, enemySpeed: 1.1, playerDamageTaken: 1, reward: 1.4 },
  },
};

/** Màn huấn luyện: đội gần như bất tử để người mới tập thao tác. */
export const TUTORIAL_MODS: Difficulty = {
  enemyDamage: 0.3, enemyDamageTaken: 1.5, enemyFireInterval: 1.5, enemySpeed: 0.8, playerDamageTaken: 0.2, reward: 1,
};
