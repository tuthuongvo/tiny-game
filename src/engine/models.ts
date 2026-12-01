import * as THREE from 'three';
import type { EnemyDef } from '../data/enemies';
import type { ObstacleDef } from '../data/levels';
import type { Building, Pickup, Projectile } from '../game/world';

// Hình học và vật liệu dùng chung để tiết kiệm bộ nhớ GPU.
const box = new THREE.BoxGeometry(1, 1, 1);
const sphere = new THREE.SphereGeometry(0.5, 12, 10);
const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
const cone = new THREE.ConeGeometry(0.5, 1, 8);
const rockGeo = new THREE.DodecahedronGeometry(0.6, 0);

const matCache = new Map<number, THREE.MeshLambertMaterial>();
function lambert(color: number): THREE.MeshLambertMaterial {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    matCache.set(color, m);
  }
  return m;
}
const basicCache = new Map<number, THREE.MeshBasicMaterial>();
function basic(color: number): THREE.MeshBasicMaterial {
  let m = basicCache.get(color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color });
    basicCache.set(color, m);
  }
  return m;
}

const glowCache = new Map<string, THREE.MeshBasicMaterial>();
/** Vật liệu tự phát sáng: màu lớn hơn 1 và không bị tone mapping nên bloom bắt được. */
function glow(r: number, g: number, b: number): THREE.MeshBasicMaterial {
  const key = `${r},${g},${b}`;
  let m = glowCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ toneMapped: false });
    m.color.setRGB(r, g, b);
    glowCache.set(key, m);
  }
  return m;
}

const tailCache = new Map<boolean, THREE.MeshBasicMaterial>();
/** Đuôi vệt đạn: cộng sáng, trong suốt, không ghi độ sâu. */
function tracerTail(player: boolean): THREE.MeshBasicMaterial {
  let m = tailCache.get(player);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    if (player) m.color.setRGB(2.2, 1.1, 0.25);
    else m.color.setRGB(2.2, 0.35, 0.2);
    tailCache.set(player, m);
  }
  return m;
}

