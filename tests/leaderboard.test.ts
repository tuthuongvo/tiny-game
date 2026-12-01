import { describe, expect, it } from 'vitest';
import { FallbackLeaderboard, FirestoreLeaderboard, LocalLeaderboard, sanitizeEntry } from '../src/services/leaderboard';
import type { ScoreEntry } from '../src/services/leaderboard';
import { soundForEvent } from '../src/engine/audio';
import { objectiveTarget } from '../src/game/hints';
import { makeWorld } from './helpers';

function memoryStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('sanitizeEntry', () => {
  it('chấp nhận bản ghi hợp lệ và cắt tên dài', () => {
    expect(sanitizeEntry({ name: '  An  ', score: 120.7, levelId: 'l1' })).toEqual({ name: 'An', score: 120, levelId: 'l1' });
    expect(sanitizeEntry({ name: 'x'.repeat(40), score: 1, levelId: 'l2' })!.name).toHaveLength(16);
  });

  it('từ chối dữ liệu sai', () => {
    expect(sanitizeEntry({ name: '', score: 1, levelId: 'l1' })).toBeNull();
    expect(sanitizeEntry({ name: 'a', score: -1, levelId: 'l1' })).toBeNull();
    expect(sanitizeEntry({ name: 'a', score: 9e9, levelId: 'l1' })).toBeNull();
    expect(sanitizeEntry({ name: 'a', score: NaN, levelId: 'l1' })).toBeNull();
    expect(sanitizeEntry({ name: 'a', score: 1, levelId: '../x' })).toBeNull();
  });
});

describe('LocalLeaderboard', () => {
  it('sắp xếp giảm dần và giới hạn số dòng', async () => {
    const lb = new LocalLeaderboard(memoryStore());
    await lb.submit({ name: 'A', score: 100, levelId: 'l1' });
    await lb.submit({ name: 'B', score: 300, levelId: 'l1' });
    await lb.submit({ name: 'C', score: 200, levelId: 'l2' });
    const top = await lb.top(2);
    expect(top.map((e) => e.name)).toEqual(['B', 'C']);
  });

  it('từ chối bản ghi không hợp lệ', async () => {
    const lb = new LocalLeaderboard(memoryStore());
    await expect(lb.submit({ name: '', score: 1, levelId: 'l1' })).rejects.toThrow();
  });
});

describe('FirestoreLeaderboard', () => {
  it('gửi đúng định dạng REST', async () => {
    let seen: { url: string; body: string } | null = null;
    const lb = new FirestoreLeaderboard('proj', 'key', async (url, init) => {
      seen = { url, body: String(init?.body) };
      return new Response('{}', { status: 200 });
    });
    await lb.submit({ name: 'An', score: 500, levelId: 'l3' });
    expect(seen!.url).toContain('/projects/proj/databases/(default)/documents/scores?key=key');
    expect(JSON.parse(seen!.body).fields.score).toEqual({ integerValue: '500' });
  });

  it('đọc kết quả truy vấn và bỏ qua dòng hỏng', async () => {
    const rows = [
      { document: { fields: { name: { stringValue: 'An' }, score: { integerValue: '900' }, levelId: { stringValue: 'l1' } } } },
      { document: { fields: { name: { stringValue: '' }, score: { integerValue: '5' }, levelId: { stringValue: 'l1' } } } },
      { readTime: 'x' },
    ];
    const lb = new FirestoreLeaderboard('p', 'k', async () => new Response(JSON.stringify(rows), { status: 200 }));
    expect(await lb.top(10)).toEqual([{ name: 'An', score: 900, levelId: 'l1' }]);
  });

  it('báo lỗi khi máy chủ trả mã lỗi', async () => {
    const lb = new FirestoreLeaderboard('p', 'k', async () => new Response('no', { status: 403 }));
    await expect(lb.top(5)).rejects.toThrow();
    await expect(lb.submit({ name: 'a', score: 1, levelId: 'l1' })).rejects.toThrow();
  });

  it('FallbackLeaderboard dùng bản trên máy khi mất mạng', async () => {
    const local = new LocalLeaderboard(memoryStore());
    const failing = new FirestoreLeaderboard('p', 'k', async () => {
      throw new Error('offline');
    });
    const lb = new FallbackLeaderboard(failing, local);
    const entry: ScoreEntry = { name: 'An', score: 50, levelId: 'l1' };
    await expect(lb.submit(entry)).rejects.toThrow();
    expect(await lb.top(5)).toEqual([entry]);
  });
});

describe('âm thanh và gợi ý', () => {
  it('ánh xạ sự kiện sang âm thanh', () => {
    expect(soundForEvent({ type: 'shot', team: 'player', x: 0, z: 0, heavy: false })).toBe('shot');
    expect(soundForEvent({ type: 'shot', team: 'enemy', x: 0, z: 0, heavy: false })).toBe('enemyShot');
    expect(soundForEvent({ type: 'shot', team: 'player', x: 0, z: 0, heavy: true })).toBe('heavy');
    expect(soundForEvent({ type: 'explosion', x: 0, z: 0, radius: 1 })).toBe('explosion');
    expect(soundForEvent({ type: 'win' })).toBe('win');
  });

  it('chỉ hướng tới kẻ địch gần nhất', () => {
    const w = makeWorld({ enemies: [{ type: 'rifleman', x: 10, z: -30 }, { type: 'rifleman', x: -5, z: 0 }] });
    expect(objectiveTarget(w)).toMatchObject({ x: -5, z: 0 });
  });
});
