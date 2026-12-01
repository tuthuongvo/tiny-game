export type Screen =
  | 'menu' | 'levels' | 'skills' | 'leaderboard' | 'settings' | 'playing' | 'paused' | 'result'
  | 'barracks' | 'missions' | 'shop';

const TRANSITIONS: Record<Screen, Screen[]> = {
  menu: ['levels', 'skills', 'leaderboard', 'settings', 'barracks', 'missions', 'shop', 'playing'],
  levels: ['menu', 'playing', 'skills', 'barracks'],
  skills: ['menu', 'levels'],
  leaderboard: ['menu'],
  settings: ['menu', 'paused'],
  playing: ['paused', 'result'],
  paused: ['playing', 'menu', 'settings', 'levels'],
  result: ['levels', 'menu', 'playing', 'skills', 'leaderboard', 'barracks', 'missions'],
  barracks: ['menu', 'levels', 'shop'],
  missions: ['menu'],
  shop: ['menu', 'barracks'],
};

/** Máy trạng thái điều hướng giữa các màn hình. */
export class ScreenMachine {
  private listeners: Array<(to: Screen, from: Screen) => void> = [];

  constructor(public current: Screen = 'menu') {}

  canGo(to: Screen): boolean {
    return TRANSITIONS[this.current].includes(to);
  }

  go(to: Screen): boolean {
    if (!this.canGo(to)) return false;
    const from = this.current;
    this.current = to;
    for (const l of this.listeners) l(to, from);
    return true;
  }

  onChange(fn: (to: Screen, from: Screen) => void): void {
    this.listeners.push(fn);
  }
}
