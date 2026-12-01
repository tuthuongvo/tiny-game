import { describe, expect, it } from 'vitest';
import { LEVELS, MAX_SQUAD, SURVIVAL_LEVEL, validateLevel } from '../src/data/levels';
import { skillById } from '../src/data/skills';
import { SQUAD_BY_TIER, generateLevel } from '../src/game/generator';
import type { Tier } from '../src/game/generator';
import { deployedRecords, toSquadMember } from '../src/game/roster';
import { computePlayerStats } from '../src/game/stats';
import { TUTORIAL_LEVEL } from '../src/game/systems/tutorial';
import { World } from '../src/game/world';
import { defaultSave, migrate } from '../src/services/save';
import { makeLevel } from './helpers';

const stats = computePlayerStats({}, 'rifle');

describe('quân số theo màn', () => {
  it('chiến dịch bắt đầu với 1 lính và tăng dần tới 4', () => {
    expect(LEVELS.map((l) => l.squad)).toEqual([1, 1, 2, 2, 3, 3, 3, 4, 4, 4]);
    expect(TUTORIAL_LEVEL.squad).toBe(1);
    expect(SURVIVAL_LEVEL.squad).toBe(MAX_SQUAD);
  });

  it('số lính trong trận bằng quân số của màn', () => {
    for (const level of LEVELS) {
      expect(new World(level, stats, 1).soldiers.length).toBe(level.squad);
    }
  });

  it('đội từ doanh trại bị cắt theo quân số của màn', () => {
    const save = defaultSave();
    const squad = deployedRecords(save, LEVELS[0].squad).map(toSquadMember);
    expect(squad).toHaveLength(1);
    const many = deployedRecords(save, MAX_SQUAD).map(toSquadMember);
    expect(new World(LEVELS[0], stats, { squad: many }).soldiers).toHaveLength(1);
    expect(new World(LEVELS[9], stats, { squad: many }).soldiers).toHaveLength(4);
  });

  it('màn ngẫu nhiên lấy quân số theo độ khó', () => {
    for (let tier = 1; tier <= 5; tier++) {
      expect(generateLevel(1234, tier as Tier).squad).toBe(SQUAD_BY_TIER[tier - 1]);
    }
    expect(SQUAD_BY_TIER[0]).toBe(1);
    expect(SQUAD_BY_TIER[4]).toBe(4);
  });

  it('validateLevel báo lỗi quân số ngoài khoảng', () => {
    expect(validateLevel(makeLevel({ squad: 0 }))).toContain(`Quân số phải từ 1 đến ${MAX_SQUAD}`);
    expect(validateLevel(makeLevel({ squad: 5 }))).toContain(`Quân số phải từ 1 đến ${MAX_SQUAD}`);
    expect(validateLevel(makeLevel({ squad: 3 })).some((e) => e.startsWith('Quân số'))).toBe(false);
  });
});

describe('bỏ kỹ năng Tuyển thêm lính', () => {
  it('không còn trong cây kỹ năng', () => {
    expect(skillById('squad')).toBeUndefined();
  });

  it('save cũ được hoàn tiền đã mua (250 + 500) và xóa kỹ năng', () => {
    const d = migrate({ version: 4, coins: 10, skills: { squad: 2, damage: 1 } });
    expect(d.coins).toBe(10 + 750);
    expect(d.skills).toEqual({ damage: 1 });
    expect(migrate({ coins: 0, skills: { squad: 1 } }).coins).toBe(250);
    // Tải lại save đã chuyển thì không hoàn tiền lần nữa.
    expect(migrate(JSON.parse(JSON.stringify(d))).coins).toBe(760);
  });
});

describe('tiếp viện theo vùng', () => {
  it('bản đồ hết địch thì đợt tiếp viện vẫn tới dù đội chưa vào vùng', () => {
    const w = new World(makeLevel({
      waves: [{ trigger: { kind: 'zone', x: 0, z: -30, r: 3 }, enemies: [{ type: 'rifleman', x: 10, z: -35 }] }],
    }), stats, 1);
    w.update(1 / 60);
    expect(w.wavesFired[0]).toBe(false);
    for (const e of w.enemies) w.hurtEnemy(e, 1e6);
    w.update(1 / 60);
    expect(w.wavesFired[0]).toBe(true);
    expect(w.status).toBe('playing');
  });
});
