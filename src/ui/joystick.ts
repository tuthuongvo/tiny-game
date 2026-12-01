import { h } from './dom';

/**
 * Joystick ảo: chạm hoặc kéo chuột trong vùng joystick để lấy hướng di chuyển.
 * `value` trả về (x, y) trong khoảng -1..1, y dương là hướng xuống màn hình.
 */
export class Joystick {
  readonly root: HTMLElement;
  private readonly knob: HTMLElement;
  private pointer: number | null = null;
  private cx = 0;
  private cy = 0;
  private vx = 0;
  private vy = 0;

  constructor(private readonly onStart: () => void = () => {}) {
    this.knob = h('div', { class: 'joy-knob' });
    const base = h('div', { class: 'joy-base' },
      h('span', { class: 'joy-arrow up' }), h('span', { class: 'joy-arrow down' }),
      h('span', { class: 'joy-arrow left' }), h('span', { class: 'joy-arrow right' }),
      this.knob);
    this.root = h('div', { class: 'joystick', 'aria-label': 'Joystick di chuyển' }, base);
    this.root.addEventListener('pointerdown', (e) => this.down(e));
    this.root.addEventListener('pointermove', (e) => this.move(e));
    this.root.addEventListener('pointerup', (e) => this.up(e));
    this.root.addEventListener('pointercancel', (e) => this.up(e));
    this.root.addEventListener('lostpointercapture', (e) => this.up(e));
  }

  get value(): { x: number; y: number } {
    return { x: this.vx, y: this.vy };
  }

  get active(): boolean {
    return this.pointer !== null;
  }

  private radius(): number {
    const base = this.root.firstElementChild as HTMLElement;
    return base.clientWidth * 0.36 || 50;
  }

  private down(e: PointerEvent): void {
    if (this.pointer !== null) return;
    e.preventDefault();
    e.stopPropagation();
    this.onStart();
    this.pointer = e.pointerId;
    this.root.setPointerCapture(e.pointerId);
    const base = (this.root.firstElementChild as HTMLElement).getBoundingClientRect();
    this.cx = base.left + base.width / 2;
    this.cy = base.top + base.height / 2;
    this.root.classList.add('active');
    this.move(e);
  }

  private move(e: PointerEvent): void {
    if (e.pointerId !== this.pointer) return;
    e.preventDefault();
    const r = this.radius();
    let dx = e.clientX - this.cx;
    let dy = e.clientY - this.cy;
    const d = Math.hypot(dx, dy);
    if (d > r) {
      dx = (dx / d) * r;
      dy = (dy / d) * r;
    }
    this.vx = dx / r;
    this.vy = dy / r;
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  private up(e: PointerEvent): void {
    if (e.pointerId !== this.pointer) return;
    this.pointer = null;
    this.vx = 0;
    this.vy = 0;
    this.knob.style.transform = '';
    this.root.classList.remove('active');
  }

  reset(): void {
    this.pointer = null;
    this.vx = 0;
    this.vy = 0;
    this.knob.style.transform = '';
    this.root.classList.remove('active');
  }
}
