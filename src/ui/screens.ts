import type { Screen } from '../core/screens';
import { LEVELS } from '../data/levels';
import { SKILLS, canBuySkill, skillCost, skillById } from '../data/skills';
import type { SkillDef } from '../data/skills';
import { WEAPONS } from '../data/weapons';
import { SQUAD_TINTS } from '../engine/renderer';
import { levelFromXp } from '../game/progression';
import { availableWeapons } from '../game/stats';
import type { Result } from '../game/world';
import type { Board, LeaderboardService } from '../services/leaderboard';
import type { SaveService } from '../services/save';
import { h } from './dom';
import { DIFFICULTIES } from '../data/difficulty';
import type { DifficultyId } from '../data/difficulty';
import { formatTime, t } from './i18n';
import { icon, portrait } from './icons';
import type { AchievementDef } from '../data/achievements';
import type { DailyDef } from '../data/dailies';
import { claimLogin, loginState } from '../game/meta';
import { deployedRecords } from '../game/roster';
import { barracks, hasClaimable, missions, shop, soldierPortrait, today } from './metaScreens';
import type { MetaContext } from './metaScreens';

export type MatchKind = 'campaign' | 'survival' | 'daily' | 'random' | 'tutorial';

export interface ResultView {
  result: Result;
  kind: MatchKind;
  levelIndex: number;
  levelName: string;
  prisonerTotal: number;
  /** Có được gửi điểm lên bảng xếp hạng không (chiến dịch khi thắng, Sinh tồn luôn được). */
  canSubmit: boolean;
  /** Sinh tồn: số đợt đã vượt qua và kỷ lục. */
  survivalWave?: number;
  survivalBest?: number;
  /** Thử thách hằng ngày: lần đầu hoàn thành trong ngày (được thưởng thêm). */
  dailyBonus?: boolean;
  tutorial?: boolean;
  earned: number;
  gemsEarned: number;
  xpEarned: number;
  levelBefore: number;
  levelAfter: number;
  isLast: boolean;
  soldierLevelUps: Array<{ name: string; level: number }>;
  missionsDone: DailyDef[];
  achievements: AchievementDef[];
}

export interface UiActions {
  navigate(to: Screen): void;
  startLevel(index: number): void;
  startSpecial(kind: 'survival' | 'daily' | 'random' | 'tutorial'): void;
  resume(): void;
  restart(): void;
  nextLevel(): void;
  quitToMenu(): void;
  openSettings(from: 'menu' | 'paused'): void;
  closeSettings(): void;
  applySettings(): void;
  resetProgress(): void;
  submitScore(name: string): Promise<'online' | 'local' | 'invalid' | 'offline'>;
  click(): void;
  /** Số chỗ trong đội hiện tại (để doanh trại biết lính nào được ra trận). */
  squadSlots(): number;
}

/** Dựng các màn hình menu. Mọi văn bản đều đi qua textContent. */
export class Screens {
  readonly root = h('div', { class: 'screens' });

  constructor(
    private readonly save: SaveService,
    private readonly leaderboard: LeaderboardService,
    private readonly actions: UiActions,
  ) {}

  clear(): void {
    this.root.replaceChildren();
    this.root.classList.add('hidden');
  }

  /** Màn hình tải model lúc khởi động. Trả về hàm cập nhật tiến độ (0..1). */
  loading(): (k: number) => void {
    const fill = h('div', { class: 'fill' });
    const pct = h('div', { class: 'muted small' }, '0%');
    this.mount(
      h('div', { class: 'panel center' },
        h('h1', {}, t('title')),
        h('p', { class: 'muted' }, t('loadingAssets')),
        h('div', { class: 'progress' }, fill),
        pct,
      ),
    );
    return (k) => {
      fill.style.width = `${Math.round(k * 100)}%`;
      pct.textContent = `${Math.round(k * 100)}%`;
    };
  }

  private mount(...nodes: Node[]): void {
    this.root.replaceChildren(...nodes);
    this.root.classList.remove('hidden');
    this.root.scrollTop = 0;
  }

