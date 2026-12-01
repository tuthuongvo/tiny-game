import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { SURVIVAL_LEVEL } from '../src/data/levels';
import { computePlayerStats } from '../src/game/stats';
import { FIRST_BREAK, WAVE_BREAK, hpMulForWave, waveComposition } from '../src/game/systems/survival';
import { World } from '../src/game/world';
import { LocalLeaderboard, sanitizeEntry } from '../src/services/leaderboard';
import { defaultSave, migrate } from '../src/services/save';

const stats = computePlayerStats({ squad: 2 }, 'rifle');
const newWorld = () => new World(SURVIVAL_LEVEL, stats, 9);
const step = (w: World, s: number) => {
  for (let i = 0; i < Math.round(s * 60) && w.status === 'playing'; i++) w.update(1 / 60);
};
const killAll = (w: World) => {
  for (const e of [...w.enemies]) if (e.alive) w.hurtEnemy(e, 1e9);
};

describe('thành phần các đợt Sinh tồn', () => {
  it('số lính tăng dần và có giới hạn', () => {
    const rng = createRng(1);
    const n = (wave: number) => {
      const c = waveComposition(wave, rng);
      return c.foot.length + c.truck.length;
    };
    expect(n(1)).toBe(5);
    expect(n(5)).toBeGreaterThan(n(1));
    expect(n(40)).toBe(28);
  });

  it('địch mạnh xuất hiện dần: chỉ bộ binh ở đợt 1, có xe ở đợt 7, boss ở đợt 10', () => {
    const rng = createRng(2);
    const w1 = waveComposition(1, rng);
    expect(new Set(w1.foot)).toEqual(new Set(['rifleman']));
    expect(w1.heavy).toEqual([]);
    expect(waveComposition(7, rng).heavy).toContain('enemyJeep');
    expect(waveComposition(10, rng).heavy).toContain('commander');
    expect(waveComposition(20, rng).heavy).toContain('warlord');
    expect(waveComposition(5, rng).truck.length).toBe(4);
  });

  it('máu địch tăng theo đợt', () => {
    expect(hpMulForWave(1)).toBe(1);
    expect(hpMulForWave(11)).toBeCloseTo(1.7);
  });
});

describe('trận Sinh tồn', () => {
  it('nghỉ ngắn rồi bắt đầu đợt 1', () => {
    const w = newWorld();
    expect(w.survival).toMatchObject({ wave: 0, phase: 'break' });
    step(w, FIRST_BREAK + 0.1);
    expect(w.survival).toMatchObject({ wave: 1, phase: 'fight' });
    expect(w.enemies.filter((e) => e.alive)).toHaveLength(5);
    expect(w.drainEvents().some((e) => e.type === 'survivalWave')).toBe(true);
  });

  it('hạ hết địch thì sang khoảng nghỉ, rơi vật phẩm, rồi tới đợt sau mạnh hơn', () => {
    const w = newWorld();
    step(w, FIRST_BREAK + 0.1);
    killAll(w);
    step(w, 0.1);
    expect(w.survival).toMatchObject({ phase: 'break', cleared: 1 });
    expect(w.pickups.some((p) => p.kind === 'health')).toBe(true);
    step(w, WAVE_BREAK + 0.1);
    expect(w.survival!.wave).toBe(2);
    const e = w.enemies.find((x) => x.alive && x.type === 'rifleman')!;
    expect(e.maxHp).toBeCloseTo(30 * hpMulForWave(2));
  });

  it('không bao giờ thắng, kết thúc khi cả đội chết, điểm tính theo số đợt', () => {
    const w = newWorld();
    for (let wave = 0; wave < 3; wave++) {
      step(w, WAVE_BREAK + 0.2);
      killAll(w);
      step(w, 0.1);
    }
    expect(w.survival!.cleared).toBe(3);
    expect(w.status).toBe('playing');
    for (const s of [...w.soldiers]) w.hurtPlayerUnit(s, 1e9);
    step(w, 0.1);
    expect(w.status).toBe('lost');
    const r = w.result();
    expect(r.won).toBe(false);
    expect(r.score).toBeGreaterThanOrEqual(900);
    expect(r.xp).toBe(w.xpGained);
  });

  it('địch xuất hiện ở mép bản đồ, xa đội', () => {
    const w = newWorld();
    step(w, FIRST_BREAK + 0.05);
    const a = w.anchor()!;
    for (const e of w.enemies.filter((x) => x.alive)) {
      expect(Math.hypot(e.x - a.x, e.z - a.z)).toBeGreaterThan(10);
    }
  });

  it('mô phỏng 3 phút với đội bất tử không lỗi và qua được nhiều đợt', () => {
    const w = newWorld();
    w.soldiers.forEach((s) => (s.hp = s.maxHp = 1e9));
    step(w, 180);
    expect(w.status).toBe('playing');
    expect(w.survival!.cleared).toBeGreaterThanOrEqual(3);
  });
});

describe('bảng xếp hạng Sinh tồn', () => {
  function memoryStore() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  }

  it('chấp nhận mã sinh tồn, từ chối mã lạ', () => {
    expect(sanitizeEntry({ name: 'An', score: 5, levelId: 'survival' })).not.toBeNull();
    expect(sanitizeEntry({ name: 'An', score: 5, levelId: 'r123' })).toBeNull();
  });

  it('điểm chiến dịch và Sinh tồn nằm ở hai bảng riêng', async () => {
    const lb = new LocalLeaderboard(memoryStore());
    await lb.submit({ name: 'A', score: 100, levelId: 'l1' });
    await lb.submit({ name: 'B', score: 900, levelId: 'survival' });
    expect((await lb.top(10)).map((e) => e.name)).toEqual(['A']);
    expect((await lb.top(10, 'survival')).map((e) => e.name)).toEqual(['B']);
  });
});

describe('dữ liệu lưu cho chế độ mới', () => {
  it('mặc định và chuyển đổi', () => {
    expect(defaultSave()).toMatchObject({ survivalBest: 0, dailyChallengeDone: '' });
    expect(migrate({ survivalBest: 12.7, dailyChallengeDone: '2026-11-26' })).toMatchObject({ survivalBest: 12, dailyChallengeDone: '2026-11-26' });
    expect(migrate({ survivalBest: -3, dailyChallengeDone: 'hôm qua' })).toMatchObject({ survivalBest: 0, dailyChallengeDone: '' });
  });
});
