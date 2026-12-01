import { FixedStepper } from '../core/loop';
import { ScreenMachine } from '../core/screens';
import type { Screen } from '../core/screens';
import { DIFFICULTIES, TUTORIAL_MODS } from '../data/difficulty';
import { LEVELS, MAX_SQUAD, SURVIVAL_LEVEL } from '../data/levels';
import { Haptics } from '../services/haptics';
import { TUTORIAL_LEVEL } from './systems/tutorial';
import type { LevelData } from '../data/levels';
import { dailySeed, generateLevel, tierFor } from './generator';
import type { Tier } from './generator';
import { Assets } from '../engine/assets';
import { AudioService } from '../engine/audio';
import { GameRenderer } from '../engine/renderer';
import { createLeaderboard, sanitizeEntry } from '../services/leaderboard';
import type { LeaderboardService } from '../services/leaderboard';
import { SaveService, defaultSave } from '../services/save';
import { Hud } from '../ui/hud';
import { t } from '../ui/i18n';
import { Screens } from '../ui/screens';
import type { ResultView } from '../ui/screens';
import { SECONDARY } from '../data/weapons';
import { dateKey, ensureDaily, recordMatch } from './meta';
import { levelFromXp } from './progression';
import { applyMatchToRoster, deployedRecords, toSquadMember } from './roster';
import { computePlayerStats } from './stats';
import { World } from './world';

type Armed = 'grenade' | 'rocket' | null;

/** Trận đang chơi thuộc chế độ nào (để chơi lại và tính thưởng đúng). */
type MatchSpec =
  | { kind: 'campaign'; index: number }
  | { kind: 'survival' }
  | { kind: 'daily'; date: string }
  | { kind: 'random'; seed: number; tier: Tier }
  | { kind: 'tutorial' };

/** Tiền thưởng lần đầu hoàn thành huấn luyện. */
const TUTORIAL_REWARD = 100;

/** Thưởng thêm khi hoàn thành Thử thách hằng ngày lần đầu trong ngày. */
const DAILY_BONUS = { coins: 200, gems: 3 };

const MOVE_KEYS: Record<string, [number, number]> = {
  w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0],
};

const END_DELAY = 1.3;
const LOW_MENU_SCREENS: Screen[] = ['menu', 'levels', 'skills', 'leaderboard', 'barracks', 'missions', 'shop'];

export class Game {
  private readonly save = new SaveService();
  private readonly leaderboard: LeaderboardService;
  private readonly audio = new AudioService();
  private readonly haptics = new Haptics();
  private readonly machine = new ScreenMachine('menu');
  private readonly stepper = new FixedStepper(1 / 60);
  private readonly renderer: GameRenderer;
  private readonly screens: Screens;
  private readonly hud: Hud;

  private world: World | null = null;
  private levelIndex = 0;
  private match: MatchSpec | null = null;
  private level: LevelData | null = null;
  private armed: Armed = null;
  private pointerDown = false;
  private endTimer = -1;
  private settingsFrom: 'menu' | 'paused' = 'menu';
  private lastResult: ResultView | null = null;
  private scoreSubmitted = false;
  private lastFrame = 0;
  private ready = false;
  private readonly keys = new Set<string>();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new GameRenderer(canvas);
    this.leaderboard = createLeaderboard({
      VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
      VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
    });
    this.screens = new Screens(this.save, this.leaderboard, {
      navigate: (to) => this.machine.go(to),
      startLevel: (i) => this.startMatch({ kind: 'campaign', index: i }),
      startSpecial: (kind) => this.startSpecial(kind),
      resume: () => this.resume(),
      restart: () => this.match && this.startMatch(this.match),
      nextLevel: () => this.nextMatch(),
      quitToMenu: () => this.machine.go('menu'),
      openSettings: (from) => {
        this.settingsFrom = from;
        this.machine.go('settings');
      },
      closeSettings: () => this.machine.go(this.settingsFrom === 'paused' ? 'paused' : 'menu'),
      applySettings: () => this.applySettings(),
      resetProgress: () => this.resetProgress(),
      submitScore: (name) => this.submitScore(name),
      click: () => {
        this.audio.unlock();
        this.audio.play('click');
      },
      squadSlots: () => this.squadSlots(),
    });
    this.hud = new Hud({
      pause: () => this.pause(),
      grenade: () => this.useSecondary('grenade'),
      rocket: () => this.useSecondary('rocket'),
      medkit: () => this.world?.useMedkit(),
      airstrike: () => this.world?.callAirstrike(),
      dismount: () => this.world?.dismount(),
      touch: () => this.audio.unlock(),
    });
    uiRoot.append(this.hud.root, this.screens.root);

