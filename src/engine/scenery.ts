import * as THREE from 'three';
import { createRng } from '../core/rng';
import type { LevelData, ObstacleDef } from '../data/levels';
import type { Building, World } from '../game/world';
import type { Assets, PropName } from './assets';
import { createBuilding, createObstacle, starGeometry } from './models';

const hashStr = (s: string, mul: number) => [...s].reduce((a, c) => (a * mul + c.charCodeAt(0)) >>> 0, 7);
/** Số giả ngẫu nhiên ổn định theo vị trí, để cùng một vật cản luôn được vẽ giống nhau. */
const hashPos = (x: number, z: number) => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

const lambertCache = new Map<number, THREE.MeshLambertMaterial>();
function lambert(color: number): THREE.MeshLambertMaterial {
  let m = lambertCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    lambertCache.set(color, m);
  }
  return m;
}

function shadowed<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return o;
}

// ---------- Mặt đất ----------

export interface GrassPatch {
  x: number;
  z: number;
  r: number;
}

/** Vẽ mặt đất đất cát có các mảng cỏ lên canvas. Trả về texture và danh sách mảng cỏ (tọa độ thế giới). */
function paintGround(lv: LevelData, sizeX: number, sizeZ: number): { texture: THREE.CanvasTexture; patches: GrassPatch[] } {
  const rng = createRng(hashStr(lv.id, 31));
  const W = 2048;
  const H = Math.round((W * sizeZ) / sizeX / 4) * 4;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const px = W / sizeX;
  const toPx = (x: number, z: number) => [(x + sizeX / 2) * px, (z + sizeZ / 2) * px] as const;
  const ground = new THREE.Color(lv.theme.ground);
  const grass = new THREE.Color(lv.theme.grass);
  const css = (c: THREE.Color, a = 1) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;

  ctx.fillStyle = css(ground);
  ctx.fillRect(0, 0, W, H);

  // Vệt đất sáng và tối lớn để mặt đất không phẳng màu.
  for (let i = 0; i < 70; i++) {
    const [cx, cy] = [rng() * W, rng() * H];
    const r = (2 + rng() * 6) * px;
    const c = ground.clone().multiplyScalar(rng() < 0.5 ? 0.86 : 1.1);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, css(c, 0.55));
    g.addColorStop(1, css(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  const hw = lv.width / 2;
  const hd = lv.depth / 2;

  // Đường mòn đất khô sáng màu uốn lượn dọc bản đồ, rìa lốm đốm cho tự nhiên.
  const sandy = ground.clone().lerp(new THREE.Color(0xe0c58e), 0.45);
  for (let z = -hd - 4; z <= hd + 4; z += 0.6) {
    const cx = Math.sin(z * 0.08) * 3 + Math.sin(z * 0.23) * 0.8;
    for (let k = 0; k < 3; k++) {
      const [ox, oy] = toPx(cx + (rng() - 0.5) * 2.6, z + (rng() - 0.5) * 0.6);
      const rr = (1.2 + rng() * 1.1) * px;
      const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, rr);
      g.addColorStop(0, css(sandy, 0.5));
      g.addColorStop(0.6, css(sandy, 0.3));
      g.addColorStop(1, css(sandy, 0));
      ctx.fillStyle = g;
      ctx.fillRect(ox - rr, oy - rr, rr * 2, rr * 2);
    }
  }
  // Vết nứt và vệt tối nhỏ trên nền đất.
  ctx.strokeStyle = css(ground.clone().multiplyScalar(0.62), 0.35);
  ctx.lineWidth = Math.max(1, 0.03 * px);
  for (let i = 0; i < 70; i++) {
    let [a, b] = [rng() * W, rng() * H];
    ctx.beginPath();
    ctx.moveTo(a, b);
    for (let s = 0; s < 4; s++) {
      a += (rng() - 0.5) * 0.9 * px;
      b += (rng() - 0.5) * 0.9 * px;
      ctx.lineTo(a, b);
    }
    ctx.stroke();
  }

  // Mảng cỏ: dày ở rìa bản đồ, thưa ở giữa.
  const patches: GrassPatch[] = [];
  for (let i = 0; i < 46; i++) {
    let x: number;
    let z: number;
    if (i < 26) {
      const side = Math.floor(rng() * 4);
      const t = rng() * 2 - 1;
      x = side < 2 ? (side === 0 ? -hw : hw) + (rng() - 0.5) * 6 : t * hw;
      z = side >= 2 ? (side === 2 ? -hd : hd) + (rng() - 0.5) * 6 : t * hd;
    } else {
      x = (rng() - 0.5) * lv.width * 0.9;
      z = (rng() - 0.5) * lv.depth * 0.9;
    }
    const r = 1.5 + rng() * 3.5;
    patches.push({ x, z, r });
    const [cx, cy] = toPx(x, z);
    for (let k = 0; k < 5; k++) {
      const ox = cx + (rng() - 0.5) * r * px;
      const oy = cy + (rng() - 0.5) * r * px;
      const rr = r * px * (0.5 + rng() * 0.5);
      const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, rr);
      const c = grass.clone().multiplyScalar(0.85 + rng() * 0.3);
      g.addColorStop(0, css(c, 0.9));
      g.addColorStop(0.7, css(c, 0.6));
      g.addColorStop(1, css(c, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ox, oy, rr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Ngoài rìa bản đồ là rừng: phủ cỏ kín.
  ctx.fillStyle = css(grass.clone().multiplyScalar(0.8), 0.92);
  const [lx, ty] = toPx(-hw - 2.5, -hd - 2.5);
  const [rx, by] = toPx(hw + 2.5, hd + 2.5);
  ctx.fillRect(0, 0, W, ty);
  ctx.fillRect(0, by, W, H - by);
  ctx.fillRect(0, ty, lx, by - ty);
  ctx.fillRect(rx, ty, W - rx, by - ty);

  // Vệt bánh xe dọc giữa bản đồ.
  ctx.strokeStyle = css(ground.clone().multiplyScalar(0.8), 0.35);
  ctx.lineWidth = 0.35 * px;
  for (const off of [-1.1, 1.1]) {
    ctx.beginPath();
    for (let z = -hd; z <= hd; z += 2) {
      const x = off + Math.sin(z * 0.08) * 3;
      const [a, b] = toPx(x, z);
      if (z === -hd) ctx.moveTo(a, b);
      else ctx.lineTo(a, b);
    }
    ctx.stroke();
  }

  // Hạt sạn nhỏ.
  for (let i = 0; i < 30000; i++) {
    const c = ground.clone().multiplyScalar(0.7 + rng() * 0.5);
    ctx.fillStyle = css(c, 0.5);
    const s = 1 + rng() * 2.5;
    ctx.fillRect(rng() * W, rng() * H, s, s);
  }
  // Sỏi nhỏ có bóng đổ lệch, giống chi tiết vẽ tay trên mặt đất.
  const stone = new THREE.Color(lv.theme.ground).lerp(new THREE.Color(0x9a9890), 0.55);
  for (let i = 0; i < 520; i++) {
    const [sx, sy] = [rng() * W, rng() * H];
    const r = (0.04 + rng() * 0.09) * px;
    ctx.fillStyle = css(ground.clone().multiplyScalar(0.55), 0.5);
    ctx.beginPath();
    ctx.ellipse(sx + r * 0.4, sy + r * 0.5, r * 1.1, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(stone.clone().multiplyScalar(0.85 + rng() * 0.35), 0.95);
    ctx.beginPath();
    ctx.ellipse(sx, sy, r, r * 0.75, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, patches };
}

function noiseTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const rng = createRng(99);
  const img = ctx.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 110 + rng() * 140;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------- Cây cối ----------

const palmLeafGeo = (() => {
  // Lá dừa: một dải cong phẳng nhọn dần về cuối.
  const g = new THREE.PlaneGeometry(0.5, 2.4, 1, 6);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + 1.2;
    const k = y / 2.4;
    pos.setX(i, pos.getX(i) * (1 - k * 0.8));
    pos.setZ(i, -k * k * 1.1);
    pos.setY(i, y);
  }
  g.computeVertexNormals();
  return g;
})();
const trunkGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.8, 7);

/** Cây dừa dựng bằng code: thân cong nhiều đốt và tán lá xòe. */
export function createPalm(seed: number, scale = 1): THREE.Group {
  const rng = createRng(seed);
  const g = new THREE.Group();
  const lean = (rng() - 0.5) * 0.5;
  const dir = rng() * Math.PI * 2;
  let x = 0;
  let y = 0;
  let z = 0;
  const segs = 5;
  for (let i = 0; i < segs; i++) {
    const seg = new THREE.Mesh(trunkGeo, lambert(i % 2 ? 0x8a6a42 : 0x7a5a36));
    const tilt = lean * (i / segs);
    seg.position.set(x, y + 0.4, z);
    seg.rotation.set(Math.cos(dir) * tilt, 0, Math.sin(dir) * tilt);
    g.add(seg);
    x += Math.sin(dir) * tilt * 0.8;
    z += Math.cos(dir) * tilt * 0.8;
    y += 0.75;
  }
  const crown = new THREE.Group();
  crown.position.set(x, y, z);
  const leafMat = lambert(rng() < 0.5 ? 0x3f8a2e : 0x4c9a34);
  const leafMat2 = lambert(0x2f7024);
  const leaves = 7 + Math.floor(rng() * 3);
  for (let i = 0; i < leaves; i++) {
    const leaf = new THREE.Mesh(palmLeafGeo, i % 2 ? leafMat : leafMat2);
    (leaf.material as THREE.MeshLambertMaterial).side = THREE.DoubleSide;
    leaf.rotation.set(-0.5 - rng() * 0.6, (i / leaves) * Math.PI * 2 + rng() * 0.3, 0, 'YXZ');
    crown.add(leaf);
  }
  crown.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 5), lambert(0x6a4a20)));
  g.add(crown);
  g.userData.canopy = crown;
  g.scale.setScalar(scale);
  return shadowed(g);
}

let flagTexture: THREE.CanvasTexture | null = null;
/** Lá cờ đỏ có sao trắng. */
function starFlagTexture(): THREE.CanvasTexture {
  if (flagTexture) return flagTexture;
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b8282a';
  ctx.fillRect(0, 0, 96, 64);
  ctx.fillStyle = '#f4ecd8';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 9 : 22;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx[i ? 'lineTo' : 'moveTo'](48 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  flagTexture = new THREE.CanvasTexture(c);
  flagTexture.colorSpace = THREE.SRGBColorSpace;
  return flagTexture;
}

const woodBox = new THREE.BoxGeometry(1, 1, 1);
/** Tháp canh gỗ: bốn chân chéo, giằng, sàn có lan can, mái ngói và cờ đỏ có sao. Cao khoảng 6,5 đơn vị. */
export function createWatchtower(seed: number): THREE.Group {
  const rng = createRng(seed);
  const g = new THREE.Group();
  const dark = lambert(0x6a4a2a);
  const mid = lambert(0x8a6238);
  const light = lambert(0xa87a46);
  const box = (m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(woodBox, m);
    b.scale.set(sx, sy, sz);
    b.position.set(x, y, z);
    g.add(b);
    return b;
  };
  const baseHalf = 1.15;
  const topHalf = 0.85;
  const deck = 4.2;
  // Bốn chân nghiêng vào trong.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = box(dark, 0.22, deck + 0.2, 0.22, sx * (baseHalf + topHalf) / 2, deck / 2, sz * (baseHalf + topHalf) / 2);
      leg.rotation.z = -sx * Math.atan2(baseHalf - topHalf, deck);
      leg.rotation.x = sz * Math.atan2(baseHalf - topHalf, deck);
    }
  }
  // Giằng ngang và giằng chéo ở hai tầng.
  for (const [y, half] of [[1.2, 1.03], [2.7, 0.94]] as const) {
    for (const s of [-1, 1]) {
      box(mid, half * 2, 0.12, 0.12, 0, y, s * half);
      box(mid, 0.12, 0.12, half * 2, s * half, y, 0);
    }
  }
  for (const s of [-1, 1]) {
    const brace = box(mid, 0.1, 3.4, 0.1, 0, 1.9, s * 1.0);
    brace.rotation.z = s * 0.55;
    const brace2 = box(mid, 0.1, 3.4, 0.1, s * 1.0, 1.9, 0);
    brace2.rotation.x = -s * 0.55;
  }
  // Sàn và lan can.
  box(light, 2.3, 0.16, 2.3, 0, deck, 0);
  const railY = deck + 0.5;
  for (const s of [-1, 1]) {
    box(mid, 2.3, 0.1, 0.1, 0, railY + 0.25, s * 1.1);
    box(mid, 2.3, 0.4, 0.06, 0, railY, s * 1.1).material = light;
    box(mid, 0.1, 0.1, 2.3, s * 1.1, railY + 0.25, 0);
    box(mid, 0.06, 0.4, 2.3, s * 1.1, railY, 0).material = light;
  }
  // Bốn cột đỡ mái và mái chóp.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(dark, 0.14, 1.5, 0.14, sx * 1.05, deck + 0.85, sz * 1.05);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.95, 1.0, 4), lambert(0x7a3a28));
  roof.rotation.y = Math.PI / 4;
  roof.position.y = deck + 2.1;
  g.add(roof);
  // Cờ trên đỉnh mái.
  box(dark, 0.06, 1.1, 0.06, 0, deck + 2.95, 0);
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.6),
    new THREE.MeshLambertMaterial({ map: starFlagTexture(), side: THREE.DoubleSide }),
  );
  flag.position.set(0.48, deck + 3.2, 0);
  g.add(flag);
  g.rotation.y = Math.floor(rng() * 4) * (Math.PI / 2) + (rng() - 0.5) * 0.3;
  return shadowed(g);
}

