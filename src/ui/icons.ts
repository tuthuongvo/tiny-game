/**
 * Biểu tượng SVG vẽ tay cho HUD và menu. Mọi chuỗi SVG ở đây là hằng số trong code
 * (không chứa dữ liệu người dùng), nên gán qua innerHTML là an toàn.
 */

const ICONS = {
  pause: `<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1.2" fill="#fff"/><rect x="14" y="5" width="4" height="14" rx="1.2" fill="#fff"/></svg>`,
  plus: `<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="#4a3000" stroke-width="3.6" stroke-linecap="round"/></svg>`,
  coin: `<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#f2b81e" stroke="#a86a08" stroke-width="2"/><circle cx="16" cy="16" r="9.5" fill="#ffd34a" stroke="#d1900e" stroke-width="1.6"/><path d="M16 10.5l1.7 3.5 3.8.5-2.8 2.6.7 3.8-3.4-1.8-3.4 1.8.7-3.8-2.8-2.6 3.8-.5z" fill="#d1900e"/></svg>`,
  gem: `<svg viewBox="0 0 32 32"><path d="M8 5h16l6 8-14 15L2 13z" fill="#38b6ff" stroke="#0b5fa8" stroke-width="1.6" stroke-linejoin="round"/><path d="M2 13h28M8 5l4 8 4-8 4 8 4-8M12 13l4 15 4-15" fill="none" stroke="#0b5fa8" stroke-width="1.2" stroke-linejoin="round"/><path d="M9 7l3 5H5z" fill="#bdeaff"/></svg>`,
  star: `<svg viewBox="0 0 32 32"><path d="M16 2.5l4.1 8.4 9.2 1.3-6.7 6.5 1.6 9.2L16 23.6l-8.2 4.3 1.6-9.2-6.7-6.5 9.2-1.3z" fill="#ffc928" stroke="#c07a00" stroke-width="2" stroke-linejoin="round"/><path d="M11 12l3-.4L16 7" fill="none" stroke="#fff3b0" stroke-width="2" stroke-linecap="round"/></svg>`,
  grenade: `<svg viewBox="0 0 48 48"><rect x="20" y="5" width="9" height="7" rx="1.5" fill="#8a8a7a" stroke="#3a3a30" stroke-width="1.6"/><path d="M29 8c6 0 9 3 9 8" fill="none" stroke="#c8c8b8" stroke-width="2.4" stroke-linecap="round"/><circle cx="37" cy="18" r="3" fill="none" stroke="#c8c8b8" stroke-width="2"/><ellipse cx="24.5" cy="28" rx="12" ry="14" fill="#6b7a3a" stroke="#2c3414" stroke-width="2"/><path d="M13 24h23M12.6 31h23.8M19 15v26M30 15v26" stroke="#3e4a1c" stroke-width="2"/><ellipse cx="19" cy="21" rx="3" ry="4" fill="#9aae5a" opacity=".8"/></svg>`,
  medkit: `<svg viewBox="0 0 48 48"><path d="M18 12v-3a2 2 0 012-2h8a2 2 0 012 2v3" fill="none" stroke="#5a0e0e" stroke-width="3"/><rect x="6" y="12" width="36" height="28" rx="5" fill="#e0302a" stroke="#6a0e0a" stroke-width="2"/><rect x="6" y="12" width="36" height="7" rx="3" fill="#ff5a4a" opacity=".6"/><path d="M24 18v16M16 26h16" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg>`,
  rocket: `<svg viewBox="0 0 48 48"><path d="M10 38l6-6M24 34l-10-10 14-14c4-4 9-4 12-4 0 3 0 8-4 12z" fill="#c9ccd2" stroke="#3a3e46" stroke-width="2" stroke-linejoin="round"/><circle cx="31" cy="17" r="3.2" fill="#3aa0ff" stroke="#3a3e46" stroke-width="1.6"/><path d="M14 24l-6 1 4-7 6-1M24 34l-1 6 7-4 1-6" fill="#e0402a" stroke="#3a3e46" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 36c-3 1-5 3-6 6 3-1 5-3 6-6z" fill="#ffb020"/></svg>`,
  airstrike: `<svg viewBox="0 0 64 64"><path d="M8 56c4-10 12-16 22-18" fill="none" stroke="#fff6d8" stroke-width="3" stroke-linecap="round" opacity=".7"/><g transform="rotate(-38 34 26)"><path d="M22 20h22c6 0 10 3 12 6-2 3-6 6-12 6H22z" fill="#f1e6c4" stroke="#5a4a24" stroke-width="2.2" stroke-linejoin="round"/><path d="M22 20l-7-6h4l9 6M22 32l-7 6h4l9-6" fill="#c9b890" stroke="#5a4a24" stroke-width="2" stroke-linejoin="round"/><path d="M14 22h8v8h-8z" fill="#ff8a1e"/><path d="M6 23l8 1v4l-8 1z" fill="#ffd84a"/><path d="M40 20v12" stroke="#5a4a24" stroke-width="2"/></g></svg>`,
  dismount: `<svg viewBox="0 0 48 48"><rect x="6" y="14" width="22" height="20" rx="4" fill="#6a7a44" stroke="#2c3414" stroke-width="2"/><circle cx="12" cy="36" r="4" fill="#222"/><circle cx="23" cy="36" r="4" fill="#222"/><path d="M30 24h12M36 18l6 6-6 6" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  sword: `<svg viewBox="0 0 32 32"><path d="M6 26l14-14 4-6 2 2-6 4L6 26z" fill="#d8dce4" stroke="#3a3e46" stroke-width="1.6" stroke-linejoin="round"/><path d="M5 21l6 6M4 28l3-3" stroke="#8a5a2a" stroke-width="3" stroke-linecap="round"/></svg>`,
  role_rifleman: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#5a6a3a" stroke="#1a1a1a" stroke-width="1.6"/><path d="M12 5l2 4.2 4.6.6-3.4 3.1.9 4.5-4.1-2.3-4.1 2.3.9-4.5-3.4-3.1 4.6-.6z" fill="#ffd34a"/></svg>`,
  role_gunner: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#7a4a2a" stroke="#1a1a1a" stroke-width="1.6"/><path d="M7 17V9l1.5-3L10 9v8zM11.2 17V9l1.5-3 1.5 3v8zM15.4 17V9l1.5-3 1.5 3v8z" fill="#ffcf4a" stroke="#6a4a00" stroke-width=".8"/></svg>`,
  role_sniper: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#2a4a6a" stroke="#1a1a1a" stroke-width="1.6"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M12 3.5v5M12 15.5v5M3.5 12h5M15.5 12h5" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="12" r="1.3" fill="#ff4a3a"/></svg>`,
  role_medic: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#fff" stroke="#1a1a1a" stroke-width="1.6"/><path d="M12 6.5v11M6.5 12h11" stroke="#e0302a" stroke-width="3.6" stroke-linecap="round"/></svg>`,
  role_engineer: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#c08a1a" stroke="#1a1a1a" stroke-width="1.6"/><path d="M15.5 5.5a3.6 3.6 0 00-4.4 4.6l-5 5a1.5 1.5 0 002.1 2.1l5-5a3.6 3.6 0 004.6-4.4l-2.2 2.2-2-.3-.3-2z" fill="#eef0f2" stroke="#3a3a3a" stroke-width=".9"/></svg>`,
  shield: `<svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5-3.4 9-8 11-4.6-2-8-6-8-11V5z" fill="#3aa0ff" stroke="#fff" stroke-width="1.8"/></svg>`,
  lock: `<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" fill="#c8c0a8"/><path d="M8 11V8a4 4 0 018 0v3" fill="none" stroke="#c8c0a8" stroke-width="2.4"/></svg>`,
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, cls = 'icon'): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = cls;
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name];
  return s;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