function part(
  geo: THREE.BufferGeometry, mat: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/** Khớp quay: nhóm đặt ở vị trí khớp, phần mesh lệch xuống để xoay quanh đỉnh. */
function pivot(x: number, y: number, z: number, ...children: THREE.Object3D[]): THREE.Group {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  p.add(...children);
  return p;
}

/** Súng kèm chớp lửa đầu nòng, lưu vào userData để hoạt ảnh giật súng dùng. */
function attachGun(g: THREE.Group, gun: THREE.Object3D, flashZ: number, flashSize: number): void {
  const flash = part(sphere, basic(0xffe080), flashSize, flashSize, flashSize * 1.6, 0, 0, flashZ);
  flash.castShadow = false;
  flash.visible = false;
  gun.add(flash);
  g.userData.gun = gun;
  g.userData.gunZ = gun.position.z;
  g.userData.flash = flash;
}

/** Mô hình lính: thân, ba lô, đầu, mũ, tay chân có khớp và súng. */
export function createSoldier(color: number, scale = 1, helmet = 0x3a4a30): THREE.Group {
  const g = new THREE.Group();
  // Xoay quanh trục Y (hướng) trước, rồi mới nghiêng theo trục X (ngã khi chết).
  g.rotation.order = 'YXZ';
  const bodyMat = new THREE.MeshLambertMaterial({ color });
  g.userData.bodyMat = bodyMat;
  g.userData.baseColor = color;
  g.add(part(box, bodyMat, 0.56, 0.62, 0.34, 0, 0.76, 0));
  g.add(part(box, lambert(0x2a2a22), 0.59, 0.1, 0.37, 0, 0.5, 0));
  g.add(part(box, lambert(0x4a4a3a), 0.4, 0.5, 0.18, 0, 0.82, -0.26));
  g.add(part(sphere, lambert(0xe0b890), 0.36, 0.36, 0.36, 0, 1.3, 0));
  g.add(part(sphere, lambert(helmet), 0.44, 0.26, 0.44, 0, 1.42, 0));
  const legMat = lambert(0x33332a);
  const legL = pivot(-0.14, 0.46, 0, part(box, legMat, 0.2, 0.46, 0.22, 0, -0.23, 0));
  const legR = pivot(0.14, 0.46, 0, part(box, legMat, 0.2, 0.46, 0.22, 0, -0.23, 0));
  const armOff = pivot(-0.37, 1.0, 0, part(box, bodyMat, 0.15, 0.44, 0.15, 0, -0.2, 0));
  const armGun = pivot(0.37, 1.0, 0, part(box, bodyMat, 0.15, 0.44, 0.15, 0, -0.2, 0));
  armGun.rotation.x = -1.3;
  g.add(legL, legR, armOff, armGun);
  const gun = new THREE.Group();
  gun.position.set(0.3, 0.9, 0.3);
  gun.add(part(box, lambert(0x222222), 0.1, 0.12, 0.7, 0, 0, 0.18));
  attachGun(g, gun, 0.62, 0.22);
  g.add(gun);
  g.userData.legL = legL;
  g.userData.legR = legR;
  g.userData.armOff = armOff;
  g.scale.setScalar(scale);
  return g;
}

export function createEnemy(def: EnemyDef): THREE.Group {
  if (def.behavior === 'turret') return createTurret(def);
  const helmet = def.behavior === 'boss' ? 0x111111 : def.id === 'armored' ? 0x2a2a30 : 0x5a2a20;
  const g = createSoldier(def.color, def.scale, helmet);
  if (def.behavior === 'boss') {
    // Áo choàng và mũ sừng để nhận ra boss.
    g.add(part(box, lambert(0x220000), 0.8, 1.0, 0.1, 0, 0.8, -0.3));
    g.add(part(cone, lambert(0xe0d080), 0.14, 0.5, 0.14, -0.22, 1.75, 0));
    g.add(part(cone, lambert(0xe0d080), 0.14, 0.5, 0.14, 0.22, 1.75, 0));
  } else if (def.id === 'armored') {
    g.add(part(box, lambert(0x666674), 0.7, 0.4, 0.42, 0, 0.9, 0));
  }
  return g;
}

function createTurret(def: EnemyDef): THREE.Group {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  g.userData.baseColor = def.color;
  g.add(part(cylinder, lambert(0x6a6a60), 1.7, 0.5, 1.7, 0, 0.25, 0));
  g.add(part(box, lambert(0x8a7a5a), 2.0, 0.6, 0.3, 0, 0.3, -0.9));
  const bodyMat = new THREE.MeshLambertMaterial({ color: def.color });
  g.userData.bodyMat = bodyMat;
  g.add(part(box, bodyMat, 0.9, 0.5, 0.9, 0, 0.75, 0));
  const gun = new THREE.Group();
  gun.position.set(0, 0.85, 0.7);
  gun.add(part(box, lambert(0x222222), 0.2, 0.2, 1.2, 0, 0, 0));
  attachGun(g, gun, 0.7, 0.35);
  g.add(gun);
  return g;
}

const starGeoCache = new Map<string, THREE.ShapeGeometry>();
/** Ngôi sao năm cánh nằm trong mặt phẳng XY (hướng +z). */
export function starGeometry(outer: number, inner: number): THREE.ShapeGeometry {
  const key = `${outer},${inner}`;
  let g = starGeoCache.get(key);
  if (!g) {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? inner : outer;
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g = new THREE.ShapeGeometry(s);
    starGeoCache.set(key, g);
  }
  return g;
}

/** `friendly`: xe phe ta, có sao trắng trên nắp capô (xe địch không có). */
export function createVehicle(type: 'jeep' | 'tank', friendly = true): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: type === 'tank' ? 0x56684a : 0x7a8a5a });
  g.userData.bodyMat = bodyMat;
  g.userData.baseColor = bodyMat.color.getHex();
  const gun = new THREE.Group();
  if (type === 'tank') {
    g.add(part(box, bodyMat, 2.4, 0.8, 3.4, 0, 0.7, 0));
    g.add(part(box, lambert(0x2a2a2a), 0.5, 0.6, 3.6, -1.3, 0.4, 0));
    g.add(part(box, lambert(0x2a2a2a), 0.5, 0.6, 3.6, 1.3, 0.4, 0));
    g.add(part(box, lambert(0x3c4a34), 2.5, 0.12, 3.5, 0, 1.12, 0));
    g.add(part(box, bodyMat, 1.4, 0.55, 1.5, 0, 1.4, -0.1));
    g.add(part(cylinder, lambert(0x3c4a34), 0.5, 0.15, 0.5, 0.3, 1.75, -0.2));
    const barrel = part(cylinder, lambert(0x333333), 0.22, 2.2, 0.22, 0, 0, 1.1);
    barrel.rotation.x = Math.PI / 2;
    gun.position.set(0, 1.45, 0.3);
    gun.add(barrel);
    attachGun(g, gun, 2.3, 0.6);
  } else {
    // Xe jeep quân đội mui trần: thân, nắp capô có sao trắng, lưới tản nhiệt, đèn, khung bảo hiểm, ghế, lốp dự phòng.
    const dark = lambert(0x24241f);
    g.add(part(box, dark, 1.6, 0.25, 2.7, 0, 0.42, 0));
    g.add(part(box, bodyMat, 1.7, 0.5, 2.6, 0, 0.78, -0.05));
    // Nắp capô thấp hơn, thân sau có thành xe.
    g.add(part(box, bodyMat, 1.55, 0.22, 0.95, 0, 1.12, 0.85));
    g.add(part(box, bodyMat, 1.7, 0.4, 0.14, 0, 1.2, -1.3));
    for (const s of [-1, 1]) g.add(part(box, bodyMat, 0.12, 0.35, 1.3, s * 0.82, 1.15, -0.55));
    // Lưới tản nhiệt, đèn pha và cản trước.
    g.add(part(box, dark, 1.2, 0.4, 0.08, 0, 0.9, 1.34));
    for (const s of [-1, 1]) {
      g.add(part(sphere, glow(3, 2.6, 1.4), 0.26, 0.26, 0.2, s * 0.58, 1.0, 1.36));
      g.add(part(box, dark, 0.12, 0.18, 0.2, s * 0.78, 0.5, 1.45));
    }
    g.add(part(box, dark, 1.85, 0.16, 0.18, 0, 0.5, 1.46));
    // Kính chắn gió gập thấp, khung và cần gạt.
    const glass = part(box, lambert(0x9ab4c8), 1.45, 0.4, 0.04, 0, 1.45, 0.38);
    glass.rotation.x = -0.35;
    g.add(glass);
    for (const s of [-1, 1]) g.add(part(box, dark, 0.06, 0.5, 0.06, s * 0.72, 1.45, 0.38));
    // Ghế, khung bảo hiểm sau và lốp dự phòng.
    for (const s of [-0.38, 0.38]) {
      g.add(part(box, lambert(0x3a3a2c), 0.55, 0.14, 0.5, s, 1.12, -0.1));
      g.add(part(box, lambert(0x3a3a2c), 0.55, 0.45, 0.1, s, 1.38, -0.4));
    }
    for (const s of [-1, 1]) g.add(part(cylinder, dark, 0.08, 0.9, 0.08, s * 0.65, 1.55, -0.9));
    const bar = part(cylinder, dark, 0.08, 1.4, 0.08, 0, 1.98, -0.9);
    bar.rotation.z = Math.PI / 2;
    g.add(bar);
    const spare = part(cylinder, lambert(0x1a1a1a), 0.62, 0.22, 0.62, 0, 1.0, -1.48);
    spare.rotation.x = Math.PI / 2;
    g.add(spare);
    // Sao trắng trên nắp capô.
    if (friendly) {
      const star = new THREE.Mesh(starGeometry(0.38, 0.16), basic(0xf4f0e0));
      star.rotation.x = -Math.PI / 2;
      star.position.set(0, 1.241, 0.85);
      g.add(star);
    }
    for (const sx of [-0.95, 0.95]) {
      for (const sz of [-0.9, 0.9]) {
        const w = part(cylinder, lambert(0x1a1a1a), 0.64, 0.38, 0.64, sx, 0.36, sz);
        w.rotation.z = Math.PI / 2;
        g.add(w);
        const hub = part(cylinder, lambert(0x6a6a60), 0.3, 0.4, 0.3, sx * 1.01, 0.36, sz);
        hub.rotation.z = Math.PI / 2;
        g.add(hub);
      }
    }
    gun.position.set(0, 1.65, -0.1);
    g.add(part(cylinder, dark, 0.1, 0.55, 0.1, 0, 1.38, -0.1));
    gun.add(part(box, lambert(0x222222), 0.12, 0.12, 0.9, 0, 0, 0.35));
    attachGun(g, gun, 0.85, 0.3);
  }
  g.add(gun);
  return g;
}