  private btn(label: string, onClick: () => void, cls = ''): HTMLButtonElement {
    return h('button', {
      class: `btn ${cls}`.trim(),
      onclick: () => {
        this.actions.click();
        onClick();
      },
    }, label);
  }

  /** Thanh trên của menu: chân dung, cấp độ, kinh nghiệm, tiền và kim cương (giống HUD trong trận). */
  private topBar(): HTMLElement {
    const d = this.save.data;
    const lv = levelFromXp(d.xp);
    const xpFill = h('div', { class: 'fill' });
    xpFill.style.width = `${lv.need > 0 ? Math.round((lv.into / lv.need) * 100) : 100}%`;
    const pill = (name: 'coin' | 'gem', value: number) => {
      const plus = h('button', { class: 'cur-plus', 'aria-label': t('skills'), onclick: () => this.actions.navigate('skills') });
      plus.append(icon('plus'));
      return h('div', { class: `hud-currency ${name}` }, icon(name, 'cur-icon'), h('span', { class: 'cur-value' }, String(value)), plus);
    };
    const lead = deployedRecords(d, 1)[0];
    return h('div', { class: 'topbar' },
      h('div', { class: 'hud-profile' },
        h('div', { class: 'portrait-slot' }, lead ? soldierPortrait(lead) : portrait(SQUAD_TINTS[0])),
        h('div', { class: 'profile-info' },
          h('div', { class: 'lv' }, `${t('playerLevel')} ${lv.level}`),
          h('div', { class: 'xpbar' }, xpFill),
          h('div', { class: 'xp-text' }, lv.need > 0 ? `${lv.into} / ${lv.need} XP` : 'MAX'),
        ),
      ),
      h('div', { class: 'hud-currencies' }, pill('coin', d.coins), pill('gem', d.gems)),
    );
  }

  show(screen: Screen, ctx: { settingsFrom?: 'menu' | 'paused'; result?: ResultView } = {}): void {
    // Màn tạm dừng và kết quả là lớp phủ trong suốt, để vẫn thấy trận đấu phía sau.
    this.root.classList.remove('overlay');
    switch (screen) {
      case 'menu': return this.menu();
      case 'levels': return this.levels();
      case 'skills': return this.skills();
      case 'leaderboard': return void this.board();
      case 'settings': return this.settings(ctx.settingsFrom ?? 'menu');
      case 'paused': return this.pause();
      case 'result': return ctx.result ? this.resultScreen(ctx.result) : this.clear();
      case 'playing': return this.clear();
      case 'barracks':
      case 'missions':
      case 'shop':
        return this.meta(screen);
    }
  }

  private metaContext(screen: 'barracks' | 'missions' | 'shop'): MetaContext {
    return {
      save: this.save,
      slots: this.actions.squadSlots(),
      btn: (label, onClick, cls = '') => this.btn(label, onClick, cls),
      refresh: () => this.meta(screen),
      click: () => this.actions.click(),
      openShop: () => this.actions.navigate('shop'),
    };
  }

  private meta(screen: 'barracks' | 'missions' | 'shop'): void {
    const ctx = this.metaContext(screen);
    const body = screen === 'barracks' ? barracks(ctx) : screen === 'missions' ? missions(ctx) : shop(ctx);
    body.append(this.btn(t('back'), () => this.actions.navigate('menu')));
    // Giữ vị trí cuộn khi dựng lại sau khi bấm nút.
    const scroll = this.root.scrollTop;
    this.mount(this.topBar(), body);
    this.root.scrollTop = scroll;
  }