    this.machine.onChange((to) => this.onScreen(to));
    this.applySettings();
    this.bindInput(canvas);
    void this.loadAssets();
  }

  /** Tải model của bộ kit. Nếu lỗi, game vẫn chạy với mô hình dựng bằng code. */
  private async loadAssets(): Promise<void> {
    const progress = this.screens.loading();
    try {
      const assets = await Assets.load(import.meta.env.BASE_URL, progress);
      this.renderer.setAssets(assets);
    } catch (err) {
      console.warn(t('loadFailed'), err);
    }
    this.ready = true;
    ensureDaily(this.save.data, dateKey(new Date()));
    this.save.save();
    this.screens.show('menu');
  }

  private squadSlots(): number {
    return MAX_SQUAD;
  }

  start(): void {
    this.lastFrame = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---------- Điều hướng ----------

  private onScreen(to: Screen): void {
    if (LOW_MENU_SCREENS.includes(to)) {
      this.world = null;
      this.renderer.unloadLevel();
    }
    if (to === 'playing') {
      this.hud.show();
      this.screens.clear();
      return;
    }
    if (to === 'paused') {
      this.hud.show();
    } else {
      this.hud.hide();
    }
    this.armed = null;
    this.screens.show(to, { settingsFrom: this.settingsFrom, result: this.lastResult ?? undefined });
  }

  private startSpecial(kind: 'survival' | 'daily' | 'random' | 'tutorial'): void {
    if (kind === 'tutorial') this.startMatch({ kind: 'tutorial' });
    else if (kind === 'survival') this.startMatch({ kind: 'survival' });
    else if (kind === 'daily') this.startMatch({ kind: 'daily', date: dateKey(new Date()) });
    else this.startMatch({ kind: 'random', seed: (Math.random() * 2 ** 31) >>> 0, tier: tierFor(this.save.data.unlockedLevels) });
  }

  private nextMatch(): void {
    const m = this.match;
    if (!m) return;
    if (m.kind === 'campaign') this.startMatch({ kind: 'campaign', index: m.index + 1 });
    else if (m.kind === 'random') this.startSpecial('random');
    // Xong huấn luyện thì vào màn 1.
    else if (m.kind === 'tutorial') this.startMatch({ kind: 'campaign', index: 0 });
  }

  private levelFor(m: MatchSpec): LevelData | null {
    switch (m.kind) {
      case 'campaign':
        return m.index < this.save.data.unlockedLevels ? LEVELS[m.index] ?? null : null;
      case 'survival':
        return SURVIVAL_LEVEL;
      case 'daily':
        // Thử thách hằng ngày luôn ở độ khó 4, giống nhau cho mọi người chơi.
        return { ...generateLevel(dailySeed(m.date), 4), name: t('dailyChallenge') };
      case 'random':
        return generateLevel(m.seed, m.tier);
      case 'tutorial':
        return TUTORIAL_LEVEL;
    }
  }

  private startMatch(m: MatchSpec): void {
    if (!this.ready || !this.machine.canGo('playing')) return;
    let level: LevelData | null;
    try {
      level = this.levelFor(m);
    } catch (err) {
      console.warn(err);
      return;
    }
    if (!level) return;
    const playerLevel = levelFromXp(this.save.data.xp).level;
    const stats = computePlayerStats(this.save.data.skills, this.save.data.weapon, playerLevel);
    // Đội ra trận lấy từ doanh trại; lính bị thương phải nghỉ.
    const records = deployedRecords(this.save.data, level.squad);
    if (records.length === 0) return;
    this.match = m;
    this.level = level;
    this.levelIndex = m.kind === 'campaign' ? m.index : -1;
    const difficulty = m.kind === 'tutorial' ? TUTORIAL_MODS : DIFFICULTIES[this.save.data.difficulty].mods;
    this.world = new World(level, stats, { seed: (Date.now() % 1_000_000) + 1, squad: records.map(toSquadMember), difficulty });
    this.renderer.loadLevel(this.world);
    this.hud.reset(this.world);
    this.stepper.reset();
    this.armed = null;
    this.endTimer = -1;
    this.lastResult = null;
    this.scoreSubmitted = false;
    this.audio.unlock();
    this.audio.startMusic();
    this.machine.go('playing');
  }

  private pause(): void {
    if (this.machine.current === 'playing') this.machine.go('paused');
  }

  private resume(): void {
    if (this.machine.current === 'paused') {
      this.stepper.reset();
      this.machine.go('playing');
    }
  }

  /** Ném lựu đạn hoặc bắn tên lửa vào cụm địch gần nhất. Nếu không thấy địch, chuyển sang chế độ chạm để ngắm. */
  private useSecondary(kind: 'grenade' | 'rocket'): void {
    const w = this.world;
    if (this.machine.current !== 'playing' || !w) return;
    if (this.armed === kind) {
      this.armed = null;
      return;
    }
    const have = kind === 'grenade' ? w.grenades : w.rockets;
    if (have <= 0) return;
    const target = w.autoAimTarget(SECONDARY[kind].range);
    if (target) {
      w.fireSecondary(kind, target.x, target.z);
      this.armed = null;
    } else this.armed = kind;
  }

  private applySettings(): void {
    const s = this.save.data.settings;
    this.audio.configure(s.volume, s.muted);
    this.renderer.setQuality(s.quality);
    this.haptics.enabled = s.vibration;
    this.hud.setLeftHanded(s.leftHanded);
  }

  private resetProgress(): void {
    this.save.data = defaultSave();
    this.save.save();
    this.applySettings();
  }

  // ---------- Kết quả ----------

  private finishLevel(world: World): void {
    const result = world.result();
    const d = this.save.data;
    const level = this.level!;
    const m = this.match!;
    const campaign = m.kind === 'campaign';
    const survival = m.kind === 'survival';
    const cleared = world.survival?.cleared ?? 0;
    // Thắng nhận đủ tiền nhặt được và tiền thưởng. Thua chỉ nhận một nửa tiền nhặt được.
    // Sinh tồn luôn kết thúc bằng thua: giữ toàn bộ tiền và thêm 15 tiền mỗi đợt vượt qua.
    let earned = survival ? result.coins + cleared * 15 : result.won ? result.coins + level.reward : Math.floor(result.coins / 2);
    if (m.kind === 'tutorial') {
      // Huấn luyện chỉ thưởng lần đầu.
      earned = result.won && !d.tutorialDone ? TUTORIAL_REWARD : 0;
      if (result.won) d.tutorialDone = true;
    } else {
      // Độ khó ảnh hưởng tiền thưởng (Dễ giảm 25%, Khó tăng 40%).
      earned = Math.round(earned * DIFFICULTIES[d.difficulty].mods.reward);
    }
    // Lần đầu đạt 3 sao ở một màn chiến dịch được thưởng thêm 3 kim cương.
    const firstPerfect = campaign && result.won && result.stars === 3 && (d.stars[level.id] ?? 0) < 3;
    let gemsEarned = result.gems + (firstPerfect ? 3 : 0);
    const today = dateKey(new Date());
    const dailyBonus = m.kind === 'daily' && result.won && d.dailyChallengeDone !== m.date && m.date === today;
    if (dailyBonus) {
      earned += DAILY_BONUS.coins;
      gemsEarned += DAILY_BONUS.gems;
      d.dailyChallengeDone = m.date;
    }
    if (survival) d.survivalBest = Math.max(d.survivalBest, cleared);
    const levelBefore = levelFromXp(d.xp).level;
    d.coins += earned;
    d.gems += gemsEarned;
    d.xp += result.xp;
    if (campaign && result.won) {
      d.bestScores[level.id] = Math.max(d.bestScores[level.id] ?? 0, result.score);
      d.stars[level.id] = Math.max(d.stars[level.id] ?? 0, result.stars);
      d.unlockedLevels = Math.min(LEVELS.length, Math.max(d.unlockedLevels, this.levelIndex + 2));
    }
    const soldierLevelUps = applyMatchToRoster(
      d, world.soldiers.map((s) => ({ recordId: s.recordId, alive: s.alive })), result.xp, d.difficulty === 'hard',
    );
    // Ghi nhận sau khi đã cập nhật sao và kinh nghiệm, để thành tích về sao và cấp tính đúng.
    const news = recordMatch(d, world.tally, result, dateKey(new Date()));
    this.save.save();
    this.lastResult = {
      result, kind: m.kind, levelIndex: this.levelIndex, levelName: level.name, prisonerTotal: level.prisoners.length,
      canSubmit: survival ? result.score > 0 : campaign && result.won,
      tutorial: m.kind === 'tutorial',
      ...(survival ? { survivalWave: cleared, survivalBest: d.survivalBest } : {}),
      dailyBonus,
      earned, gemsEarned, xpEarned: result.xp, levelBefore,
      levelAfter: levelFromXp(d.xp).level,
      isLast: campaign ? this.levelIndex >= LEVELS.length - 1 : m.kind !== 'random' && m.kind !== 'tutorial',
      soldierLevelUps, missionsDone: news.missionsDone, achievements: news.achievements,
    };
    this.machine.go('result');
  }

  private async submitScore(name: string): Promise<'online' | 'local' | 'invalid' | 'offline'> {
    const view = this.lastResult;
    if (!view || !view.canSubmit || this.scoreSubmitted) return 'invalid';
    const levelId = view.kind === 'survival' ? 'survival' : LEVELS[view.levelIndex].id;
    const entry = sanitizeEntry({ name, score: view.result.score, levelId });
    if (!entry) return 'invalid';
    this.scoreSubmitted = true;
    this.save.data.playerName = entry.name;
    this.save.save();
    try {
      await this.leaderboard.submit(entry);
      return this.leaderboard.source === 'firestore' ? 'online' : 'local';
    } catch {
      return 'offline';
    }
  }

  // ---------- Điều khiển ----------

  private bindInput(canvas: HTMLCanvasElement): void {
    const point = (e: PointerEvent) => this.renderer.pickGround(e.clientX, e.clientY);

    canvas.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (this.machine.current !== 'playing' || !this.world) return;
      e.preventDefault();
      const p = point(e);
      if (!p) return;
      if (this.armed) {
        this.world.fireSecondary(this.armed, p.x, p.z);
        this.armed = null;
        return;
      }
      this.pointerDown = true;
      canvas.setPointerCapture(e.pointerId);
      this.world.setMoveTarget(p.x, p.z);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.pointerDown || this.machine.current !== 'playing' || !this.world) return;
      const p = point(e);
      if (p) this.world.setMoveTarget(p.x, p.z);
    });
    const release = () => {
      this.pointerDown = false;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const key = e.key.toLowerCase();
      if (MOVE_KEYS[key]) {
        this.keys.add(key);
        if (this.machine.current === 'playing') e.preventDefault();
        return;
      }
      if (e.repeat) return;
      const playing = this.machine.current === 'playing';
      if (key === 'escape' || key === 'p') {
        if (playing) this.pause();
        else if (this.machine.current === 'paused') this.resume();
      } else if (!playing) return;
      else if (key === 'g') this.useSecondary('grenade');
      else if (key === 'r') this.useSecondary('rocket');
      else if (key === 'h') this.world?.useMedkit();
      else if (key === ' ' || key === 'f') {
        e.preventDefault();
        this.world?.callAirstrike();
      } else if (key === 'e') this.world?.dismount();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.keys.clear();
        this.pause();
      }
    });
  }

  // ---------- Vòng lặp ----------

  /** Gộp hướng từ bàn phím và joystick. Bàn phím được ưu tiên khi đang nhấn. */
  private applyMoveInput(world: World): void {
    let x = 0;
    let z = 0;
    for (const k of this.keys) {
      x += MOVE_KEYS[k][0];
      z += MOVE_KEYS[k][1];
    }
    if (x === 0 && z === 0) {
      const j = this.hud.joystick.value;
      x = j.x;
      z = j.y;
    }
    world.setMoveInput(x, z);
  }

  private frame(now: number): void {
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const world = this.world;
    const screen = this.machine.current;

    if (world && screen === 'playing') {
      this.applyMoveInput(world);
      this.stepper.advance(dt, (step) => world.update(step));
      const events = world.drainEvents();
      const wave = events.find((e) => e.type === 'survivalWave' || e.type === 'waveCleared');
      if (wave && (wave.type === 'survivalWave' || wave.type === 'waveCleared')) {
        this.hud.showBanner(wave.type === 'survivalWave' ? `${t('wave')} ${wave.wave}!` : `${t('waveCleared')} ${wave.wave}`);
      } else if (events.some((e) => e.type === 'bombPlanted')) this.hud.showBanner(t('bombPlanted'));
      else if (events.some((e) => e.type === 'reinforce')) this.hud.showBanner(t('reinforce'));
      this.renderer.handleEvents(events, world);
      this.audio.playEvents(events);
      const a = world.anchor();
      const units = world.playerUnits();
      this.haptics.play(
        events,
        (x, z) => !!a && Math.hypot(a.x - x, a.z - z) <= 9,
        (x, z) => units.some((u) => Math.hypot(u.x - x, u.z - z) <= u.radius + 0.3),
      );
      this.renderer.render(world, dt);
      const d = this.save.data;
      this.hud.update(world, { xp: d.xp, coins: d.coins, gems: d.gems }, this.armed !== null, dt);
      if (world.status !== 'playing') {
        if (this.endTimer < 0) this.endTimer = END_DELAY;
        this.endTimer -= dt;
        if (this.endTimer <= 0) {
          this.endTimer = -1;
          this.finishLevel(world);
        }
      }
    } else if (world && (screen === 'paused' || screen === 'result' || (screen === 'settings' && this.settingsFrom === 'paused'))) {
      // Giữ khung hình cuối, hệ hạt vẫn chạy ở màn kết quả.
      this.renderer.render(world, screen === 'result' ? dt : 0);
    }
    requestAnimationFrame((t) => this.frame(t));
  }
}
