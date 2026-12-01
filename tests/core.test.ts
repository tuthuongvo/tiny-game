import { describe, expect, it } from 'vitest';
import { FixedStepper } from '../src/core/loop';
import { screenToNdc } from '../src/core/math';
import { createRng } from '../src/core/rng';
import { ScreenMachine } from '../src/core/screens';
import { formationOffset, pushOutOfBox, segmentHitsBox } from '../src/game/geometry';

describe('FixedStepper', () => {
  it('chạy đúng số bước theo thời gian trôi qua', () => {
    const s = new FixedStepper(1 / 60);
    let n = 0;
    expect(s.advance(0.1, () => n++)).toBe(6);
    expect(n).toBe(6);
  });

  it('giữ phần dư giữa các khung hình', () => {
    const s = new FixedStepper(0.1);
    let n = 0;
    s.advance(0.06, () => n++);
    s.advance(0.06, () => n++);
    expect(n).toBe(1);
  });

  it('giới hạn khung hình quá dài để tránh vòng xoắn chết', () => {
    const s = new FixedStepper(0.1, 0.25);
    let n = 0;
    s.advance(10, () => n++);
    expect(n).toBe(2);
  });
});

describe('screenToNdc', () => {
  it('đổi tâm và góc màn hình sang NDC', () => {
    const rect = { left: 10, top: 20, width: 200, height: 100 };
    expect(screenToNdc(110, 70, rect)).toEqual({ x: 0, y: -0 });
    expect(screenToNdc(10, 20, rect)).toEqual({ x: -1, y: 1 });
    expect(screenToNdc(210, 120, rect)).toEqual({ x: 1, y: -1 });
  });
});

describe('createRng', () => {
  it('cùng hạt giống cho cùng dãy số', () => {
    const a = createRng(5);
    const b = createRng(5);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('ScreenMachine', () => {
  it('cho phép chuyển hợp lệ và chặn chuyển sai', () => {
    const m = new ScreenMachine('menu');
    expect(m.go('result')).toBe(false);
    expect(m.go('levels')).toBe(true);
    expect(m.go('playing')).toBe(true);
    expect(m.go('paused')).toBe(true);
    expect(m.go('menu')).toBe(true);
    expect(m.current).toBe('menu');
  });

  it('gọi listener khi chuyển', () => {
    const m = new ScreenMachine('menu');
    const seen: string[] = [];
    m.onChange((to, from) => seen.push(`${from}>${to}`));
    m.go('settings');
    expect(seen).toEqual(['menu>settings']);
  });
});

describe('geometry', () => {
  const box = { x: 0, z: 0, hw: 1, hd: 1 };

  it('đẩy vòng tròn ra khỏi hộp', () => {
    const r = pushOutOfBox(1.2, 0, 0.5, box);
    expect(r.hit).toBe(true);
    expect(r.x).toBeCloseTo(1.5);
  });

  it('đẩy ra khi tâm nằm trong hộp', () => {
    const r = pushOutOfBox(0.9, 0, 0.3, box);
    expect(r.hit).toBe(true);
    expect(r.x).toBeCloseTo(1.3);
  });

  it('không va chạm khi ở xa', () => {
    expect(pushOutOfBox(5, 5, 0.5, box).hit).toBe(false);
  });

  it('đoạn thẳng cắt và không cắt hộp', () => {
    expect(segmentHitsBox(-3, 0, 3, 0, box)).toBe(true);
    expect(segmentHitsBox(-3, 3, 3, 3, box)).toBe(false);
    expect(segmentHitsBox(-3, 0, -2, 0, box)).toBe(false);
  });

  it('ô đội hình nằm phía sau người dẫn đầu', () => {
    // facing = 0 nghĩa là hướng +z, nên phía sau là z âm.
    const a = formationOffset(1, 0);
    const b = formationOffset(2, 0);
    expect(a.dz).toBeLessThan(0);
    expect(b.dz).toBeLessThan(0);
    expect(a.dx).toBeCloseTo(-b.dx);
    expect(formationOffset(3, 0).dz).toBeLessThan(a.dz);
  });

  it('đội hình xoay theo hướng', () => {
    // facing = PI/2 nghĩa là hướng +x, nên phía sau là x âm.
    const a = formationOffset(1, Math.PI / 2);
    expect(a.dx).toBeLessThan(0);
  });
});
