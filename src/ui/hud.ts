import { SQUAD_TINTS } from '../engine/renderer';
import { levelFromXp } from '../game/progression';
import { TUTORIAL_STEPS, tutorialInfo } from '../game/systems/tutorial';
import { ROLES } from '../data/roles';
import type { ObjectiveStatus, World } from '../game/world';
import { h } from './dom';
import { formatTime, t } from './i18n';
import { icon, portrait } from './icons';
import { Joystick } from './joystick';
import { Minimap } from './minimap';

export interface HudActions {
  pause(): void;
  grenade(): void;
  rocket(): void;
  medkit(): void;
  airstrike(): void;
  dismount(): void;
  /** Gọi khi người chơi bắt đầu chạm joystick (để mở khóa âm thanh). */
  touch(): void;
}

/** Thông tin ngoài màn chơi cần hiển thị trên HUD. */
export interface HudProfile {
  xp: number;
  coins: number;
  gems: number;
}

const objectiveLabel = (o: ObjectiveStatus) => t(`obj_${o.type}` as 'obj_killAll');

/** Định dạng tiến độ của mục tiêu: phần trăm cho hộ tống, số giây cho phòng thủ, đếm cho các loại khác. */
function objectiveCount(o: ObjectiveStatus): string {
  if (o.type === 'escort') return `${o.current}%`;
  if (o.type === 'defend') return `${o.current} / ${o.total} ${t('seconds')}`;
  if (o.total > 1 || o.type === 'killAll' || o.type === 'bomb') return `${o.current} / ${o.total}`;
  return o.done ? '✔' : '';
}

function roundButton(name: 'grenade' | 'medkit' | 'rocket' | 'dismount', label: string, onClick: () => void): HTMLButtonElement {
  const b = h('button', { class: `hud-round ${name}`, 'aria-label': label, onclick: onClick });
  b.append(icon(name, 'round-icon'), h('span', { class: 'badge' }));
  return b;
}

/** HUD phủ lên canvas theo bố cục của thiết kế. Chỉ ghi vào DOM khi giá trị thay đổi. */
export class Hud {
  readonly root: HTMLElement;
  readonly joystick: Joystick;
  private readonly minimap = new Minimap();
  private readonly levelText = h('div', { class: 'lv' });
  private readonly xpFill = h('div', { class: 'fill' });
  private readonly leaderPortrait = h('div', { class: 'portrait-slot' });
  private readonly squad = h('div', { class: 'hud-squad' });
  private readonly objText = h('span', { class: 'obj-text' });
  private readonly objCount = h('span', { class: 'obj-count' });
  private readonly objExtra = h('div', { class: 'obj-extra' });
  private readonly bossBar = h('div', { class: 'hud-boss hidden' });
  private readonly bossFill = h('div', { class: 'fill' });
  private readonly bossName = h('span');
  private readonly coinText = h('span', { class: 'cur-value' });
  private readonly gemText = h('span', { class: 'cur-value' });
  private readonly timer = h('div', { class: 'hud-timer' });
  private readonly hint = h('div', { class: 'hud-hint hidden' }, t('armedHint'));
  private readonly tutorial = h('div', { class: 'hud-tutorial' }, t('tapHint'));
  private readonly btnGrenade: HTMLButtonElement;
  private readonly btnMedkit: HTMLButtonElement;
  private readonly btnRocket: HTMLButtonElement;
  private readonly btnDismount: HTMLButtonElement;
  private readonly btnSpecial: HTMLButtonElement;
  private readonly cache = new Map<string, string>();
  private members: Array<{ el: HTMLElement; fill: HTMLElement; shield: HTMLElement }> = [];
  private readonly banner = h('div', { class: 'hud-banner hidden', role: 'status' });
  private bannerTime = 0;
  private readonly vehicleBar = h('div', { class: 'member vehicle hidden' }, h('div', { class: 'bar' }, h('div', { class: 'fill' })));

