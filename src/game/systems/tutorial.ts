import { dist } from '../../core/math';
import { defineLevel, wall } from '../../data/levels';
import type { LevelData } from '../../data/levels';
import type { World } from '../world';
import { collide } from './movement';

export type TutorialStepId = 'move' | 'shoot' | 'grenade' | 'airstrike' | 'medkit' | 'board' | 'drive';

export interface TutorialStep {
  id: TutorialStepId;
  text: string;
  /** Vòng sáng chỉ chỗ cần đi tới (nếu có). */
  marker?: { x: number; z: number; r: number };
  /** Kẻ địch xuất hiện khi bắt đầu bước này. */
  spawn?: Array<{ type: string; x: number; z: number }>;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  { id: 'move', text: 'Kéo joystick (hoặc dùng phím WASD) để đi tới vòng sáng phía trước.', marker: { x: 0, z: 16, r: 2.5 } },
  {
    id: 'shoot', text: 'Lính tự động bắn kẻ địch trong tầm. Tiến lên và hạ 2 lính địch.',
    spawn: [{ type: 'rifleman', x: -4, z: 4 }, { type: 'rifleman', x: 4, z: 4 }],
  },
  {
    id: 'grenade', text: 'Bấm nút Lựu đạn (phím G) để ném vào cụm địch đứng sát nhau.',
    spawn: [{ type: 'rifleman', x: -1, z: -8 }, { type: 'rifleman', x: 1, z: -8 }, { type: 'rifleman', x: 0, z: -9.5 }],
  },
  {
    id: 'airstrike', text: 'Bấm nút Pháo kích lớn ở góc phải (phím Space) để gọi pháo xuống cụm địch.',
    spawn: [{ type: 'armored', x: -2, z: -16 }, { type: 'armored', x: 2, z: -16 }, { type: 'rifleman', x: 0, z: -18 }],
  },
  { id: 'medkit', text: 'Đội bị thương. Bấm nút Cứu thương (phím H) để hồi máu cho cả đội.' },
  { id: 'board', text: 'Đi vào xe jeep để lên xe.', marker: { x: 8, z: -22, r: 2 } },
  { id: 'drive', text: 'Lái xe tới vòng sáng. Muốn xuống xe thì bấm nút Xuống xe (phím E).', marker: { x: -6, z: -30, r: 3 } },
];

export const TUTORIAL_LEVEL: LevelData = defineLevel({
  id: 'tutorial',
  name: 'Huấn luyện',
  briefing: 'Làm quen với cách điều khiển đội.',
  theme: { ground: 0xdcc08a, grass: 0x6f9a3c, fog: 0xbfd8c8, accent: 0xd9c27a, sun: 0xfff0d0, sunPower: 2.8, sky: 0xd8ecff },
  width: 36, depth: 72, start: { x: 0, z: 30 },
  objectives: ['tutorial'],
  obstacles: [wall(-10, 10, 8, 'h'), wall(10, 10, 8, 'h'), wall(-12, -4, 6, 'v'), wall(12, -4, 6, 'v')],
  enemies: [],
  buildings: [], prisoners: [], pickups: [],
  vehicles: [{ type: 'jeep', x: 8, z: -22 }],
  squad: 1, parTime: 0, reward: 100, trees: { seed: 7, count: 10 },
});

export interface TutorialState {
  step: number;
  /** Id của kẻ địch xuất hiện ở bước hiện tại. */
  targets: number[];
  started: boolean;
}

function startStep(w: World): void {
  const t = w.tutorial!;
  const step = TUTORIAL_STEPS[t.step];
  t.started = true;
  t.targets = [];
  if (!step) return;
  for (const s of step.spawn ?? []) {
    const e = w.spawnEnemy(s.type, s.x, s.z, true);
    collide(w, e, false);
    t.targets.push(e.id);
  }
  if (step.id === 'airstrike') w.specialCooldown = 0;
  if (step.id === 'grenade') w.grenades = Math.max(w.grenades, 2);
  if (step.id === 'medkit') {
    w.medkits = Math.max(w.medkits, 1);
    for (const s of w.soldiers) if (s.alive) s.hp = Math.min(s.hp, s.maxHp * 0.45);
  }
}

function stepDone(w: World): boolean {
  const t = w.tutorial!;
  const step = TUTORIAL_STEPS[t.step];
  const targetsDead = t.targets.every((id) => !w.enemies.find((e) => e.id === id)?.alive);
  const a = w.anchor();
  const at = (m?: { x: number; z: number; r: number }) => !!a && !!m && dist(a.x, a.z, m.x, m.z) <= m.r;
  switch (step.id) {
    case 'move': return at(step.marker);
    case 'shoot': return targetsDead;
    case 'grenade': return w.tally.grenades > 0 && targetsDead;
    case 'airstrike': return w.tally.airstrikes > 0 && targetsDead;
    case 'medkit': return w.tally.medkits > 0;
    case 'board': return w.boarded !== null;
    case 'drive': return at(step.marker);
  }
}

export function updateTutorial(w: World): void {
  const t = w.tutorial;
  if (!t || t.step >= TUTORIAL_STEPS.length) return;
  if (!t.started) startStep(w);
  if (!stepDone(w)) return;
  t.step++;
  t.started = false;
  w.events.push({ type: 'tutorialStep', step: t.step });
  if (t.step < TUTORIAL_STEPS.length) startStep(w);
}

/** Bước đang làm và vòng sáng cần đi tới (để HUD và renderer hiển thị). */
export function tutorialInfo(w: World): { step: TutorialStep; index: number; marker: TutorialStep['marker'] } | null {
  const t = w.tutorial;
  if (!t || t.step >= TUTORIAL_STEPS.length) return null;
  const step = TUTORIAL_STEPS[t.step];
  // Bước lên xe: vòng sáng đi theo chiếc xe.
  const jeep = step.id === 'board' ? w.vehicles.find((v) => v.alive && !v.occupied) : undefined;
  const marker = jeep ? { x: jeep.x, z: jeep.z, r: 2 } : step.marker;
  return { step, index: t.step, marker };
}