/** Chó nghiệp vụ: thân, đầu, tai, đuôi và bốn chân (hai chân trước dùng chung hoạt ảnh với tay). */
export function createDog(color: number): THREE.Group {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const bodyMat = new THREE.MeshLambertMaterial({ color });
  g.userData.bodyMat = bodyMat;
  g.add(part(box, bodyMat, 0.42, 0.38, 0.95, 0, 0.55, 0));
  g.add(part(box, bodyMat, 0.36, 0.34, 0.38, 0, 0.82, 0.55));
  g.add(part(box, lambert(0x2a1a10), 0.22, 0.18, 0.24, 0, 0.75, 0.82));
  g.add(part(box, lambert(0x2a1a10), 0.08, 0.16, 0.08, -0.12, 1.04, 0.5));
  g.add(part(box, lambert(0x2a1a10), 0.08, 0.16, 0.08, 0.12, 1.04, 0.5));
  g.add(part(box, lambert(0xc02020), 0.44, 0.06, 0.1, 0, 0.72, 0.36));
  const tail = part(box, bodyMat, 0.08, 0.08, 0.4, 0, 0.72, -0.62);
  tail.rotation.x = -0.6;
  g.add(tail);
  const leg = (x: number, z: number) => pivot(x, 0.42, z, part(box, lambert(0x4a3420), 0.11, 0.42, 0.11, 0, -0.21, 0));
  const fl = leg(-0.14, 0.32);
  const fr = leg(0.14, 0.32);
  const bl = leg(-0.14, -0.32);
  const br = leg(0.14, -0.32);
  g.add(fl, fr, bl, br);
  // Dùng lại animateUnit: chân trước trái/phải đung đưa ngược pha với chân sau.
  g.userData.legL = fl;
  g.userData.legR = fr;
  g.userData.armOff = br;
  g.userData.extraLeg = bl;
  return g;
}

