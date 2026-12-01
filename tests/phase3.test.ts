import { describe, expect, it } from 'vitest';
import { DAILY_COUNT, LOGIN_REWARDS } from '../src/data/dailies';
import {
  buyOutfit, claimDaily, claimLogin, dailyDef, daysBetween, ensureDaily, loginState, pickDailies, recordMatch,
} from '../src/game/meta';
import {
  MAX_ROSTER, applyMatchToRoster, deployedRecords, recruit, recruitCost, setOutfit, soldierLevel, soldierXpFor,
  toSquadMember, toggleDeploy,
} from '../src/game/roster';
import { computePlayerStats } from '../src/game/stats';
import { emptyTally } from '../src/game/types';
import type { Result } from '../src/game/types';
import { World } from '../src/game/world';
import { defaultSave, migrate } from '../src/services/save';
import { makeLevel } from './helpers';

const win = (patch: Partial<Result> = {}): Result => ({
  won: true, score: 1000, kills: 10, coins: 50, gems: 0, xp: 100, rescued: 0, soldiersLost: 0, survivors: 4, time: 100, stars: 3,
  ...patch,
});

describe('doanh trại', () => {
  it('lính lên cấp theo kinh nghiệm và dừng ở cấp 10', () => {
    expect(soldierLevel(0).level).toBe(1);
    expect(soldierLevel(soldierXpFor(1)).level).toBe(2);
    expect(soldierLevel(1e9)).toEqual({ level: 10, into: 0, need: 0 });
  });

  it('tuyển lính trừ tiền, giá tăng dần và có giới hạn quân số', () => {
    const s = defaultSave();
    s.coins = 100000;
    const before = s.coins;
    const r = recruit(s, () => 0.3);
    expect(typeof r).toBe('object');
    expect(s.coins).toBe(before - recruitCost(4));
    expect(recruitCost(5)).toBeGreaterThan(recruitCost(4));
    while (s.roster.length < MAX_ROSTER) recruit(s, () => 0.5);
    expect(recruit(s)).toBe('full');
    const poor = defaultSave();
    expect(recruit(poor)).toBe('coins');
  });

  it('chọn lính ra trận theo thứ tự và bỏ lính bị thương', () => {
    const s = defaultSave();
    expect(deployedRecords(s, 2).map((r) => r.id)).toEqual(['s1', 's2']);
    s.roster[0].injured = 1;
    expect(deployedRecords(s, 2).map((r) => r.id)).toEqual(['s2', 's3']);
    toggleDeploy(s, 's4', 2);
    expect(deployedRecords(s, 2).map((r) => r.id)).toContain('s4');
  });

  it('lính sống sót được cộng kinh nghiệm; ở độ khó Khó lính chết phải nghỉ 1 trận', () => {
    const s = defaultSave();
    const ups = applyMatchToRoster(s, [{ recordId: 's1', alive: true }, { recordId: 's2', alive: false }], soldierXpFor(1), true);
    expect(ups).toEqual([{ name: 'Tùng', level: 2 }]);
    expect(s.roster[1].injured).toBe(1);
    expect(s.roster[1].xp).toBe(0);
    // Trận sau lính s2 không ra trận nên hồi phục.
    applyMatchToRoster(s, [{ recordId: 's1', alive: true }], 10, true);
    expect(s.roster[1].injured).toBe(0);
  });

  it('ở độ khó Thường lính chết không bị thương', () => {
    const s = defaultSave();
    applyMatchToRoster(s, [{ recordId: 's2', alive: false }], 50, false);
    expect(s.roster[1].injured).toBe(0);
  });

  it('cấp và trang phục của lính được dùng khi ra trận', () => {
    const s = defaultSave();
    s.roster[0].xp = soldierXpFor(1) + soldierXpFor(2);
    const m = toSquadMember(s.roster[0]);
    expect(m.hpMul).toBeGreaterThan(1);
    const w = new World(makeLevel(), computePlayerStats({}, 'rifle'), { squad: [m, toSquadMember(s.roster[1])] });
    expect(w.soldiers[0].name).toBe('Tùng');
    expect(w.soldiers[0].maxHp).toBeGreaterThan(w.soldiers[1].maxHp / 1.15 - 1);
    expect(w.soldiers[0].dmgMul).toBeCloseTo(1.08);
    expect(setOutfit(s, 's1', 'gold')).toBe(false);
    s.outfits.push('gold');
    expect(setOutfit(s, 's1', 'gold')).toBe(true);
  });
});

