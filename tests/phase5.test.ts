import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../src/data/difficulty';
import { validateLevel } from '../src/data/levels';
import { computePlayerStats } from '../src/game/stats';
import { TUTORIAL_LEVEL, TUTORIAL_STEPS, tutorialInfo } from '../src/game/systems/tutorial';
import { World } from '../src/game/world';
import { Haptics } from '../src/services/haptics';
import { defaultSave, migrate } from '../src/services/save';
import { makeLevel } from './helpers';

const stats = computePlayerStats({ squad: 2 }, 'rifle');
const step = (w: World, s: number) => {
  for (let i = 0; i < Math.round(s * 60) && w.status === 'playing'; i++) w.update(1 / 60);
};

describe('độ khó', () => {
  const duel = (id: keyof typeof DIFFICULTIES) => {
    const w = new World(makeLevel({ enemies: [{ type: 'turret', x: 0, z: 20 }, { type: 'rifleman', x: 0, z: -38 }] }), stats, {
      seed: 4, difficulty: DIFFICULTIES[id].mods,
    });
    w.soldiers.forEach((s) => (s.cooldown = 999));
    w.soldiers.splice(1);
    w.soldiers[0].hp = w.soldiers[0].maxHp = 1e6;
    step(w, 6);
    return w.soldiers[0].maxHp - w.soldiers[0].hp;
  };

  it('Khó gây nhiều sát thương hơn Thường, Thường hơn Dễ', () => {
    const easy = duel('easy');
    const normal = duel('normal');
    const hard = duel('hard');
    expect(easy).toBeLessThan(normal);
    expect(hard).toBeGreaterThan(normal);
  });

  it('địch dễ chết hơn ở Dễ và trâu hơn ở Khó', () => {
    const hpLeft = (id: keyof typeof DIFFICULTIES) => {
      const w = new World(makeLevel({ enemies: [{ type: 'armored', x: 0, z: 0 }] }), stats, { difficulty: DIFFICULTIES[id].mods });
      w.hurtEnemy(w.enemies[0], 50);
      return w.enemies[0].hp;
    };
    expect(hpLeft('easy')).toBeLessThan(hpLeft('normal'));
    expect(hpLeft('hard')).toBeGreaterThan(hpLeft('normal'));
  });

  it('điểm nhân theo hệ số thưởng', () => {
    const score = (id: keyof typeof DIFFICULTIES) => {
      const w = new World(makeLevel({ enemies: [{ type: 'rifleman', x: 0, z: -38 }] }), stats, { difficulty: DIFFICULTIES[id].mods });
      w.killScore = 1000;
      return w.result().score;
    };
    expect(score('hard')).toBe(Math.round(score('normal') * 1.4));
  });
});

describe('màn huấn luyện', () => {
  it('dữ liệu hợp lệ', () => {
    expect(validateLevel(TUTORIAL_LEVEL)).toEqual([]);
  });

  it('đi qua đủ các bước theo đúng thao tác rồi thắng', () => {
    const w = new World(TUTORIAL_LEVEL, stats, { seed: 2 });
    const go = (x: number, z: number, s: number) => {
      w.setMoveTarget(x, z);
      step(w, s);
    };
    const killTargets = () => {
      for (const id of w.tutorial!.targets) {
        const e = w.enemies.find((x) => x.id === id);
        if (e?.alive) w.hurtEnemy(e, 1e6);
      }
    };
    expect(tutorialInfo(w)?.step.id).toBe('move');
    go(0, 16, 4);
    expect(tutorialInfo(w)?.step.id).toBe('shoot');
    // Bước bắn sinh ra 2 lính địch (lính có thể đã tự bắn hạ bớt).
    expect(w.tutorial!.targets).toHaveLength(2);
    killTargets();
    step(w, 0.1);
    expect(tutorialInfo(w)?.step.id).toBe('grenade');
    // Hạ địch mà chưa ném lựu đạn thì chưa qua bước.
    killTargets();
    step(w, 0.1);
    expect(tutorialInfo(w)?.step.id).toBe('grenade');
    expect(w.fireSecondary('grenade', 0, 0)).toBe(true);
    step(w, 1.5);
    expect(tutorialInfo(w)?.step.id).toBe('airstrike');
    expect(w.callAirstrike()).toBe(true);
    step(w, 0.1);
    killTargets();
    step(w, 0.1);
    expect(tutorialInfo(w)?.step.id).toBe('medkit');
    expect(w.soldiers[0].hp).toBeLessThan(w.soldiers[0].maxHp);
    expect(w.useMedkit()).toBe(true);
    step(w, 0.1);
    expect(tutorialInfo(w)?.step.id).toBe('board');
    go(8, -22, 15);
    expect(w.boarded).not.toBeNull();
    expect(tutorialInfo(w)?.step.id).toBe('drive');
    go(-6, -30, 6);
    expect(w.status).toBe('won');
    expect(w.objectives()[0]).toMatchObject({ done: true, current: TUTORIAL_STEPS.length });
  });

  it('đội gần như bất tử trước địch huấn luyện', () => {
    const w = new World(TUTORIAL_LEVEL, stats, { seed: 2 });
    w.setMoveTarget(0, 16);
    step(w, 4);
    step(w, 6);
    expect(w.soldiers.every((s) => s.alive)).toBe(true);
  });
});

describe('rung', () => {
  const near = () => true;

  it('rung khi nổ gần, không rung khi nổ xa', () => {
    expect(Haptics.durationFor({ type: 'explosion', x: 0, z: 0, radius: 3 }, near, false)).toBeGreaterThan(0);
    expect(Haptics.durationFor({ type: 'explosion', x: 0, z: 0, radius: 3 }, () => false, false)).toBe(0);
    expect(Haptics.durationFor({ type: 'shot', team: 'player', x: 0, z: 0, heavy: false }, near, false)).toBe(0);
  });

  it('rung nhẹ khi trúng đạn có giới hạn tần suất, tắt được', () => {
    const calls: number[] = [];
    let now = 0;
    const h = new Haptics((p) => (calls.push(p as number), true), () => now);
    const hit = [{ type: 'hit' as const, x: 0, z: 0 }];
    h.play(hit, near, () => true);
    now = 50;
    h.play(hit, near, () => true);
    now = 300;
    h.play(hit, near, () => true);
    expect(calls).toHaveLength(2);
    h.enabled = false;
    h.play([{ type: 'explosion', x: 0, z: 0, radius: 3 }], near, () => true);
    expect(calls).toHaveLength(2);
  });

  it('không lỗi khi thiết bị không hỗ trợ rung', () => {
    const h = new Haptics(null);
    expect(h.supported).toBe(false);
    expect(h.play([{ type: 'lose' }], near, () => false)).toBe(0);
  });
});

describe('cài đặt mới', () => {
  it('mặc định bật rung, tắt bố cục tay trái, chưa huấn luyện', () => {
    const d = defaultSave();
    expect(d.settings).toMatchObject({ vibration: true, leftHanded: false });
    expect(d.tutorialDone).toBe(false);
  });

  it('người chơi cũ đã qua màn 1 không bị bắt huấn luyện', () => {
    expect(migrate({ unlockedLevels: 3 }).tutorialDone).toBe(true);
    expect(migrate({ unlockedLevels: 1 }).tutorialDone).toBe(false);
    expect(migrate({ settings: { vibration: false, leftHanded: true } }).settings).toMatchObject({ vibration: false, leftHanded: true });
  });
});
