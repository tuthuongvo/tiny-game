import type { LevelData } from '../src/data/levels';
import { computePlayerStats } from '../src/game/stats';
import { World } from '../src/game/world';

export function makeLevel(patch: Partial<LevelData> = {}): LevelData {
  return {
    id: 't', name: 'Test', briefing: '', theme: { ground: 0, grass: 0, fog: 0, accent: 0, sun: 0, sunPower: 1, sky: 0 },
    width: 40, depth: 80, start: { x: 0, z: 30 }, objectives: ['killAll'],
    // Một kẻ địch ở xa, đứng yên, để mục tiêu "tiêu diệt hết" không thắng ngay từ đầu.
    obstacles: [], enemies: [{ type: 'rifleman', x: 0, z: -38 }], buildings: [], prisoners: [], pickups: [], vehicles: [],
    squad: 2, parTime: 100, reward: 0, ...patch,
  };
}

export function makeWorld(patch: Partial<LevelData> = {}, skills: Record<string, number> = {}): World {
  return new World(makeLevel(patch), computePlayerStats(skills, 'rifle'), 7);
}

export function run(world: World, seconds: number): void {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) world.update(1 / 60);
}