/** Nhà trại lính bê tông có ngôi sao trắng trên mái và bên hông. Mặt trước hướng +z (về phía camera). */
export function createBarracks(): THREE.Group {
  const g = new THREE.Group();
  const add = (m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(woodBox, m);
    b.scale.set(sx, sy, sz);
    b.position.set(x, y, z);
    g.add(b);
    return b;
  };
  const wall = lambert(0xb0a68e);
  const trim = lambert(0x7a766a);
  const glass = new THREE.MeshLambertMaterial({ color: 0x2c3a44 });
  const cloth = lambert(0x5a6a3a);
  const white = new THREE.MeshBasicMaterial({ color: 0xf0ead6 });
  add(trim, 5.5, 0.2, 3.9, 0, 0.1, 0);
  add(wall, 5.0, 2.2, 3.4, 0, 1.3, 0);
  add(trim, 5.4, 0.25, 3.8, 0, 2.52, 0);
  // Gờ mái.
  for (const s of [-1, 1]) {
    add(trim, 5.4, 0.28, 0.15, 0, 2.78, s * 1.82);
    add(trim, 0.15, 0.28, 3.8, s * 2.62, 2.78, 0);
  }
  // Cửa chính, bậc thềm và mái hiên vải.
  add(lambert(0x3a2c20), 1.0, 1.6, 0.1, 0, 1.0, 1.72);
  add(trim, 1.25, 0.12, 0.12, 0, 1.84, 1.74);
  add(trim, 1.7, 0.2, 0.7, 0, 0.3, 2.05);
  const awning = add(cloth, 1.9, 0.08, 0.9, 0, 2.05, 2.1);
  awning.rotation.x = 0.22;
  // Cửa sổ có khung ở mặt trước và hai bên hông.
  for (const x of [-1.7, 1.7]) {
    add(trim, 0.9, 0.7, 0.06, x, 1.5, 1.71);
    add(glass, 0.72, 0.52, 0.08, x, 1.5, 1.73);
  }
  for (const s of [-1, 1]) {
    for (const z of [-0.8, 0.8]) {
      add(trim, 0.06, 0.7, 0.9, s * 2.51, 1.55, z);
      add(glass, 0.08, 0.52, 0.72, s * 2.52, 1.55, z);
    }
  }
  // Sao trắng trên mái (nhìn từ camera trên cao) và trên tường hông phải.
  const roofStar = new THREE.Mesh(starGeometry(0.95, 0.4), white);
  roofStar.rotation.x = -Math.PI / 2;
  roofStar.position.set(0, 2.66, 0.1);
  g.add(roofStar);
  const sideStar = new THREE.Mesh(starGeometry(0.5, 0.21), white);
  sideStar.rotation.y = Math.PI / 2;
  sideStar.position.set(2.515, 1.0, 0);
  g.add(sideStar);
  // Máy lạnh và ống khói trên mái, bao cát cạnh cửa.
  add(lambert(0x9a9e9c), 0.8, 0.4, 0.55, -1.7, 2.9, -0.8);
  add(lambert(0x555049), 0.35, 0.7, 0.35, 1.8, 3.0, -1.0);
  const sand = lambert(0xc4ad7a);
  for (let i = 0; i < 6; i++) {
    const sx = i % 3;
    const sy = Math.floor(i / 3);
    add(sand, 0.62, 0.26, 0.38, 1.7 + sx * 0.55 - sy * 0.25, 0.33 + sy * 0.26, 2.0 + (sx === 2 ? 0.05 : 0));
  }
  return shadowed(g);
}