  private menu(): void {
    const team = deployedRecords(this.save.data, 3);
    const faces = team.map((r) => soldierPortrait(r));
    // Người dẫn đầu đứng giữa và to hơn.
    if (faces.length >= 2) [faces[0], faces[1]] = [faces[1], faces[0]];
    const squad = h('div', { class: 'menu-squad' }, ...faces);
    const missionsBtn = this.btn(t('missions'), () => this.actions.navigate('missions'));
    if (hasClaimable(this.save)) missionsBtn.append(h('span', { class: 'dot', 'aria-label': t('claim') }));
    const login = loginState(this.save.data, today());
    const loginPopup = login.canClaim
      ? h('div', { class: 'login-popup' },
        h('div', { class: 'card-title' }, `${t('loginReward')}: ${t('day')} ${login.day}`),
        h('div', { class: 'rewards' },
          login.reward.coins > 0 ? h('div', { class: 'reward' }, icon('coin', 'cur-icon'), `+${login.reward.coins}`) : null,
          login.reward.gems > 0 ? h('div', { class: 'reward' }, icon('gem', 'cur-icon'), `+${login.reward.gems}`) : null),
        this.btn(t('claim'), () => {
          claimLogin(this.save.data, today());
          this.save.save();
          this.menu();
        }, 'primary'))
      : null;
    const tutorialPrompt = this.save.data.tutorialDone
      ? null
      : h('div', { class: 'login-popup' },
        h('div', { class: 'card-title' }, t('firstTime')),
        h('p', { class: 'muted small' }, t('firstTimeDesc')),
        this.btn(t('startTutorial'), () => this.actions.startSpecial('tutorial'), 'primary'));
    this.mount(
      this.topBar(),
      h('div', { class: 'panel center menu' },
        squad,
        h('h1', {}, t('title')),
        h('p', { class: 'muted' }, t('subtitle')),
        tutorialPrompt,
        loginPopup,
        this.btn(t('play'), () => this.actions.navigate('levels'), 'primary big'),
        h('div', { class: 'row' },
          this.btn(t('barracks'), () => this.actions.navigate('barracks')),
          missionsBtn,
          this.btn(t('shop'), () => this.actions.navigate('shop')),
        ),
        h('div', { class: 'row' },
          this.btn(t('skills'), () => this.actions.navigate('skills')),
          this.btn(t('leaderboard'), () => this.actions.navigate('leaderboard')),
          this.btn(t('settings'), () => this.actions.openSettings('menu')),
        ),
        h('p', { class: 'muted small' }, t('keysHint')),
      ),
    );
  }

  private levels(): void {
    const d = this.save.data;
    const cards = LEVELS.map((lv, i) => {
      const unlocked = i < d.unlockedLevels;
      const stars = d.stars[lv.id] ?? 0;
      const best = d.bestScores[lv.id];
      const starRow = h('div', { class: 'stars' });
      for (let k = 0; k < 3; k++) starRow.append(icon('star', k < stars ? 'star on' : 'star off'));
      const card = h('div', { class: `card ${unlocked ? '' : 'locked'}` },
        h('div', { class: 'card-num' }, String(i + 1)),
        h('div', { class: 'card-title' }, lv.name),
        starRow,
        h('p', { class: 'small squad-count' }, `${t('squadCount')}: ${lv.squad}`),
        h('p', { class: 'muted small' }, unlocked ? lv.briefing : t('locked')),
        unlocked && best !== undefined ? h('p', { class: 'small' }, `${t('bestScore')}: ${best}`) : null,
        unlocked ? this.btn(t('start'), () => this.actions.startLevel(i), 'primary') : icon('lock', 'lock'),
      );
      card.style.setProperty('--theme', `#${lv.theme.ground.toString(16).padStart(6, '0')}`);
      return card;
    });
    const dailyDone = d.dailyChallengeDone === today();
    const special = (title: string, desc: string, extra: string, cls: string, onStart: () => void) =>
      h('div', { class: `card special ${cls}` },
        h('div', { class: 'card-title' }, title),
        h('p', { class: 'muted small' }, desc),
        extra ? h('p', { class: 'small' }, extra) : null,
        this.btn(t('start'), onStart, 'primary'));
    this.mount(
      this.topBar(),
      h('div', { class: 'panel wide' },
        h('h2', {}, t('levels')),
        h('div', { class: 'row' }, this.weaponPicker(), this.btn(t('barracks'), () => this.actions.navigate('barracks'), 'small')),
        this.difficultyPicker(() => this.levels()),
        h('h3', {}, t('specialModes')),
        h('div', { class: 'cards' },
          special(t('survival'), t('survivalDesc'), d.survivalBest > 0 ? `${t('bestWave')}: ${d.survivalBest}` : '', 'survival', () => this.actions.startSpecial('survival')),
          special(t('dailyChallenge'), t('dailyChallengeDesc'), dailyDone ? `✔ ${t('dailyDoneToday')}` : t('dailyReward'), 'daily', () => this.actions.startSpecial('daily')),
          special(t('randomMission'), t('randomDesc'), '', 'random', () => this.actions.startSpecial('random')),
          special(t('tutorial'), t('tutorialDesc'), d.tutorialDone ? `✔ ${t('tutorialDone')}` : '', 'tutorial', () => this.actions.startSpecial('tutorial')),
        ),
        h('h3', {}, t('campaign')),
        h('div', { class: 'cards' }, ...cards),
        this.btn(t('back'), () => this.actions.navigate('menu')),
      ),
    );
  }

