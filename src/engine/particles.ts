import * as THREE from 'three';

type ParticleMat = THREE.MeshBasicMaterial | THREE.SpriteMaterial;

interface Particle {
  mesh: THREE.Object3D;
  mat: ParticleMat;
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  s0: number;
  s1: number;
  gravity: boolean;
  flat: boolean;
  opacity: number;
  /** Lực cản: tốc độ giảm dần theo thời gian (khói và lửa chậm lại khi lan ra). */
  drag: number;
}

const discGeo = new THREE.CircleGeometry(0.5, 16);

let softTexture: THREE.CanvasTexture | null = null;
/** Chấm tròn mềm viền: dùng cho lửa, khói, bụi và tia lửa. Tạo khi cần để không đụng `document` lúc nạp module. */
function getSoftTexture(): THREE.CanvasTexture {
  if (softTexture) return softTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.8, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  softTexture = new THREE.CanvasTexture(c);
  softTexture.colorSpace = THREE.SRGBColorSpace;
  return softTexture;
}

/** Hệ hạt dùng bể đối tượng cố định: không tạo đối tượng mới trong lúc chơi. */
export class Particles {
  private readonly pool: Particle[] = [];
  private cursor = 0;

  constructor(parent: THREE.Object3D, size = 340) {
    const tex = getSoftTexture();
    for (let i = 0; i < size; i++) {
      const flat = i % 8 === 0;
      let mesh: THREE.Object3D;
      let mat: ParticleMat;
      if (flat) {
        mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
        mesh = new THREE.Mesh(discGeo, mat);
      } else {
        mat = new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false });
        mesh = new THREE.Sprite(mat);
      }
      mesh.visible = false;
      parent.add(mesh);
      this.pool.push({
        mesh, mat, active: false, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, gravity: true, flat,
        opacity: 1, drag: 0,
      });
    }
  }

  private acquire(flat: boolean): Particle {
    // Ưu tiên hạt đang rảnh, nếu không thì ghi đè hạt cũ nhất theo vòng.
    const n = this.pool.length;
    for (let i = 0; i < n; i++) {
      const p = this.pool[(this.cursor + i) % n];
      if (!p.active && p.flat === flat) {
        this.cursor = (this.cursor + i + 1) % n;
        return p;
      }
    }
    for (let i = 0; i < n; i++) {
      const p = this.pool[(this.cursor + i) % n];
      if (p.flat === flat) {
        this.cursor = (this.cursor + i + 1) % n;
        return p;
      }
    }
    return this.pool[0];
  }

  emit(
    x: number, y: number, z: number, color: number, s0: number, s1: number, life: number,
    vx = 0, vy = 0, vz = 0, opacity = 1, gravity = true, additive = false, drag = 0,
  ): void {
    const p = this.acquire(false);
    this.start(p, x, y, z, color, s0, s1, life, vx, vy, vz, opacity, false, gravity, additive, drag);
  }

  /** Vệt cháy phẳng trên mặt đất. */
  scorch(x: number, z: number, radius: number): void {
    const p = this.acquire(true);
    this.start(p, x, 0.03, z, 0x1a1612, radius * 2, radius * 2, 10, 0, 0, 0, 0.55, true, true, false, 0);
  }

  private start(
    p: Particle, x: number, y: number, z: number, color: number, s0: number, s1: number, life: number,
    vx: number, vy: number, vz: number, opacity: number, flat: boolean, gravity: boolean, additive: boolean, drag: number,
  ): void {
    p.active = true;
    p.life = life;
    p.maxLife = life;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.s0 = s0;
    p.s1 = s1;
    p.gravity = gravity;
    p.opacity = opacity;
    p.drag = drag;
    p.mat.color.setHex(color);
    p.mat.opacity = opacity;
    p.mat.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.mesh.position.set(x, y, z);
    p.mesh.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0);
    p.mesh.scale.setScalar(s0);
    p.mesh.visible = true;
  }

  explosion(x: number, z: number, radius: number): void {
    // Chớp trắng vàng rất ngắn, rồi quả cầu lửa cam chuyển đỏ.
    this.emit(x, 0.9, z, 0xfff2b0, radius * 1.0, radius * 3.0, 0.16, 0, 0, 0, 1, false, true);
    this.emit(x, 0.8, z, 0xffc040, radius * 1.1, radius * 2.8, 0.38, 0, 0.6, 0, 0.95, false, true);
    this.emit(x, 0.9, z, 0xff6a20, radius * 1.0, radius * 3.2, 0.6, 0, 0.9, 0, 0.8, false, true);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + radius;
      this.emit(
        x + Math.sin(a) * radius * 0.35, 0.7 + (i % 2) * 0.4, z + Math.cos(a) * radius * 0.35, 0xff7a24,
        radius * 0.7, radius * 1.7, 0.5 + i * 0.07, Math.sin(a) * radius * 0.9, 1.2, Math.cos(a) * radius * 0.9, 0.7,
        false, true, 2.5,
      );
    }
    // Tia lửa và mảnh nóng bay ra, rơi xuống theo trọng lực.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + radius;
      this.emit(
        x, 0.6, z, i % 2 ? 0xffd070 : 0xff8a30, 0.24, 0.04, 0.55 + (i % 3) * 0.12,
        Math.sin(a) * radius * 2.4, 3.2 + (i % 4), Math.cos(a) * radius * 2.4, 1, true, true,
      );
    }
    // Vòng bụi tan ra sát đất.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + radius * 0.7;
      this.emit(
        x, 0.35, z, 0xb8a37c, radius * 0.5, radius * 1.4, 0.9, Math.sin(a) * radius * 2.2, 0.2, Math.cos(a) * radius * 2.2,
        0.5, false, false, 3.2,
      );
    }
    this.scorch(x, z, radius * 0.9);
    // Cột khói đen bốc lên chậm, to dần và tan.
    for (let i = 0; i < 7; i++) {
      const a = i * 1.9 + radius;
      this.emit(
        x + Math.sin(a) * radius * 0.35, 1.0 + i * 0.12, z + Math.cos(a) * radius * 0.35, i % 3 === 0 ? 0x2e2a28 : 0x45403c,
        radius * 0.6, radius * (1.7 + (i % 3) * 0.4), 1.7 + i * 0.2, Math.sin(a) * 0.5, 1.4 + (i % 3) * 0.3,
        Math.cos(a) * 0.5, 0.65, false, false, 0.6,
      );
    }
  }

  /** Vỏ đạn văng ra khi bắn. */
  casing(x: number, z: number, seed: number): void {
    const a = seed * 12.9898;
    this.emit(x, 1.0, z, 0xd8a830, 0.09, 0.09, 0.45, Math.cos(a) * 1.8, 3, Math.sin(a) * 1.8);
  }

  /** Bụi bánh xe. */
  dust(x: number, z: number, seed: number): void {
    const a = seed * 7.31;
    this.emit(x + Math.sin(a) * 0.6, 0.2, z + Math.cos(a) * 0.6, 0xb8a888, 0.3, 1.0, 0.7, Math.sin(a) * 0.4, 0.5, Math.cos(a) * 0.4, 0.45, false);
  }

  puff(x: number, z: number, color: number): void {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + x;
      this.emit(x, 0.7, z, color, 0.3, 0.05, 0.45, Math.sin(a) * 2.2, 2.5, Math.cos(a) * 2.2);
    }
  }

  /** Tia lửa khi trúng đạn: chớp sáng cộng thêm và vài hạt bắn ra. */
  spark(x: number, y: number, z: number, color = 0xfff0a0): void {
    this.emit(x, y, z, color, 0.55, 0.1, 0.1, 0, 0, 0, 1, false, true);
    for (let i = 0; i < 3; i++) {
      const a = x * 7 + z * 3 + i * 2.1;
      this.emit(x, y, z, 0xffd070, 0.12, 0.02, 0.25, Math.sin(a) * 2.5, 1.5 + i * 0.5, Math.cos(a) * 2.5, 1, true, true);
    }
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const k = 1 - p.life / p.maxLife;
      if (p.drag > 0) {
        const f = Math.max(0, 1 - p.drag * dt);
        p.vx *= f;
        p.vy *= f;
        p.vz *= f;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.gravity && p.vy !== 0) p.vy -= 6 * dt;
      p.mesh.scale.setScalar(p.s0 + (p.s1 - p.s0) * k);
      p.mat.opacity = p.flat ? p.opacity * Math.min(1, p.life) : p.opacity * (1 - k * k);
    }
  }

  /** Giải phóng vật liệu của hệ hạt (hình học và texture là dùng chung). */
  dispose(): void {
    for (const p of this.pool) {
      p.active = false;
      p.mesh.removeFromParent();
      p.mat.dispose();
    }
  }
}