/** Xe tải: cabin, thùng có mui phủ bạt. `friendly`: xe tiếp tế phe ta (có ngôi sao trắng). */
export function createTruck(color: number, friendly: boolean): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color });
  g.userData.bodyMat = bodyMat;
  g.add(part(box, lambert(0x2a2a2a), 1.9, 0.3, 3.6, 0, 0.45, 0));
  g.add(part(box, bodyMat, 1.8, 1.0, 1.1, 0, 1.05, 1.15));
  g.add(part(box, lambert(0x9ab4c8), 1.5, 0.35, 0.05, 0, 1.3, 1.71));
  g.add(part(box, bodyMat, 1.9, 0.5, 2.2, 0, 0.85, -0.6));
  g.add(part(box, lambert(friendly ? 0x6a7a48 : 0x5a4a3a), 1.85, 0.9, 2.1, 0, 1.55, -0.6));
  for (const sx of [-0.95, 0.95]) {
    for (const sz of [-1.2, 0.0, 1.15]) {
      const w = part(cylinder, lambert(0x1a1a1a), 0.62, 0.32, 0.62, sx, 0.33, sz);
      w.rotation.z = Math.PI / 2;
      g.add(w);
    }
  }
  if (friendly) {
    for (const s of [-1, 1]) {
      const star = part(starGeometry(0.4, 0.17), basic(0xffffff), 1, 1, 1, s * 0.94, 1.55, -0.6);
      star.rotation.y = s * (Math.PI / 2);
      star.castShadow = false;
      g.add(star);
    }
  }
  return g;
}