  constructor(actions: HudActions) {
    this.joystick = new Joystick(() => actions.touch());
    const pauseBtn = h('button', { class: 'hud-square', 'aria-label': t('paused'), onclick: () => actions.pause() });
    pauseBtn.append(icon('pause'));
    const profile = h('div', { class: 'hud-profile' },
      this.leaderPortrait,
      h('div', { class: 'profile-info' }, this.levelText, h('div', { class: 'xpbar' }, this.xpFill)),
    );
    const objective = h('div', { class: 'hud-objective' }, icon('star', 'obj-star'), this.objText, this.objCount);
    const currency = (name: 'coin' | 'gem', value: HTMLElement) => {
      const plus = h('span', { class: 'cur-plus' });
      plus.append(icon('plus'));
      return h('div', { class: `hud-currency ${name}` }, icon(name, 'cur-icon'), value, plus);
    };
    this.bossBar.append(this.bossName, h('div', { class: 'bar' }, this.bossFill));

    this.btnGrenade = roundButton('grenade', t('grenade'), () => actions.grenade());
    this.btnMedkit = roundButton('medkit', t('medkit'), () => actions.medkit());
    this.btnRocket = roundButton('rocket', t('rocket'), () => actions.rocket());
    this.btnDismount = roundButton('dismount', t('dismount'), () => actions.dismount());
    this.btnSpecial = h('button', { class: 'hud-special', 'aria-label': t('airstrike'), onclick: () => actions.airstrike() });
    this.btnSpecial.append(icon('airstrike', 'special-icon'), h('span', { class: 'special-cd' }));

    this.root = h(
      'div',
      { class: 'hud hidden' },
      h('div', { class: 'hud-tl' }, pauseBtn, profile),
      this.squad,
      h('div', { class: 'hud-top' }, objective, this.objExtra, this.bossBar),
      h('div', { class: 'hud-tr' }, h('div', { class: 'hud-currencies' }, currency('coin', this.coinText), currency('gem', this.gemText)), this.minimap.canvas, this.timer),
      this.joystick.root,
      this.tutorial,
      this.hint,
      this.banner,
      h('div', { class: 'hud-actions' }, this.btnDismount, this.btnRocket, this.btnGrenade, this.btnMedkit, this.btnSpecial),
    );
  }

  show(): void {
    this.root.classList.remove('hidden');
  }

  /** Bố cục cho người thuận tay trái: joystick bên phải, các nút hành động bên trái. */
  setLeftHanded(on: boolean): void {
    this.root.classList.toggle('lefty', on);
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.joystick.reset();
  }

  /** Dựng lại các thành phần phụ thuộc vào màn chơi. */
  reset(world: World): void {
    this.cache.clear();
    this.joystick.reset();
    const lead = world.soldiers[0];
    this.leaderPortrait.replaceChildren(portrait(lead?.tint ?? SQUAD_TINTS[0], lead?.headgear === 'beret' ? 'beret' : 'helmet'));
    this.members = world.soldiers.map((s) => {
      const fill = h('div', { class: 'fill' });
      const shield = icon('shield', 'member-shield hidden');
      const role = ROLES[s.role];
      const el = h('div', { class: 'member', title: `${s.name ? `${s.name} · ` : ''}${role.name}: ${role.desc}` },
        h('div', { class: 'member-face' },
          portrait(s.tint, s.headgear === 'beret' ? 'beret' : 'helmet'),
          icon(`role_${s.role}`, 'role-badge'),
          shield),
        h('div', { class: 'bar' }, fill));
      return { el, fill, shield };
    });
    this.squad.replaceChildren(...this.members.map((m) => m.el), this.vehicleBar);
    this.tutorial.classList.remove('hidden', 'step');
    this.tutorial.textContent = t('tapHint');
    this.btnRocket.classList.toggle('hidden', world.stats.rocketCap === 0);
    this.minimap.update(world, 0, true);
  }

  private setText(key: string, el: HTMLElement, text: string): void {
    if (this.cache.get(key) === text) return;
    this.cache.set(key, text);
    el.textContent = text;
  }

  private setClass(key: string, el: HTMLElement, cls: string, on: boolean): void {
    const v = String(on);
    if (this.cache.get(key) === v) return;
    this.cache.set(key, v);
    el.classList.toggle(cls, on);
  }