  /** Chọn độ khó (Dễ, Thường, Khó), áp dụng cho trận tiếp theo. */
  private difficultyPicker(refresh: () => void): HTMLElement {
    const d = this.save.data;
    const row = h('div', { class: 'row' }, h('span', { class: 'muted' }, `${t('difficulty')}:`));
    for (const id of ['easy', 'normal', 'hard'] as DifficultyId[]) {
      row.append(this.btn(DIFFICULTIES[id].name, () => {
        d.difficulty = id;
        this.save.save();
        refresh();
      }, id === d.difficulty ? 'primary small' : 'small'));
    }
    row.append(h('span', { class: 'muted small' }, DIFFICULTIES[d.difficulty].desc));
    return row;
  }

  private weaponPicker(): HTMLElement {
    const owned = availableWeapons(this.save.data.skills);
    const row = h('div', { class: 'row' }, h('span', { class: 'muted' }, `${t('weapon')}:`));
    for (const id of owned) {
      row.append(this.btn(WEAPONS[id].name, () => {
        this.save.data.weapon = id;
        this.save.save();
        this.levels();
      }, id === this.save.data.weapon ? 'primary small' : 'small'));
    }
    return row;
  }

  private skillRow(s: SkillDef): HTMLElement {
    const d = this.save.data;
    const lvl = d.skills[s.id] ?? 0;
    const cost = skillCost(s, lvl);
    const check = canBuySkill(d.skills, d, s.id);
    const req = s.requires ? skillById(s.requires.id) : undefined;
    const buy = h('button', {
      class: `btn small ${s.currency === 'gem' ? 'gem' : 'primary'}`,
      disabled: !check.ok,
      onclick: () => {
        if (this.save.buySkill(s.id)) {
          this.actions.click();
          this.skills();
        }
      },
    });
    if (cost === null) buy.textContent = t('maxed');
    else if (check.reason === 'locked' && req && s.requires) buy.textContent = `${t('needs')} ${req.name} ${t('level')} ${s.requires.level}`;
    else buy.append(icon(s.currency, 'btn-icon'), String(cost));
    return h('div', { class: 'skill' },
      h('div', {},
        h('div', { class: 'card-title' }, `${s.name} (${lvl}/${s.maxLevel})`),
        h('div', { class: 'muted small' }, s.desc),
        h('div', { class: 'pips' }, ...Array.from({ length: s.maxLevel }, (_, i) => h('span', { class: i < lvl ? 'pip on' : 'pip' }))),
      ),
      buy,
    );
  }

  private skills(): void {
    this.mount(
      this.topBar(),
      h('div', { class: 'panel wide' },
        h('h2', {}, t('skillsTitle')),
        h('h3', {}, t('coinSkills')),
        h('div', { class: 'skills' }, ...SKILLS.filter((s) => s.currency === 'coin').map((s) => this.skillRow(s))),
        h('h3', { class: 'gem-title' }, t('gemSkills')),
        h('div', { class: 'skills' }, ...SKILLS.filter((s) => s.currency === 'gem').map((s) => this.skillRow(s))),
        this.btn(t('back'), () => this.actions.navigate('menu')),
      ),
    );
  }