/** Hoạt ảnh lính, ổ súng và xe: chân tay đung đưa khi di chuyển và giật súng khi bắn. */
export function animateUnit(o: THREE.Object3D, moving: boolean, t: number, phase: number, shotAge: number): void {
  const d = o.userData;
  const legL = d.legL as THREE.Object3D | undefined;
  if (legL) {
    const sw = moving ? Math.sin(t * 12 + phase) * 0.85 : 0;
    legL.rotation.x = sw;
    (d.legR as THREE.Object3D).rotation.x = -sw;
    (d.armOff as THREE.Object3D).rotation.x = -sw * 0.8;
    const extra = d.extraLeg as THREE.Object3D | undefined;
    if (extra) extra.rotation.x = sw;
  }
  const gun = d.gun as THREE.Object3D | undefined;
  if (gun) {
    const r = shotAge < 0.09 ? 1 - shotAge / 0.09 : 0;
    gun.position.z = (d.gunZ as number) - r * 0.12;
    (d.flash as THREE.Object3D).visible = shotAge < 0.05;
  }
}

export function createObstacle(o: ObstacleDef): THREE.Object3D {
  const g = new THREE.Group();
  g.position.set(o.x, 0, o.z);
  switch (o.kind) {
    case 'wall':
      g.add(part(box, lambert(0x8a8274), o.hw * 2, 1.7, o.hd * 2, 0, 0.85, 0));
      g.add(part(box, lambert(0x6e675c), o.hw * 2 + 0.1, 0.2, o.hd * 2 + 0.1, 0, 1.75, 0));
      break;
    case 'fence':
      g.add(part(box, lambert(0xb08a50), o.hw * 2, 0.9, o.hd * 2, 0, 0.45, 0));
      break;
    case 'barrel':
      g.add(part(cylinder, lambert(0xc0302a), o.hw * 2, 1.0, o.hd * 2, 0, 0.5, 0));
      g.add(part(cylinder, lambert(0xf0f0f0), o.hw * 2.02, 0.18, o.hd * 2.02, 0, 0.55, 0));
      break;
    case 'crate':
      g.add(part(box, lambert(0x9a6a36), o.hw * 2, 1.3, o.hd * 2, 0, 0.65, 0));
      g.add(part(box, lambert(0x7a5226), o.hw * 2 + 0.05, 0.12, o.hd * 2 + 0.05, 0, 1.0, 0));
      break;
    case 'rock': {
      const r = part(rockGeo, lambert(0x77777a), o.hw * 2.2, 1.4, o.hd * 2.2, 0, 0.5, 0);
      r.rotation.y = (o.x * 7 + o.z * 3) % 6;
      g.add(r);
      break;
    }
    case 'tree': {
      g.add(part(cylinder, lambert(0x6a4a2a), 0.3, 1.2, 0.3, 0, 0.6, 0));
      const canopy = new THREE.Group();
      canopy.position.y = 1.0;
      canopy.add(part(cone, lambert(0x2f6a34), 1.5, 1.6, 1.5, 0, 0.7, 0));
      canopy.add(part(cone, lambert(0x3a7a3c), 1.1, 1.3, 1.1, 0, 1.5, 0));
      g.add(canopy);
      g.userData.canopy = canopy;
      break;
    }
  }
  return g;
}

export function createBuilding(b: Building): THREE.Group {
  const g = new THREE.Group();
  g.position.set(b.x, 0, b.z);
  const intact = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: b.kind === 'bunker' ? 0x6a6a64 : b.kind === 'radar' ? 0x8a8e94 : 0x9a8a62 });
  g.userData.bodyMat = bodyMat;
  g.userData.baseColor = bodyMat.color.getHex();
  intact.add(part(box, bodyMat, b.hw * 2, b.kind === 'bunker' ? 1.8 : 1.4, b.hd * 2, 0, b.kind === 'bunker' ? 0.9 : 0.7, 0));
  if (b.kind === 'bunker') {
    intact.add(part(box, lambert(0x4a4a46), b.hw * 2 + 0.3, 0.4, b.hd * 2 + 0.3, 0, 2.0, 0));
    intact.add(part(box, lambert(0x111111), b.hw * 1.2, 0.3, 0.1, 0, 1.2, b.hd + 0.02));
  } else if (b.kind === 'radar') {
    intact.add(part(cylinder, lambert(0x55595f), 0.3, 1.6, 0.3, 0, 2.2, 0));
    const dish = part(sphere, lambert(0xd0d4d8), 2.2, 0.6, 2.2, 0, 3.1, 0);
    dish.rotation.x = -0.5;
    intact.add(dish);
  } else {
    intact.add(part(box, lambert(0x70623e), b.hw * 2 + 0.2, 0.3, b.hd * 2 + 0.2, 0, 1.5, 0));
  }
  if (b.target) {
    // Cờ đỏ đánh dấu mục tiêu cần phá.
    const flag = new THREE.Group();
    flag.name = 'flag';
    flag.add(part(cylinder, lambert(0x333333), 0.06, 2, 0.06, b.hw - 0.2, 2.6, b.hd - 0.2));
    flag.add(part(box, basic(0xff3030), 0.7, 0.4, 0.05, b.hw + 0.1, 3.4, b.hd - 0.2));
    intact.add(flag);
  }
  intact.name = 'intact';
  const ruin = new THREE.Group();
  ruin.add(part(box, lambert(0x2a2622), b.hw * 2, 0.3, b.hd * 2, 0, 0.15, 0));
  ruin.add(part(box, lambert(0x3a342e), b.hw, 0.5, b.hd, 0.3, 0.3, -0.2));
  ruin.name = 'ruin';
  ruin.visible = false;
  g.add(intact, ruin);
  return g;
}