  private setWidth(key: string, el: HTMLElement, frac: number): void {
    const pct = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`;
    if (this.cache.get(key) === pct) return;
    this.cache.set(key, pct);
    el.style.width = pct;
  }

  /** Hiện dòng thông báo lớn giữa màn hình trong vài giây. */
  showBanner(text: string, seconds = 2.2): void {
    this.banner.textContent = text;
    this.banner.classList.remove('hidden');
    // Khởi động lại hiệu ứng xuất hiện.
    this.banner.classList.remove('pop');
    void this.banner.offsetWidth;
    this.banner.classList.add('pop');
    this.bannerTime = seconds;
  }

  update(world: World, profile: HudProfile, armed: boolean, dt: number): void {
    // Cấp độ tính cả kinh nghiệm đang kiếm trong màn để thanh kinh nghiệm chạy ngay khi hạ địch.
    const lv = levelFromXp(profile.xp + world.xpGained);
    this.setText('lv', this.levelText, `${t('playerLevel')} ${lv.level}`);
    this.setWidth('xp', this.xpFill, lv.need > 0 ? lv.into / lv.need : 1);

    world.soldiers.forEach((s, i) => {
      const m = this.members[i];
      if (!m) return;
      this.setWidth(`s${i}`, m.fill, s.alive ? s.hp / s.maxHp : 0);
      this.setClass(`sl${i}`, m.fill, 'low', s.alive && s.hp / s.maxHp < 0.35);
      this.setClass(`sd${i}`, m.el, 'dead', !s.alive);
      this.setClass(`sc${i}`, m.shield, 'hidden', !(s.alive && s.inCover));
    });
    if (this.bannerTime > 0) {
      this.bannerTime -= dt;
      if (this.bannerTime <= 0) this.banner.classList.add('hidden');
    }
    const v = world.boarded;
    this.setClass('vb', this.vehicleBar, 'hidden', !v);
    if (v) this.setWidth('vh', this.vehicleBar.querySelector('.fill') as HTMLElement, v.hp / v.maxHp);

    const objs = world.objectives();
    const current = objs.find((o) => !o.done && o.active) ?? objs[objs.length - 1];
    const sv = world.survival;
    const tut = tutorialInfo(world);
    if (world.tutorial) {
      // Huấn luyện: hướng dẫn của bước hiện tại luôn hiện, ô mục tiêu đếm số bước.
      this.setText('objt', this.objText, t('tutorial'));
      this.setText('objc', this.objCount, `${Math.min(TUTORIAL_STEPS.length, (tut?.index ?? TUTORIAL_STEPS.length) + 1)} / ${TUTORIAL_STEPS.length}`);
      this.setText('tutText', this.tutorial, tut ? tut.step.text : t('tutorialDone'));
      this.setClass('tut', this.tutorial, 'hidden', false);
      this.setClass('tutStep', this.tutorial, 'step', true);
    } else if (sv) {
      // Sinh tồn: "Đợt 3 · còn 7 địch", lúc nghỉ thì đếm ngược tới đợt sau.
      const left = world.enemies.filter((e) => e.alive && e.original).length + world.pendingWaveEnemies();
      this.setText('objt', this.objText, sv.phase === 'break' ? `${t('nextWaveIn')} ${Math.ceil(sv.timer)} ${t('seconds')}` : `${t('wave')} ${sv.wave}`);
      this.setText('objc', this.objCount, sv.phase === 'break' ? `${t('wave')} ${sv.wave + 1}` : `${t('enemiesLeft')} ${left}`);
    } else if (current) {
      this.setText('objt', this.objText, objectiveLabel(current));
      this.setText('objc', this.objCount, objectiveCount(current));
    }
    const others = objs.filter((o) => o !== current).map((o) => `${o.done ? '✔' : '•'} ${objectiveLabel(o)} ${o.total > 1 ? objectiveCount(o) : ''}`.trim());
    this.setText('objx', this.objExtra, others.join('   '));

    this.setText('coin', this.coinText, String(profile.coins + world.coinsCollected));
    this.setText('gem', this.gemText, String(profile.gems + world.gemsCollected));
    this.setText('time', this.timer, formatTime(world.time));

    this.setText('g', this.btnGrenade.querySelector('.badge') as HTMLElement, String(world.grenades));
    this.setText('m', this.btnMedkit.querySelector('.badge') as HTMLElement, String(world.medkits));
    this.setText('r', this.btnRocket.querySelector('.badge') as HTMLElement, String(world.rockets));
    this.btnGrenade.toggleAttribute('disabled', world.grenades <= 0);
    this.btnMedkit.toggleAttribute('disabled', world.medkits <= 0);
    this.btnRocket.toggleAttribute('disabled', world.rockets <= 0);
    this.setClass('ga', this.btnGrenade, 'armed', armed);
    this.setClass('dm', this.btnDismount, 'hidden', !world.boarded);
    this.setClass('hint', this.hint, 'hidden', !armed);
    if (world.time > 7 && !world.tutorial) this.setClass('tut', this.tutorial, 'hidden', true);

    // Nút pháo kích: vòng tối dần biến mất khi hồi chiêu xong.
    const cd = world.specialCooldown / world.stats.airstrikeCooldown;
    const deg = `${Math.round(cd * 360)}deg`;
    if (this.cache.get('cd') !== deg) {
      this.cache.set('cd', deg);
      this.btnSpecial.style.setProperty('--cd', deg);
    }
    this.setClass('ready', this.btnSpecial, 'ready', world.specialCooldown <= 0);
    this.setText('cdt', this.btnSpecial.querySelector('.special-cd') as HTMLElement, world.specialCooldown > 0 ? String(Math.ceil(world.specialCooldown)) : '');

    const boss = world.boss();
    const showBoss = !!boss && boss.alive && boss.alert > 0;
    this.setClass('bossShow', this.bossBar, 'hidden', !showBoss);
    if (boss && showBoss) {
      this.setText('bossName', this.bossName, `${t('boss')}: ${boss.def.name}`);
      this.setWidth('bh', this.bossFill, boss.hp / boss.maxHp);
    }
    this.minimap.update(world, dt);
  }
}