interface Decor {
  obj: THREE.Object3D;
  x: number;
  z: number;
  /** Bán kính vùng cây rừng phải tránh. */
  r: number;
}

const bushGeo = new THREE.IcosahedronGeometry(0.5, 0);
/** Bụi rậm: vài khối đa diện chồng lên nhau. */
export function createBush(seed: number, color: number, scale = 1): THREE.Group {
  const rng = createRng(seed);
  const g = new THREE.Group();
  const n = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const c = new THREE.Color(color).multiplyScalar(0.8 + rng() * 0.4).getHex();
    const m = new THREE.Mesh(bushGeo, lambert(c));
    const s = 0.6 + rng() * 0.7;
    m.scale.set(s, s * 0.8, s);
    m.position.set((rng() - 0.5) * 1.1, s * 0.3, (rng() - 0.5) * 1.1);
    m.rotation.set(rng() * 3, rng() * 3, 0);
    g.add(m);
  }
  g.scale.setScalar(scale);
  return shadowed(g);
}

// ---------- Vật cản và công trình ----------

/** Lặp một đạo cụ dọc theo hộp vật cản (tường bao cát, hàng rào). */
function tileAlong(assets: Assets, name: PropName, o: ObstacleDef, height?: number): THREE.Group {
  const g = new THREE.Group();
  const horiz = o.hw >= o.hd;
  const len = (horiz ? o.hw : o.hd) * 2;
  const size = assets.size(name);
  const n = Math.max(1, Math.round(len / (size.x * 0.95)));
  const piece = len / n;
  for (let i = 0; i < n; i++) {
    const p = assets.prop(name);
    p.scale.set(piece / size.x, height ? height / size.y : 1, Math.min(1.3, ((horiz ? o.hd : o.hw) * 2.2) / size.z));
    const t = -len / 2 + piece * (i + 0.5);
    if (horiz) p.position.x = t;
    else {
      p.position.z = t;
      p.rotation.y = Math.PI / 2;
    }
    g.add(p);
  }
  return g;
}