export function createPrisoner(): THREE.Group {
  const g = createSoldier(0xe08a20, 1, 0xe08a20);
  // Cột cờ để dễ thấy từ xa.
  g.add(part(cylinder, lambert(0x333333), 0.05, 2.2, 0.05, 0.4, 1.1, 0));
  g.add(part(box, basic(0xffcc00), 0.5, 0.3, 0.04, 0.65, 2.0, 0));
  return g;
}

export function createPickup(kind: Pickup['kind']): THREE.Group {
  const g = new THREE.Group();
  switch (kind) {
    case 'health':
      g.add(part(box, basic(0xf4f4f4), 0.7, 0.5, 0.7));
      g.add(part(box, basic(0xe02020), 0.5, 0.52, 0.14));
      g.add(part(box, basic(0xe02020), 0.14, 0.52, 0.5));
      break;
    case 'ammo':
      g.add(part(box, lambert(0x5a7a3a), 0.7, 0.45, 0.5));
      g.add(part(box, basic(0xffe060), 0.5, 0.1, 0.3, 0, 0.26, 0));
      break;
    case 'coin':
      g.add(part(cylinder, basic(0xffd030), 0.5, 0.1, 0.5));
      g.children[0].rotation.x = Math.PI / 2;
      break;
    case 'gem': {
      const gem = part(new THREE.OctahedronGeometry(0.5, 0), glow(0.4, 1.6, 2.4), 0.55, 0.75, 0.55);
      g.add(gem);
      break;
    }
    case 'medkit':
      g.add(part(box, basic(0xf4f4f4), 0.75, 0.55, 0.4));
      g.add(part(box, basic(0x2a9a3a), 0.5, 0.14, 0.42));
      g.add(part(box, basic(0x2a9a3a), 0.14, 0.4, 0.42));
      break;
    case 'medal':
      g.add(part(cylinder, basic(0x4aa0ff), 0.6, 0.1, 0.6));
      g.add(part(cylinder, basic(0xffd030), 0.35, 0.14, 0.35));
      g.children.forEach((c) => (c.rotation.x = Math.PI / 2));
      break;
  }
  g.position.y = 0.6;
  return g;
}

