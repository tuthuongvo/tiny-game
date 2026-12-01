import { describe, expect, it } from 'vitest';
import { LEVELS, validateLevel } from '../src/data/levels';
import { SKILLS, canBuySkill, skillCost, skillById } from '../src/data/skills';
import { ENEMIES, bossPhaseIndex } from '../src/data/enemies';
import { SAVE_VERSION, SaveService, migrate, defaultSave } from '../src/services/save';
import { availableWeapons, computePlayerStats } from '../src/game/stats';
import { levelFromXp, xpForLevel } from '../src/game/progression';
import { makeLevel } from './helpers';

describe('dữ liệu màn chơi', () => {
  for (const level of LEVELS) {
    it(`màn ${level.id} hợp lệ`, () => {
      expect(validateLevel(level)).toEqual([]);
    });
  }

  it('có ít nhất 5 màn và 2 màn có boss', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(5);
    const bossLevels = LEVELS.filter((l) => l.enemies.some((e) => ENEMIES[e.type].behavior === 'boss'));
    expect(bossLevels.length).toBeGreaterThanOrEqual(2);
  });

  it('phát hiện dữ liệu sai', () => {
    const bad = makeLevel({
      enemies: [{ type: 'khongTonTai', x: 0, z: 0 }, { type: 'rifleman', x: 100, z: 0 }],
      objectives: ['destroy', 'rescue', 'reach', 'killBoss'],
    });
    const errors = validateLevel(bad);
    expect(errors.length).toBeGreaterThanOrEqual(6);
  });

  it('phát hiện kẻ địch bị vật cản chặn', () => {
    const bad = makeLevel({
      obstacles: [{ kind: 'wall', x: 0, z: 0, hw: 3, hd: 1 }],
      enemies: [{ type: 'rifleman', x: 0, z: 0 }],
    });
    expect(validateLevel(bad).some((e) => e.includes('vật cản'))).toBe(true);
  });
});

describe('boss', () => {
  it('chuyển pha theo tỉ lệ máu', () => {
    const def = ENEMIES.commander;
    expect(bossPhaseIndex(def, 1)).toBe(0);
    expect(bossPhaseIndex(def, 0.5)).toBe(1);
    expect(bossPhaseIndex(def, 0.1)).toBe(2);
  });
});

describe('kỹ năng', () => {
  it('tính giá theo cấp và dừng ở cấp tối đa', () => {
    const def = skillById('damage')!;
    expect(skillCost(def, 0)).toBe(80);
    expect(skillCost(def, 1)).toBe(160);
    expect(skillCost(def, def.maxLevel)).toBeNull();
  });

  it('kiểm tra điều kiện mua', () => {
    const rich = { coins: 1000, gems: 0 };
    expect(canBuySkill({}, rich, 'rockets')).toEqual({ ok: false, reason: 'locked' });
    expect(canBuySkill({ grenades: 2 }, rich, 'rockets').ok).toBe(true);
    expect(canBuySkill({}, { coins: 10, gems: 0 }, 'damage')).toEqual({ ok: false, reason: 'coins' });
    expect(canBuySkill({ smg: 1 }, rich, 'smg')).toEqual({ ok: false, reason: 'max' });
    expect(canBuySkill({}, rich, 'nope')).toEqual({ ok: false, reason: 'unknown' });
  });

  it('kỹ năng kim cương chỉ mua được bằng kim cương', () => {
    expect(canBuySkill({}, { coins: 9999, gems: 0 }, 'airstrike')).toEqual({ ok: false, reason: 'gems' });
    expect(canBuySkill({}, { coins: 0, gems: 5 }, 'airstrike').ok).toBe(true);
    expect(SKILLS.filter((s) => s.currency === 'gem').length).toBeGreaterThanOrEqual(3);
  });

  it('mọi điều kiện tiên quyết trỏ tới kỹ năng có thật', () => {
    for (const s of SKILLS) if (s.requires) expect(skillById(s.requires.id)).toBeDefined();
  });

  it('tính chỉ số người chơi', () => {
    const base = computePlayerStats({}, 'rifle');
    expect(base.rocketCap).toBe(0);
    const up = computePlayerStats({ damage: 5, rockets: 1, smg: 1 }, 'smg');
    expect(up.damageMul).toBeCloseTo(1.6);
    expect(up.rocketCap).toBe(2);
    expect(up.weaponId).toBe('smg');
  });

  it('cấp độ và kỹ năng kim cương tăng chỉ số', () => {
    const base = computePlayerStats({}, 'rifle', 1);
    const lv10 = computePlayerStats({}, 'rifle', 10);
    expect(lv10.maxHp).toBeGreaterThan(base.maxHp);
    expect(lv10.damageMul).toBeGreaterThan(base.damageMul);
    const gem = computePlayerStats({ airstrike: 2, medkit: 1 }, 'rifle');
    expect(gem.airstrikeCooldown).toBeLessThan(base.airstrikeCooldown);
    expect(gem.airstrikeDamage).toBeGreaterThan(base.airstrikeDamage);
    expect(gem.medkitCap).toBe(base.medkitCap + 1);
  });

  it('chỉ cho dùng vũ khí đã mở khóa', () => {
    expect(computePlayerStats({}, 'shotgun').weaponId).toBe('rifle');
    expect(availableWeapons({ shotgun: 1 })).toEqual(['rifle', 'shotgun']);
  });
});