  private async board(which: Board = 'campaign'): Promise<void> {
    const body = h('div', { class: 'muted' }, t('loading'));
    const tab = (b: Board, label: string) => this.btn(label, () => void this.board(b), b === which ? 'primary small' : 'small');
    this.mount(
      this.topBar(),
      h('div', { class: 'panel wide' },
        h('h2', {}, t('leaderboard')),
        h('div', { class: 'row' }, tab('campaign', t('campaign')), tab('survival', t('survival'))),
        h('p', { class: 'muted small' }, this.leaderboard.source === 'firestore' ? t('onlineBoard') : t('localBoard')),
        body,
        this.btn(t('back'), () => this.actions.navigate('menu')),
      ),
    );
    try {
      const list = await this.leaderboard.top(20, which);
      if (list.length === 0) {
        body.textContent = t('empty');
        return;
      }
      const table = h('table', { class: 'table' },
        h('tr', {}, h('th', {}, t('rank')), h('th', {}, t('player')), h('th', {}, t('mission')), h('th', {}, t('score'))),
        ...list.map((e, i) => {
          const idx = LEVELS.findIndex((l) => l.id === e.levelId);
          const where = e.levelId === 'survival' ? t('survival') : idx >= 0 ? LEVELS[idx].name : e.levelId;
          return h('tr', {},
            h('td', {}, String(i + 1)), h('td', {}, e.name), h('td', {}, where), h('td', {}, String(e.score)));
        }),
      );
      body.replaceChildren(table);
    } catch {
      body.textContent = t('empty');
    }
  }

  private settings(from: 'menu' | 'paused'): void {
    const s = this.save.data.settings;
    const vol = h('input', { type: 'range', min: 0, max: 100, value: Math.round(s.volume * 100) });
    vol.addEventListener('input', () => {
      s.volume = Number(vol.value) / 100;
      this.save.save();
      this.actions.applySettings();
    });
    const mute = h('input', { type: 'checkbox', checked: s.muted });
    mute.addEventListener('change', () => {
      s.muted = mute.checked;
      this.save.save();
      this.actions.applySettings();
    });
    const quality = h('select', {},
      h('option', { value: 'ultra' }, t('qualityUltra')),
      h('option', { value: 'high' }, t('qualityHigh')),
      h('option', { value: 'low' }, t('qualityLow')),
    );
    quality.value = s.quality;
    quality.addEventListener('change', () => {
      s.quality = quality.value === 'low' || quality.value === 'ultra' ? quality.value : 'high';
      this.save.save();
      this.actions.applySettings();
    });
    const toggle = (key: 'vibration' | 'leftHanded') => {
      const el = h('input', { type: 'checkbox', checked: s[key] });
      el.addEventListener('change', () => {
        s[key] = el.checked;
        this.save.save();
        this.actions.applySettings();
      });
      return el;
    };
    this.mount(
      h('div', { class: 'panel center' },
        h('h2', {}, t('settings')),
        h('label', { class: 'field' }, t('volume'), vol),
        h('label', { class: 'field' }, t('mute'), mute),
        h('label', { class: 'field' }, t('quality'), quality),
        h('label', { class: 'field' }, t('vibration'), toggle('vibration')),
        h('label', { class: 'field' }, t('leftHanded'), toggle('leftHanded')),
        from === 'menu' ? this.difficultyPicker(() => this.settings(from)) : null,
        from === 'menu'
          ? this.btn(t('resetProgress'), () => {
            if (window.confirm(t('confirmReset'))) {
              this.actions.resetProgress();
              this.settings(from);
            }
          }, 'danger small')
          : null,
        this.btn(t('back'), () => this.actions.closeSettings()),
      ),
    );
  }

  private pause(): void {
    this.root.classList.add('overlay');
    this.mount(
      h('div', { class: 'panel center' },
        h('h2', {}, t('paused')),
        this.btn(t('resume'), () => this.actions.resume(), 'primary big'),
        this.btn(t('restart'), () => this.actions.restart()),
        this.btn(t('settings'), () => this.actions.openSettings('paused')),
        this.btn(t('toLevels'), () => this.actions.navigate('levels')),
        this.btn(t('quit'), () => this.actions.quitToMenu()),
      ),
    );
  }

