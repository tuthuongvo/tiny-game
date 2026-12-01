import { ACHIEVEMENTS } from '../data/achievements';
import { LOGIN_REWARDS } from '../data/dailies';
import { OUTFITS, outfitById } from '../data/outfits';
import { ROLES } from '../data/roles';
import type { Role } from '../data/roles';
import { buyOutfit, claimDaily, claimLogin, dailyDef, dateKey, ensureDaily, loginState } from '../game/meta';
import {
  MAX_ROSTER, deployedRecords, recruit, recruitCost, setOutfit, setRole, soldierLevel, toggleDeploy,
} from '../game/roster';
import type { SaveService, SoldierRecord } from '../services/save';
import { h } from './dom';
import { t } from './i18n';
import { icon, portrait } from './icons';

export interface MetaContext {
  save: SaveService;
  /** Số chỗ trong đội (theo kỹ năng "Tuyển thêm lính"). */
  slots: number;
  btn(label: string, onClick: () => void, cls?: string): HTMLButtonElement;
  /** Dựng lại màn hình hiện tại sau khi dữ liệu đổi. */
  refresh(): void;
  click(): void;
  openShop(): void;
}

export const today = (): string => dateKey(new Date());

export function soldierPortrait(r: SoldierRecord): HTMLElement {
  const o = outfitById(r.outfit);
  return portrait(o.color, o.headgear === 'beret' ? 'beret' : 'helmet');
}

const rewardText = (r: { coins: number; gems: number }) => {
  const el = h('span', { class: 'reward-inline' });
  if (r.coins > 0) el.append(icon('coin', 'btn-icon'), String(r.coins));
  if (r.gems > 0) el.append(icon('gem', 'btn-icon'), String(r.gems));
  return el;
};

function bar(frac: number): HTMLElement {
  const fill = h('div', { class: 'fill' });
  fill.style.width = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`;
  return h('div', { class: 'xpbar' }, fill);
}

// ---------- Doanh trại ----------

export function barracks(ctx: MetaContext): HTMLElement {
  const d = ctx.save.data;
  const deployed = deployedRecords(d, ctx.slots);
  const order = [...deployed, ...d.roster.filter((r) => !deployed.includes(r))];
  const full = d.roster.length >= MAX_ROSTER;
  const cost = recruitCost(d.roster.length);
  const status = h('p', { class: 'muted small' });
  const recruitBtn = ctx.btn(full ? t('rosterFull') : `${t('recruit')} `, () => {
    const res = recruit(d);
    if (res === 'coins') status.textContent = t('notEnoughCoins');
    else if (res !== 'full') {
      ctx.save.save();
      ctx.refresh();
    }
  }, 'primary');
  if (!full) recruitBtn.append(icon('coin', 'btn-icon'), String(cost));
  recruitBtn.toggleAttribute('disabled', full || d.coins < cost);

  const cards = order.map((r) => {
    const lv = soldierLevel(r.xp);
    const slot = deployed.indexOf(r);
    const roleSel = h('select', { 'aria-label': t('role') },
      ...(Object.keys(ROLES) as Role[]).map((id) => h('option', { value: id }, ROLES[id].name)));
    roleSel.value = r.role;
    roleSel.addEventListener('change', () => {
      setRole(d, r.id, roleSel.value as Role);
      ctx.save.save();
      ctx.refresh();
    });
    const outfitSel = h('select', { 'aria-label': t('outfit') },
      ...d.outfits.map((id) => h('option', { value: id }, outfitById(id).name)));
    outfitSel.value = r.outfit;
    outfitSel.addEventListener('change', () => {
      setOutfit(d, r.id, outfitSel.value);
      ctx.save.save();
      ctx.refresh();
    });
    const badge = r.injured > 0
      ? h('span', { class: 'tag danger' }, t('injured'))
      : slot >= 0 ? h('span', { class: 'tag ok' }, `${t('deployed')} #${slot + 1}`) : h('span', { class: 'tag' }, t('reserve'));
    const toggle = ctx.btn(slot >= 0 ? t('bench') : t('deploy'), () => {
      toggleDeploy(d, r.id, ctx.slots);
      ctx.save.save();
      ctx.refresh();
    }, 'small');
    toggle.toggleAttribute('disabled', r.injured > 0);
    return h('div', { class: `soldier-card ${slot >= 0 ? 'in-squad' : ''}` },
      h('div', { class: 'soldier-head' },
        h('div', { class: 'member-face' }, soldierPortrait(r), icon(`role_${r.role}`, 'role-badge')),
        h('div', {},
          h('div', { class: 'card-title' }, r.name),
          h('div', { class: 'small' }, `${t('level')} ${lv.level}${lv.need > 0 ? ` · ${lv.into}/${lv.need} XP` : ' · MAX'}`),
          bar(lv.need > 0 ? lv.into / lv.need : 1),
          badge,
        ),
      ),
      h('p', { class: 'muted small' }, ROLES[r.role].desc),
      h('label', { class: 'field small' }, t('role'), roleSel),
      h('label', { class: 'field small' }, t('outfit'), outfitSel),
      toggle,
    );
  });

  return h('div', { class: 'panel wide' },
    h('h2', {}, t('barracks')),
    h('p', { class: 'muted small' }, `${t('squadSlots')}: ${ctx.slots} · ${t('barracksHint')}`),
    h('div', { class: 'row' }, recruitBtn, ctx.btn(t('shop'), () => ctx.openShop())),
    status,
    h('div', { class: 'cards' }, ...cards),
  );
}