function fitProp(assets: Assets, name: PropName, w: number, d: number, maxH?: number): THREE.Group {
  const p = assets.prop(name);
  const s = assets.size(name);
  let k = Math.min(w / s.x, d / s.z);
  if (maxH) k = Math.min(k, maxH / s.y);
  p.scale.setScalar(k);
  return p;
}

export class Scenery {
  constructor(private readonly assets: Assets | null) {}

  obstacle(o: ObstacleDef): THREE.Object3D {
    const a = this.assets;
    if (!a) return createObstacle(o);
    const g = new THREE.Group();
    g.position.set(o.x, 0, o.z);
    const h = hashPos(o.x, o.z);
    switch (o.kind) {
      case 'wall':
        // Xen kẽ bao cát, rào bê tông sọc vàng trắng và tường gạch thấp cho bớt đơn điệu.
        if (h < 0.5) g.add(tileAlong(a, 'SackTrench', o));
        else if (h < 0.8) g.add(tileAlong(a, 'Barrier_Single', o, 0.95));
        else g.add(tileAlong(a, 'BrickWall_2', o, 1.1));
        break;
      case 'fence':
        if (h < 0.5) g.add(tileAlong(a, 'Fence_Long', o));
        else g.add(tileAlong(a, 'MetalFence', o, 1.5));
        break;
      case 'crate': {
        if (h < 0.35) {
          const c = fitProp(a, 'Crate', o.hw * 2, o.hd * 2);
          c.rotation.y = h * 4;
          g.add(c);
        } else if (h < 0.6) {
          g.add(fitProp(a, 'Crate', o.hw * 1.3, o.hd * 1.3));
          const top = fitProp(a, 'Crate', o.hw * 1.0, o.hd * 1.0);
          top.position.set(o.hw * 0.25, o.hw * 1.3, -o.hd * 0.2);
          top.rotation.y = 0.5;
          g.add(top);
        } else {
          g.add(fitProp(a, 'CardboardBoxes_3', o.hw * 2.2, o.hd * 2.2, 1.6));
        }
        break;
      }
      case 'tree':
        // Cây trong bản đồ nhỏ hơn cây rừng bao quanh để không che đội lính.
        if (h < 0.55) g.add(createPalm(Math.floor(h * 1e6), 0.62 + h * 0.25));
        else {
          const names: PropName[] = ['Tree_1', 'Tree_2', 'Tree_3', 'Tree_4'];
          const t = a.prop(names[Math.floor(h * 97) % 4]);
          t.scale.setScalar(0.5 + h * 0.15);
          t.rotation.y = h * 9;
          const canopy = new THREE.Group();
          canopy.add(t);
          g.add(canopy);
          g.userData.canopy = canopy;
        }
        break;
      case 'barrel': {
        // Thùng phuy đỏ có ký hiệu dễ cháy: bắn vào sẽ nổ.
        const b = fitProp(a, 'ExplodingBarrel', o.hw * 2.1, o.hd * 2.1);
        b.rotation.y = h * 6;
        g.add(b);
        break;
      }
      case 'rock':
        return createObstacle(o);
    }
    return g;
  }