  private resultScreen(view: ResultView): void {
    const r = view.result;
    const survival = view.kind === 'survival';
    const status = h('p', { class: 'muted small' });
    const input = h('input', {
      type: 'text', maxLength: 16, placeholder: t('yourName'), value: this.save.data.playerName, 'aria-label': t('yourName'),
    });
    const send = this.btn(t('submitScore'), () => {
      send.setAttribute('disabled', '');
      void this.actions.submitScore(input.value).then((res) => {
        const msg = { online: t('scoreSent'), local: t('scoreSavedLocal'), offline: t('scoreFailed'), invalid: t('nameRequired') }[res];
        status.textContent = msg;
        if (res === 'invalid') send.removeAttribute('disabled');
      });
    }, 'small');
    const lines: Array<[string, string]> = [
      [t('score'), String(r.score)],
      [t('kills'), String(r.kills)],
      [t('survivors'), String(r.survivors)],
      [t('time'), formatTime(r.time)],
    ];
    if (view.prisonerTotal > 0) lines.splice(2, 0, [t('rescued'), `${r.rescued}/${view.prisonerTotal}`]);
    if (survival) lines.unshift([t('wavesSurvived'), String(view.survivalWave ?? 0)], [t('bestWave'), String(view.survivalBest ?? 0)]);
    const starRow = h('div', { class: 'stars big' });
    for (let k = 0; k < 3; k++) starRow.append(icon('star', k < r.stars ? 'star on' : 'star off'));
    const rewards = h('div', { class: 'rewards' },
      h('div', { class: 'reward' }, icon('coin', 'cur-icon'), `+${view.earned}`),
      h('div', { class: 'reward' }, icon('gem', 'cur-icon'), `+${view.gemsEarned}`),
      h('div', { class: 'reward xp' }, `+${view.xpEarned} XP`),
    );
    this.root.classList.add('overlay');
    this.mount(
      h('div', { class: 'panel center' },
        h('h2', { class: r.won || survival ? 'win' : 'lose' }, survival ? t('survivalOver') : r.won ? t('victory') : t('defeat')),
        h('p', { class: 'muted small' }, view.levelName),
        r.won ? starRow : null,
        view.dailyBonus ? h('div', { class: 'news achievement-new' }, `${t('dailyChallenge')}: ${t('dailyReward')}`) : null,
        survival && (view.survivalWave ?? 0) > 0 && view.survivalWave === view.survivalBest ? h('div', { class: 'levelup' }, t('newRecord')) : null,
        view.levelAfter > view.levelBefore ? h('div', { class: 'levelup' }, `${t('levelUp')} ${t('playerLevel')} ${view.levelAfter}`) : null,
        rewards,
        ...this.resultNews(view),
        h('table', { class: 'table small' }, ...lines.map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, v)))),
        view.canSubmit ? h('div', { class: 'row' }, input, send) : null,
        view.canSubmit ? status : null,
        r.won && !view.isLast
          ? this.btn(view.kind === 'random' ? t('anotherRandom') : view.kind === 'tutorial' ? t('toFirstLevel') : t('nextLevel'), () => this.actions.nextLevel(), 'primary big')
          : null,
        this.btn(t('restart'), () => this.actions.restart(), r.won ? '' : 'primary big'),
        h('div', { class: 'row' },
          this.btn(t('skills'), () => this.actions.navigate('skills')),
          this.btn(t('barracks'), () => this.actions.navigate('barracks')),
          this.btn(t('toLevels'), () => this.actions.navigate('levels')),
        ),
      ),
    );
  }

  /** Tin mới sau trận: lính lên cấp, nhiệm vụ hằng ngày hoàn thành, thành tích mới. */
  private resultNews(view: ResultView): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const u of view.soldierLevelUps) out.push(h('div', { class: 'news' }, `${u.name} ${t('levelUp')} ${t('level')} ${u.level}`));
    for (const m of view.missionsDone) out.push(h('div', { class: 'news mission' }, `${t('missionDone')}: ${m.text.replace('{n}', String(m.target))}`));
    for (const a of view.achievements) {
      const el = h('div', { class: 'news achievement-new' }, icon('star', 'btn-icon'), `${t('newAchievement')}: ${a.name}`);
      el.append(icon('gem', 'btn-icon'), `+${a.gems}`);
      out.push(el);
    }
    return out;
  }
}