describe('nhiệm vụ hằng ngày', () => {
  it('chọn 3 nhiệm vụ khác nhau, cố định theo ngày', () => {
    const a = pickDailies('2026-11-26');
    expect(a).toHaveLength(DAILY_COUNT);
    expect(new Set(a.map((d) => d.key)).size).toBe(DAILY_COUNT);
    expect(pickDailies('2026-11-26')).toEqual(a);
  });

  it('cộng tiến độ sau trận, nhận thưởng một lần', () => {
    const s = defaultSave();
    ensureDaily(s, '2026-11-26');
    const first = s.daily.missions[0];
    const def = dailyDef(first.id)!;
    const tally = { ...emptyTally(), kills: 999, dogs: 999, vehicles: 999, airstrikes: 999, barrels: 999 };
    recordMatch(s, tally, win({ coins: 999 }), '2026-11-26');
    expect(first.progress).toBe(def.target);
    const coins = s.coins;
    expect(claimDaily(s, 0)).toEqual(def.reward);
    expect(s.coins).toBe(coins + def.reward.coins);
    expect(claimDaily(s, 0)).toBeNull();
  });

  it('sang ngày mới thì đổi bộ nhiệm vụ', () => {
    const s = defaultSave();
    ensureDaily(s, '2026-11-26');
    s.daily.missions[0].progress = 5;
    ensureDaily(s, '2026-11-27');
    expect(s.daily.date).toBe('2026-11-27');
    expect(s.daily.missions.every((m) => m.progress === 0)).toBe(true);
  });
});

describe('thưởng đăng nhập', () => {
  it('nối chuỗi khi đăng nhập liên tiếp, bỏ một ngày thì quay lại ngày 1', () => {
    expect(daysBetween('2026-11-30', '2026-12-01')).toBe(1);
    const s = defaultSave();
    expect(claimLogin(s, '2026-11-26')).toEqual(LOGIN_REWARDS[0]);
    expect(claimLogin(s, '2026-11-26')).toBeNull();
    expect(loginState(s, '2026-11-27').day).toBe(2);
    claimLogin(s, '2026-11-27');
    expect(loginState(s, '2026-11-29').day).toBe(1);
  });

  it('sau ngày 7 quay lại ngày 1', () => {
    const s = defaultSave();
    for (let d = 1; d <= 7; d++) claimLogin(s, `2026-12-0${d}`);
    expect(s.login.streak).toBe(7);
    expect(loginState(s, '2026-12-08').day).toBe(1);
  });
});

describe('thành tích', () => {
  it('mở khóa khi đủ điều kiện, cộng kim cương một lần', () => {
    const s = defaultSave();
    const r1 = recordMatch(s, { ...emptyTally(), kills: 1 }, win({ stars: 1 }), '2026-11-26');
    const ids = r1.achievements.map((a) => a.id);
    expect(ids).toContain('firstBlood');
    expect(ids).toContain('win1');
    const gems = s.gems;
    const r2 = recordMatch(s, { ...emptyTally(), kills: 1 }, win({ stars: 1 }), '2026-11-26');
    expect(r2.achievements.map((a) => a.id)).not.toContain('firstBlood');
    expect(s.gems).toBe(gems);
  });

  it('đếm số trận thắng không mất lính', () => {
    const s = defaultSave();
    for (let i = 0; i < 5; i++) recordMatch(s, emptyTally(), win(), '2026-11-26');
    expect(s.achievements).toContain('flawless5');
    recordMatch(s, emptyTally(), win({ soldiersLost: 1 }), '2026-11-26');
    expect(s.totals.flawless).toBe(5);
  });
});

describe('cửa hàng trang phục', () => {
  it('mua bằng kim cương, không mua lại được', () => {
    const s = defaultSave();
    s.gems = 25;
    expect(buyOutfit(s, 'navy')).toBe(true);
    expect(s.gems).toBe(10);
    expect(buyOutfit(s, 'navy')).toBe(false);
    expect(buyOutfit(s, 'gold')).toBe(false);
  });
});

describe('lưu trữ phiên bản 4', () => {
  it('dữ liệu cũ được tạo doanh trại mặc định', () => {
    const d = migrate({ version: 3, coins: 10, gems: 2, xp: 50 });
    expect(d.roster).toHaveLength(4);
    expect(d.squad).toEqual(['s1', 's2', 's3', 's4']);
    expect(d.outfits).toContain('desert');
    expect(d.difficulty).toBe('normal');
  });

  it('bỏ dữ liệu hỏng trong doanh trại', () => {
    const d = migrate({
      roster: [{ id: 's7', name: 'X', role: 'hacker', xp: -5, outfit: 'nope', injured: 9 }, { id: 's7' }, 'bad'],
      squad: ['s7', 's99', 's7'],
      outfits: ['gold', 'fake'],
      login: { lastClaim: 'not-a-date', streak: 50 },
    });
    expect(d.roster).toHaveLength(1);
    expect(d.roster[0]).toMatchObject({ role: 'rifleman', xp: 0, outfit: 'desert', injured: 3 });
    expect(d.squad).toEqual(['s7']);
    expect(d.nextSoldierId).toBe(8);
    expect(d.outfits).toContain('gold');
    expect(d.outfits).not.toContain('fake');
    expect(d.login).toEqual({ lastClaim: '', streak: 7 });
  });
});