// ---------- Nhiệm vụ, đăng nhập, thành tích ----------

/** Có phần thưởng nào đang chờ nhận không (để hiện chấm đỏ trên nút menu). */
export function hasClaimable(save: SaveService): boolean {
  const d = save.data;
  ensureDaily(d, today());
  if (loginState(d, today()).canClaim) return true;
  return d.daily.missions.some((m) => !m.claimed && m.progress >= (dailyDef(m.id)?.target ?? Infinity));
}

export function missions(ctx: MetaContext): HTMLElement {
  const d = ctx.save.data;
  const date = today();
  ensureDaily(d, date);
  const login = loginState(d, date);
  const days = LOGIN_REWARDS.map((r, i) => {
    const day = i + 1;
    const done = login.canClaim ? day < login.day : day <= login.day;
    const current = day === login.day && login.canClaim;
    return h('div', { class: `login-day ${done ? 'done' : ''} ${current ? 'current' : ''}` },
      h('div', { class: 'small' }, `${t('day')} ${day}`), rewardText(r), done ? h('div', { class: 'check' }, '✔') : null);
  });
  const claimLoginBtn = ctx.btn(login.canClaim ? t('claim') : t('claimedToday'), () => {
    if (claimLogin(d, date)) {
      ctx.save.save();
      ctx.refresh();
    }
  }, login.canClaim ? 'primary' : 'small');
  claimLoginBtn.toggleAttribute('disabled', !login.canClaim);

  const dailyRows = d.daily.missions.map((m, i) => {
    const def = dailyDef(m.id);
    if (!def) return null;
    const ready = !m.claimed && m.progress >= def.target;
    const b = ctx.btn(m.claimed ? t('claimed') : t('claim'), () => {
      if (claimDaily(d, i)) {
        ctx.save.save();
        ctx.refresh();
      }
    }, ready ? 'primary small' : 'small');
    b.toggleAttribute('disabled', !ready);
    return h('div', { class: 'skill' },
      h('div', { class: 'grow' },
        h('div', { class: 'card-title' }, def.text.replace('{n}', String(def.target))),
        h('div', { class: 'small muted' }, `${Math.min(m.progress, def.target)} / ${def.target}`),
        bar(m.progress / def.target),
      ),
      h('div', { class: 'col' }, rewardText(def.reward), b),
    );
  });

  const ach = ACHIEVEMENTS.map((a) => {
    const got = d.achievements.includes(a.id);
    const cur = Math.min(a.target, d.totals[a.key] ?? 0);
    return h('div', { class: `achievement ${got ? 'got' : ''}` },
      icon('star', got ? 'star on' : 'star off'),
      h('div', { class: 'grow' },
        h('div', { class: 'card-title' }, a.name),
        h('div', { class: 'muted small' }, a.desc),
        got ? null : bar(cur / a.target),
      ),
      h('div', { class: 'small' }, got ? '✔' : `${cur}/${a.target}`),
      rewardText({ coins: 0, gems: a.gems }),
    );
  });

  return h('div', { class: 'panel wide' },
    h('h2', {}, t('missions')),
    h('h3', {}, t('loginReward')),
    h('div', { class: 'login-days' }, ...days),
    claimLoginBtn,
    h('h3', {}, t('dailyMissions')),
    h('p', { class: 'muted small' }, t('dailyHint')),
    h('div', { class: 'skills' }, ...dailyRows.filter((x): x is HTMLDivElement => x !== null)),
    h('h3', {}, `${t('achievements')} (${d.achievements.length}/${ACHIEVEMENTS.length})`),
    h('div', { class: 'skills' }, ...ach),
  );
}

// ---------- Cửa hàng trang phục ----------

export function shop(ctx: MetaContext): HTMLElement {
  const d = ctx.save.data;
  const items = OUTFITS.map((o) => {
    const owned = d.outfits.includes(o.id);
    const b = ctx.btn(owned ? t('owned') : '', () => {
      if (buyOutfit(d, o.id)) {
        ctx.save.save();
        ctx.refresh();
      }
    }, owned ? 'small' : 'gem small');
    if (!owned) b.append(icon('gem', 'btn-icon'), String(o.cost));
    b.toggleAttribute('disabled', owned || d.gems < o.cost);
    const face = portrait(o.color, o.headgear === 'beret' ? 'beret' : 'helmet');
    face.classList.add('big');
    return h('div', { class: `card shop-item ${owned ? 'owned' : ''}` }, face, h('div', { class: 'card-title' }, o.name), b);
  });
  return h('div', { class: 'panel wide' },
    h('h2', {}, t('shop')),
    h('p', { class: 'muted small' }, t('shopHint')),
    h('div', { class: 'cards shop' }, ...items),
  );
}