export function createProjectile(p: Projectile): THREE.Object3D {
  switch (p.kind) {
    case 'bullet': {
      // Lõi sáng cộng quầng mờ kéo dài ra phía sau, tạo vệt đạn như trong concept art.
      // Màu vượt 1 để bloom làm đạn phát sáng.
      const player = p.team === 'player';
      const g = new THREE.Group();
      const core = part(box, player ? glow(3, 2.4, 0.9) : glow(3, 1, 0.5), 0.08, 0.08, 0.9);
      core.castShadow = false;
      const tail = part(box, tracerTail(player), 0.2, 0.2, 2.2, 0, 0, -0.9);
      tail.castShadow = false;
      g.add(core, tail);
      return g;
    }
    case 'strike': {
      const g = new THREE.Group();
      g.add(part(cylinder, lambert(0x4a4a44), 0.3, 1.1, 0.3));
      g.add(part(cone, lambert(0x3a3a34), 0.32, 0.4, 0.32, 0, -0.75, 0));
      g.children[1].rotation.x = Math.PI;
      g.add(part(sphere, glow(3, 1.6, 0.6), 0.3, 0.6, 0.3, 0, 0.75, 0));
      return g;
    }
    case 'shell':
      return part(sphere, basic(0xffb040), 0.4, 0.4, 0.4);
    case 'rocket': {
      const g = new THREE.Group();
      g.add(part(box, lambert(0x777777), 0.2, 0.2, 0.8));
      g.add(part(box, basic(0xff8030), 0.14, 0.14, 0.3, 0, 0, -0.5));
      return g;
    }
    case 'grenade':
      return part(sphere, lambert(p.team === 'player' ? 0x2a4a2a : 0x6a2a1a), 0.3, 0.3, 0.3);
    case 'bomb':
      return createBomberVest();
    case 'mine':
      return part(cylinder, lambert(0x3a3a2a), 0.5, 0.1, 0.5);
    case 'mortar':
      return part(sphere, lambert(0x3a3a34), 0.32, 0.42, 0.32);
  }
}

/** Ba lô cứu thương trắng có chữ thập đỏ (đeo sau lưng, mặt chữ thập hướng -z). */
export function createMedicPack(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(box, lambert(0xf0f0ea), 0.44, 0.48, 0.22));
  g.add(part(box, glow(2.4, 0.25, 0.2), 0.3, 0.09, 0.04, 0, 0, -0.12));
  g.add(part(box, glow(2.4, 0.25, 0.2), 0.09, 0.3, 0.04, 0, 0, -0.12));
  return g;
}

/** Ba lô chở mìn của lính đặt mìn: hai quả mìn tròn buộc sau lưng. */
export function createMinePack(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(box, lambert(0x4a3e28), 0.4, 0.46, 0.2));
  g.add(part(cylinder, lambert(0x3a3a2a), 0.36, 0.1, 0.36, 0, 0.12, -0.14));
  g.add(part(cylinder, lambert(0x3a3a2a), 0.36, 0.1, 0.36, 0, -0.1, -0.14));
  g.children[1].rotation.x = Math.PI / 2;
  g.children[2].rotation.x = Math.PI / 2;
  return g;
}

/** Thanh kiếm đeo chéo sau lưng ninja. */
export function createKatana(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(box, lambert(0xd8dde2), 0.05, 1.05, 0.02, 0, 0.2, 0));
  g.add(part(box, lambert(0x8a1a1a), 0.07, 0.3, 0.07, 0, -0.45, 0));
  g.add(part(box, lambert(0xc0a040), 0.2, 0.04, 0.1, 0, -0.29, 0));
  g.rotation.z = 0.7;
  return g;
}

/** Khẩu súng cối đặt cạnh lính: tấm đế, nòng nghiêng chĩa lên trước (+z). */
export function createMortarTube(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(box, lambert(0x3a3a30), 0.5, 0.06, 0.5, 0, 0.03, 0));
  const tube = part(cylinder, lambert(0x4a4f42), 0.16, 0.9, 0.16, 0, 0.42, 0.12);
  tube.rotation.x = 0.55;
  g.add(tube);
  g.add(part(cylinder, lambert(0x2a2a2a), 0.04, 0.5, 0.04, 0, 0.22, -0.1));
  return g;
}

/** Cờ hiệu của sĩ quan: cột và lá cờ đỏ viền vàng (đeo sau lưng). */
export function createOfficerFlag(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(cylinder, lambert(0x3a2a1a), 0.04, 1.3, 0.04, 0, 0.65, 0));
  g.add(part(box, lambert(0xb02020), 0.02, 0.32, 0.46, 0, 1.1, -0.24));
  g.add(part(box, glow(2.2, 1.7, 0.4), 0.025, 0.08, 0.08, 0, 1.1, -0.24));
  return g;
}

