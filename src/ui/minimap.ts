import type { World } from '../game/world';

/** Bản đồ nhỏ góc phải trên: vật cản, kẻ địch, mục tiêu và vị trí đội. Vẽ lại khoảng 10 lần mỗi giây. */
export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private timer = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'minimap';
    this.canvas.width = 300;
    this.canvas.height = 220;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d')!;
  }

  update(world: World, dt: number, force = false): void {
    this.timer -= dt;
    if (this.timer > 0 && !force) return;
    this.timer = 0.1;
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const a = world.anchor();
    const lv = world.level;
    // Vùng hiển thị 44 x 32 đơn vị quanh đội, kẹp trong bản đồ.
    const viewW = Math.min(44, lv.width + 4);
    const viewH = viewW * (H / W);
    const cx = Math.max(-lv.width / 2 + viewW / 2 - 2, Math.min(lv.width / 2 - viewW / 2 + 2, a?.x ?? 0));
    const cz = Math.max(-lv.depth / 2 + viewH / 2 - 2, Math.min(lv.depth / 2 - viewH / 2 + 2, a?.z ?? 0));
    const k = W / viewW;
    const px = (x: number) => (x - cx) * k + W / 2;
    const pz = (z: number) => (z - cz) * k + H / 2;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(70, 82, 58, 0.9)';
    ctx.fillRect(px(-lv.width / 2), pz(-lv.depth / 2), lv.width * k, lv.depth * k);

    ctx.fillStyle = 'rgba(210, 200, 170, 0.85)';
    for (const o of world.obstacles) {
      if (o.kind === 'tree') continue;
      ctx.fillRect(px(o.x - o.hw), pz(o.z - o.hd), o.hw * 2 * k, o.hd * 2 * k);
    }
    for (const b of world.buildings) {
      if (!b.alive) continue;
      ctx.fillStyle = b.target ? '#ff9a2a' : 'rgba(210,200,170,0.85)';
      ctx.fillRect(px(b.x - b.hw), pz(b.z - b.hd), b.hw * 2 * k, b.hd * 2 * k);
    }
    const ex = lv.extraction;
    if (ex && world.objectives().some((o) => o.type === 'reach' && o.active)) {
      ctx.strokeStyle = '#50ff90';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px(ex.x), pz(ex.z), ex.r * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    const d = lv.defend;
    if (d) {
      ctx.strokeStyle = world.defendProgress >= d.duration ? '#50ff90' : '#50b0ff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px(d.x), pz(d.z), d.r * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const b of world.bombs) {
      if (b.exploded) continue;
      ctx.strokeStyle = b.planted ? '#ff3a2a' : '#ffd040';
      ctx.lineWidth = 3;
      const x = px(b.x);
      const y = pz(b.z);
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 6);
      ctx.lineTo(x + 6, y + 6);
      ctx.moveTo(x + 6, y - 6);
      ctx.lineTo(x - 6, y + 6);
      ctx.stroke();
    }
    const esc = world.escort;
    if (esc?.alive) {
      ctx.fillStyle = '#4aa8ff';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.fillRect(px(esc.x) - 7, pz(esc.z) - 7, 14, 14);
      ctx.strokeRect(px(esc.x) - 7, pz(esc.z) - 7, 14, 14);
    }
    ctx.fillStyle = '#ffd040';
    for (const p of world.prisoners) {
      if (p.rescued) continue;
      ctx.beginPath();
      ctx.arc(px(p.x), pz(p.z), 5, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const e of world.enemies) {
      // Ninja đang tàng hình không hiện trên bản đồ nhỏ.
      if (!e.alive || e.cloaked) continue;
      const boss = e.def.behavior === 'boss';
      ctx.fillStyle = '#ff3a2a';
      ctx.beginPath();
      ctx.arc(px(e.x), pz(e.z), boss ? 9 : 6, 0, Math.PI * 2);
      ctx.fill();
      if (boss) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    for (const v of world.vehicles) {
      if (!v.alive || v.occupied) continue;
      ctx.fillStyle = '#8ac0ff';
      ctx.fillRect(px(v.x) - 6, pz(v.z) - 6, 12, 12);
    }
    if (a) {
      // Tam giác xanh chỉ hướng của đội.
      ctx.save();
      ctx.translate(px(a.x), pz(a.z));
      ctx.rotate(Math.PI - a.facing);
      ctx.fillStyle = '#3aff5a';
      ctx.strokeStyle = '#0a3a10';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(10, 10);
      ctx.lineTo(-10, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