function shade(c: number, k: number): string {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * k));
  const b = Math.min(255, Math.round((c & 255) * k));
  return hex((r << 16) | (g << 8) | b);
}

/** Chân dung lính hoạt hình: mũ sắt có kính bảo hộ, hoặc mũ nồi kèm kính râm. `color` là màu mũ. */
export function portrait(color: number, variant: 'helmet' | 'beret' | 'enemy' = 'helmet'): HTMLSpanElement {
  const c = hex(color);
  const dark = shade(color, 0.6);
  const light = shade(color, 1.35);
  const face = `<ellipse cx="32" cy="38" rx="15" ry="16" fill="#f2c08a" stroke="#7a4a22" stroke-width="2"/>
    <ellipse cx="20" cy="41" rx="3" ry="2" fill="#f0a07a" opacity=".7"/><ellipse cx="44" cy="41" rx="3" ry="2" fill="#f0a07a" opacity=".7"/>
    <path d="M26 47c3 2.4 9 2.4 12 0" fill="none" stroke="#7a4a22" stroke-width="2" stroke-linecap="round"/>`;
  let head: string;
  if (variant === 'beret') {
    head = `${face}
      <rect x="18" y="33" width="12" height="7" rx="3" fill="#1a1a1a"/><rect x="34" y="33" width="12" height="7" rx="3" fill="#1a1a1a"/>
      <path d="M30 35h4" stroke="#1a1a1a" stroke-width="2"/><path d="M20 35l6-1" stroke="#fff" stroke-width="1.2" opacity=".6"/>
      <path d="M14 28c0-9 10-14 20-13 8 1 15 5 16 11-3 2-9 3-18 3s-15-1-18-1z" fill="${c}" stroke="${dark}" stroke-width="2"/>
      <path d="M15 28c6 1 22 1 34-2" fill="none" stroke="${dark}" stroke-width="3"/>
      <circle cx="22" cy="23" r="3" fill="#ffd34a" stroke="#a86a08" stroke-width="1.2"/>`;
  } else {
    const goggles = variant === 'enemy'
      ? `<rect x="18" y="32" width="28" height="7" rx="3" fill="#202020"/>`
      : `<path d="M17 30h30" stroke="#3a2a10" stroke-width="5"/>
         <rect x="18" y="25" width="12" height="9" rx="4" fill="#6ac0ff" stroke="#2a2a2a" stroke-width="2.4"/>
         <rect x="34" y="25" width="12" height="9" rx="4" fill="#6ac0ff" stroke="#2a2a2a" stroke-width="2.4"/>
         <path d="M21 27l4 0" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`;
    head = `${face}
      <path d="M12 32c0-13 9-21 20-21s20 8 20 21c0 1-1 2-2 2H14c-1 0-2-1-2-2z" fill="${c}" stroke="${dark}" stroke-width="2.2"/>
      <path d="M18 20c3-4 8-6 12-6" fill="none" stroke="${light}" stroke-width="3" stroke-linecap="round"/>
      <path d="M11 33h42" stroke="${dark}" stroke-width="3.4" stroke-linecap="round"/>
      ${goggles}`;
  }
  const s = document.createElement('span');
  s.className = 'portrait';
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 64 64"><defs><linearGradient id="pbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6a8aa0"/><stop offset="1" stop-color="#34485a"/></linearGradient></defs>
    <rect x="1" y="1" width="62" height="62" rx="12" fill="url(#pbg)"/>${head}</svg>`;
  return s;
}