/** Khiên chống đạn của lính khiên: tấm thép có ô kính nhỏ, đặt trước mặt (hướng +z). */
export function createRiotShield(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(box, lambert(0x5a6672), 0.95, 1.25, 0.08));
  g.add(part(box, lambert(0x3a444e), 1.0, 0.08, 0.1, 0, 0.6, 0));
  g.add(part(box, lambert(0x3a444e), 1.0, 0.08, 0.1, 0, -0.6, 0));
  g.add(part(box, glow(0.6, 0.9, 1.3), 0.5, 0.14, 0.1, 0, 0.36, 0.01));
  return g;
}

/** Bình xăng đeo lưng của lính phun lửa (hai bình đỏ và ống dẫn). */
export function createFuelTanks(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(cylinder, lambert(0xa83020), 0.24, 0.62, 0.24, -0.14, 0, 0));
  g.add(part(cylinder, lambert(0xa83020), 0.24, 0.62, 0.24, 0.14, 0, 0));
  g.add(part(box, lambert(0x2a2a2a), 0.06, 0.06, 0.5, 0.2, -0.2, 0.25));
  return g;
}

/** Ba lô bộ đàm của lính gọi pháo: hộp, ăng-ten và đèn trên đỉnh (tên `radioLight`). */
export function createRadioPack(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(box, lambert(0x3c4a30), 0.42, 0.5, 0.22));
  g.add(part(cylinder, lambert(0x222222), 0.03, 0.9, 0.03, 0.14, 0.68, 0));
  const light = part(sphere, glow(4, 0.6, 0.3), 0.09, 0.09, 0.09, 0.14, 1.14, 0);
  light.name = 'radioLight';
  light.castShadow = false;
  g.add(light);
  return g;
}

/** Hình nón lửa (đầu nhọn ở gốc, hướng +z, dài 1 đơn vị). Phát sáng để bloom làm lửa rực. */
export function createFlameCone(): THREE.Mesh {
  const m = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  m.color.setRGB(3, 1.1, 0.25);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1, 14, 1, true), m);
  cone.geometry.rotateX(-Math.PI / 2);
  cone.geometry.translate(0, 0, 0.5);
  cone.castShadow = false;
  return cone;
}

/** Khối thuốc nổ của lính cảm tử: ba thỏi đỏ buộc dây và một đèn tín hiệu (tên `fuseLight`). */
export function createBomberVest(): THREE.Group {
  const g = new THREE.Group();
  for (let i = -1; i <= 1; i++) g.add(part(cylinder, lambert(0xb02a1a), 0.13, 0.42, 0.13, i * 0.15, 0, 0));
  g.add(part(box, lambert(0x2a2a2a), 0.5, 0.06, 0.16, 0, 0.1, 0));
  g.add(part(box, lambert(0x2a2a2a), 0.5, 0.06, 0.16, 0, -0.1, 0));
  const light = part(sphere, glow(4, 0.5, 0.3), 0.11, 0.11, 0.11, 0, 0.27, 0.04);
  light.name = 'fuseLight';
  light.castShadow = false;
  g.add(light);
  return g;
}

// ---------- Thanh máu ----------

const planeGeo = new THREE.PlaneGeometry(1, 1);

export function createBar(): THREE.Group {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthTest: false }));
  const fill = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ color: 0x44dd55, depthTest: false }));
  bg.renderOrder = 10;
  fill.renderOrder = 11;
  bg.scale.set(1, 0.14, 1);
  g.add(bg, fill);
  g.userData.fill = fill;
  return g;
}

export function updateBar(bar: THREE.Group, frac: number, width: number, color: number): void {
  const fill = bar.userData.fill as THREE.Mesh;
  const f = Math.max(0, Math.min(1, frac));
  bar.scale.set(width, 1, 1);
  fill.scale.set(Math.max(0.001, f) * 0.96, 0.1, 1);
  fill.position.x = -0.48 + (f * 0.96) / 2;
  fill.position.z = 0.001;
  (fill.material as THREE.MeshBasicMaterial).color.setHex(color);
}

/** Đặt màu thân (dùng cho hiệu ứng nhấp nháy khi bị bắn). */
export function setFlash(obj: THREE.Object3D, on: boolean): void {
  const mat = obj.userData.bodyMat as THREE.MeshLambertMaterial | undefined;
  if (!mat) return;
  mat.emissive.setHex(on ? 0xffffff : 0x000000);
  mat.emissiveIntensity = on ? 0.7 : 0;
}