describe('lưu trữ', () => {
  function memoryStore() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  }

  it('lưu rồi nạp lại', () => {
    const store = memoryStore();
    const a = new SaveService(store);
    a.data.coins = 500;
    expect(a.buySkill('damage')).toBe(true);
    expect(a.data.coins).toBe(420);
    const b = new SaveService(store);
    expect(b.data.skills.damage).toBe(1);
    expect(b.data.coins).toBe(420);
  });

  it('mua kỹ năng kim cương trừ kim cương, không trừ tiền', () => {
    const s = new SaveService(memoryStore());
    s.data.coins = 100;
    s.data.gems = 6;
    expect(s.buySkill('airstrike')).toBe(true);
    expect(s.data.gems).toBe(1);
    expect(s.data.coins).toBe(100);
  });

  it('không mua được khi thiếu tiền', () => {
    const s = new SaveService(memoryStore());
    expect(s.buySkill('damage')).toBe(false);
    expect(s.data.coins).toBe(0);
  });

  it('nạp dữ liệu hỏng thì dùng mặc định', () => {
    const store = { getItem: () => '{not json', setItem: () => {} };
    expect(new SaveService(store).data).toEqual(defaultSave());
  });

  it('chuyển dữ liệu phiên bản 1', () => {
    const d = migrate({ version: 1, coins: 120, unlockedLevel: 2, skills: { damage: 3, bogus: 9 } });
    expect(d.unlockedLevels).toBe(3);
    expect(d.coins).toBe(120);
    expect(d.skills).toEqual({ damage: 3 });
    expect(d.version).toBe(SAVE_VERSION);
    expect(d.gems).toBe(0);
    expect(d.xp).toBe(0);
  });

  it('giữ kim cương và kinh nghiệm của phiên bản 3', () => {
    const d = migrate({ version: 3, gems: 12, xp: 450, coins: 5 });
    expect(d.gems).toBe(12);
    expect(d.xp).toBe(450);
  });

  it('cắt giá trị ngoài khoảng cho phép', () => {
    const d = migrate({ coins: -5, skills: { damage: 99 }, settings: { volume: 5 }, playerName: 'x'.repeat(40) });
    expect(d.coins).toBe(0);
    expect(d.skills.damage).toBe(5);
    expect(d.settings.volume).toBe(1);
    expect(d.playerName).toHaveLength(16);
  });

  it('migrate xử lý đầu vào không phải object', () => {
    expect(migrate(null)).toEqual(defaultSave());
    expect(migrate('abc')).toEqual(defaultSave());
  });
});

describe('cấp độ', () => {
  it('tính cấp từ tổng kinh nghiệm', () => {
    expect(levelFromXp(0)).toEqual({ level: 1, into: 0, need: xpForLevel(1) });
    expect(levelFromXp(xpForLevel(1)).level).toBe(2);
    expect(levelFromXp(xpForLevel(1) + xpForLevel(2) + 5)).toEqual({ level: 3, into: 5, need: xpForLevel(3) });
  });

  it('dừng ở cấp tối đa', () => {
    const top = levelFromXp(1e9);
    expect(top.level).toBe(30);
    expect(top.need).toBe(0);
  });
});