  building(b: Building): THREE.Object3D {
    const a = this.assets;
    if (!a) return createBuilding(b);
    const fallback = createBuilding(b);
    const g = new THREE.Group();
    g.position.set(b.x, 0, b.z);
    const intact = new THREE.Group();
    intact.name = 'intact';
    const w = b.hw * 2;
    const d = b.hd * 2;
    const h = hashPos(b.x, b.z);
    if (b.kind === 'bunker') intact.add(h < 0.5 ? fitProp(a, 'Structure_1', w, d) : fitProp(a, 'Structure_2', w, d, 4.5));
    else if (b.kind === 'radar') {
      const t = fitProp(a, 'WaterTank_Platform', w * 1.1, d * 1.1);
      intact.add(t);
    } else intact.add(fitProp(a, h < 0.5 ? 'Container_Small' : 'Container_Long', w, d));
    // Giữ cờ đánh dấu mục tiêu của bản dựng bằng code.
    const flag = fallback.getObjectByName('intact')?.getObjectByName('flag');
    if (flag) intact.add(flag);
    const ruin = new THREE.Group();
    ruin.name = 'ruin';
    ruin.visible = false;
    const pile = fitProp(a, 'Debris_Pile', w, d);
    pile.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (mesh.isMesh) {
        const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
        mat.color.multiplyScalar(0.45);
        mesh.material = mat;
      }
    });
    ruin.add(pile);
    const planks = a.prop('WoodPlanks');
    planks.position.set(0.4, 0.1, -0.3);
    planks.rotation.y = 0.7;
    ruin.add(planks);
    g.add(intact, ruin);
    g.userData.bodyMat = fallback.userData.bodyMat;
    return g;
  }

  /** Mặt đất, cỏ, rừng bao quanh và đồ trang trí không có va chạm. */
  dressing(world: World): THREE.Object3D[] {
    const lv = world.level;
    const margin = 26;
    const sizeX = lv.width + margin * 2;
    const sizeZ = lv.depth + margin * 2;
    const { texture, patches } = paintGround(lv, sizeX, sizeZ);
    const bump = noiseTexture();
    bump.repeat.set(sizeX / 2, sizeZ / 2);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(sizeX, sizeZ),
      new THREE.MeshStandardMaterial({ map: texture, bumpMap: bump, bumpScale: 0.6, roughness: 1, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    const out: THREE.Object3D[] = [ground];
    out.push(this.grass(world, patches));
    out.push(this.rocks(world));
    const decor = this.decor(lv);
    out.push(...decor.map((d) => d.obj));
    out.push(...this.jungle(lv, decor));
    out.push(...this.clutter(world));
    return out;
  }

  private grass(world: World, patches: GrassPatch[]): THREE.InstancedMesh {
    const lv = world.level;
    const rng = createRng(hashStr(lv.id, 37));
    const count = 2800;
    const mesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.06, 0.42, 3),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      count,
    );
    const blocked = (x: number, z: number) =>
      world.obstacles.some((o) => Math.abs(x - o.x) < o.hw + 0.3 && Math.abs(z - o.z) < o.hd + 0.3) ||
      world.buildings.some((b) => Math.abs(x - b.x) < b.hw + 0.5 && Math.abs(z - b.z) < b.hd + 0.5);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    const base = new THREE.Color(lv.theme.grass);
    let n = 0;
    for (let tries = 0; n < count && tries < count * 4; tries++) {
      // Phần lớn ngọn cỏ mọc trong các mảng cỏ, phần còn lại rải rác.
      let x: number;
      let z: number;
      if (rng() < 0.8) {
        const p = patches[Math.floor(rng() * patches.length)];
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(rng()) * p.r;
        x = p.x + Math.cos(a) * r;
        z = p.z + Math.sin(a) * r;
      } else {
        x = (rng() - 0.5) * lv.width;
        z = (rng() - 0.5) * lv.depth;
      }
      if (Math.abs(x) > lv.width / 2 + 2 || Math.abs(z) > lv.depth / 2 + 2 || blocked(x, z)) continue;
      const s = 0.7 + rng() * 0.8;
      q.setFromEuler(new THREE.Euler((rng() - 0.5) * 0.4, rng() * 6.28, (rng() - 0.5) * 0.4));
      m.compose(new THREE.Vector3(x, 0.25 * s, z), q, new THREE.Vector3(s, s, s));
      mesh.setMatrixAt(n, m);
      mesh.setColorAt(n, c.copy(base).multiplyScalar(0.8 + rng() * 0.5));
      n++;
    }
    mesh.count = n;
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Đá rải rác theo cụm, thấp nên không che tầm nhìn và không ảnh hưởng va chạm. */
  private rocks(world: World): THREE.InstancedMesh {
    const lv = world.level;
    const rng = createRng(hashStr(lv.id, 53));
    const max = 220;
    const geo = new THREE.IcosahedronGeometry(0.5, 0);
    const mesh = new THREE.InstancedMesh(
      geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, flatShading: true }), max,
    );
    const blocked = (x: number, z: number) =>
      world.obstacles.some((o) => Math.abs(x - o.x) < o.hw + 0.4 && Math.abs(z - o.z) < o.hd + 0.4) ||
      world.buildings.some((b) => Math.abs(x - b.x) < b.hw + 0.6 && Math.abs(z - b.z) < b.hd + 0.6);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    const base = new THREE.Color(lv.theme.ground).lerp(new THREE.Color(0x8c8a82), 0.6);
    let n = 0;
    const hw = lv.width / 2 + 1.5;
    const hd = lv.depth / 2 + 1.5;
    for (let cluster = 0; cluster < 60 && n < max; cluster++) {
      // Một phần ba cụm nằm sát rìa bản đồ, phần còn lại rải bên trong.
      const edge = rng() < 0.35;
      let cx = (rng() * 2 - 1) * hw;
      let cz = (rng() * 2 - 1) * hd;
      if (edge) {
        if (rng() < 0.5) cx = (cx < 0 ? -1 : 1) * hw;
        else cz = (cz < 0 ? -1 : 1) * hd;
      }
      const size = 1 + Math.floor(rng() * 4);
      for (let k = 0; k < size && n < max; k++) {
        const x = cx + (rng() - 0.5) * 1.6;
        const z = cz + (rng() - 0.5) * 1.6;
        if (blocked(x, z)) continue;
        const s = 0.18 + rng() * (edge ? 0.7 : 0.38);
        q.setFromEuler(new THREE.Euler(rng() * 3, rng() * 6.28, rng() * 3));
        m.compose(new THREE.Vector3(x, s * 0.22, z), q, new THREE.Vector3(s * (1 + rng() * 0.5), s * 0.7, s * (1 + rng() * 0.5)));
        mesh.setMatrixAt(n, m);
        mesh.setColorAt(n, c.copy(base).multiplyScalar(0.75 + rng() * 0.5));
        n++;
      }
    }
    mesh.count = n;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  /**
   * Tháp canh và nhà trại đặt ngoài rìa bản đồ. Chỉ đặt ở phía bắc và hai bên, không đặt phía nam
   * vì sẽ che camera. Chỉ là đồ trang trí, không có va chạm.
   */
  private decor(lv: LevelData): Decor[] {
    const rng = createRng(hashStr(lv.id, 59));
    const hw = lv.width / 2;
    const hd = lv.depth / 2;
    const out: Decor[] = [];
    const towerX = (rng() - 0.5) * lv.width * 0.8;
    const put = (obj: THREE.Object3D, x: number, z: number, r: number) => {
      obj.position.set(x, 0, z);
      out.push({ obj, x, z, r });
    };
    put(createWatchtower(Math.floor(rng() * 1e6)), towerX, -(hd + 3.4), 3.2);
    put(createWatchtower(Math.floor(rng() * 1e6)), -(hw + 3.4), -lv.depth * 0.25 + rng() * lv.depth * 0.5, 3.2);
    // Màn rộng có thêm tháp ở phía đối diện.
    if (lv.width >= 30) put(createWatchtower(Math.floor(rng() * 1e6)), hw + 3.4, -lv.depth * 0.25 + rng() * lv.depth * 0.5, 3.2);
    const side = towerX > 0 ? -1 : 1;
    put(createBarracks(), side * (lv.width * 0.15 + rng() * lv.width * 0.2), -(hd + 4.8), 4.4);
    return out;
  }

  /** Rừng rậm bao quanh bản đồ thay cho tường biên. */
  private jungle(lv: LevelData, decor: Decor[]): THREE.Object3D[] {
    const rng = createRng(hashStr(lv.id, 41));
    const out: THREE.Object3D[] = [];
    const hw = lv.width / 2;
    const hd = lv.depth / 2;
    const place = (x: number, z: number) => {
      // Chừa chỗ cho tháp canh và nhà trại, nếu không cây sẽ mọc xuyên qua.
      if (decor.some((d) => Math.hypot(x - d.x, z - d.z) < d.r)) return;
      const r = rng();
      let o: THREE.Object3D;
      if (r < 0.4) o = createPalm(Math.floor(rng() * 1e6), 0.9 + rng() * 0.5);
      else if (r < 0.75 && this.assets) {
        const names: PropName[] = ['Tree_1', 'Tree_2', 'Tree_3', 'Tree_4'];
        o = this.assets.prop(names[Math.floor(rng() * 4)]);
        o.scale.setScalar(0.55 + rng() * 0.3);
      } else o = createBush(Math.floor(rng() * 1e6), lv.theme.grass, 1.2 + rng() * 1.2);
      o.position.set(x, 0, z);
      o.rotation.y = rng() * 6.28;
      out.push(o);
    };
    const step = 3.2;
    for (let x = -hw - 6; x <= hw + 6; x += step) {
      for (let row = 0; row < 2; row++) place(x + (rng() - 0.5) * 2, -(hd + 1.8 + row * 3.5 + rng() * 1.5));
      // Mép nam nằm giữa camera và đội: chỉ đặt bụi thấp, cây cao đặt xa hẳn ra ngoài khung hình.
      const b = createBush(Math.floor(rng() * 1e6), lv.theme.grass, 0.9 + rng() * 0.6);
      b.position.set(x + (rng() - 0.5) * 2, 0, hd + 1.5 + rng() * 2);
      out.push(b);
      place(x + (rng() - 0.5) * 2, hd + 16 + rng() * 4);
    }
    for (let z = -hd; z <= hd; z += step) {
      for (const side of [-1, 1]) {
        for (let row = 0; row < 2; row++) place(side * (hw + 1.8 + row * 3.5 + rng() * 1.5), z + (rng() - 0.5) * 2);
      }
    }
    // Bụi rậm sát mép trong để che đường biên.
    for (let i = 0; i < 40; i++) {
      const side = Math.floor(rng() * 4);
      const t = rng() * 2 - 1;
      const x = side < 2 ? (side === 0 ? -hw - 0.6 : hw + 0.6) : t * hw;
      const z = side >= 2 ? (side === 2 ? -hd - 0.6 : hd + 0.6) : t * hd;
      const b = createBush(Math.floor(rng() * 1e6), lv.theme.grass, 0.9 + rng() * 0.6);
      b.position.set(x, 0, z);
      out.push(b);
    }
    return out;
  }

  /** Đồ vật thấp nằm cạnh vật cản (pallet, ván gỗ, bụi cây). Không ảnh hưởng va chạm. */
  private clutter(world: World): THREE.Object3D[] {
    const lv = world.level;
    const rng = createRng(hashStr(lv.id, 43));
    const out: THREE.Object3D[] = [];
    const flat: PropName[] = ['Pallet', 'WoodPlanks'];
    for (const o of world.obstacles) {
      if (o.kind === 'tree') {
        if (rng() < 0.6) {
          const b = createBush(Math.floor(rng() * 1e6), lv.theme.grass, 0.6 + rng() * 0.4);
          b.position.set(o.x + (rng() - 0.5) * 2, 0, o.z + (rng() - 0.5) * 2);
          out.push(b);
        }
        continue;
      }
      if (o.kind !== 'wall' || rng() > 0.7 || !this.assets) continue;
      const horiz = o.hw >= o.hd;
      const along = (rng() - 0.5) * 2 * (horiz ? o.hw : o.hd);
      const side = rng() < 0.5 ? -1 : 1;
      const off = (horiz ? o.hd : o.hw) + 0.9;
      const p = this.assets.prop(flat[Math.floor(rng() * flat.length)]);
      p.position.set(o.x + (horiz ? along : side * off), 0, o.z + (horiz ? side * off : along));
      p.rotation.y = rng() * 6.28;
      out.push(p);
    }
    // Vài lốp xe và thùng phuy ngoài rìa bản đồ cho có không khí căn cứ.
    if (this.assets) {
      const tall: PropName[] = ['Debris_Tires', 'ExplodingBarrel', 'GasTank', 'TrafficCone', 'CardboardBoxes_1'];
      for (let i = 0; i < 16; i++) {
        const side = rng() < 0.5 ? -1 : 1;
        const p = this.assets.prop(tall[Math.floor(rng() * tall.length)]);
        p.position.set(side * (lv.width / 2 + 0.8 + rng() * 1.2), 0, (rng() - 0.5) * lv.depth);
        p.rotation.y = rng() * 6.28;
        out.push(p);
      }
    }
    return out;
  }
}
