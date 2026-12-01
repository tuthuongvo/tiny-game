import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { clamp, screenToNdc } from '../core/math';
import type { EnemyDef } from '../data/enemies';
import type { Enemy, GameEvent, Mover, World } from '../game/world';
import type { Assets, CharacterKind, CharacterRig, WeaponModel } from './assets';
import { BOMB_PLANT_TIME, BOMB_RADIUS } from '../game/systems/objectives';
import { tutorialInfo } from '../game/systems/tutorial';
import {
  animateUnit, createBar, createBomberVest, createDog, createFlameCone, createFuelTanks, createKatana, createMedicPack, createMinePack,
  createMortarTube, createOfficerFlag, createRadioPack, createRiotShield, createEnemy, createTruck, createPickup, createPrisoner, createProjectile, createSoldier, createVehicle,
  setFlash, updateBar,
} from './models';
import { Particles } from './particles';
import { Scenery } from './scenery';

type Quality = 'low' | 'high' | 'ultra';

/** Camera nhìn chếch khoảng 50 độ từ phía nam, giống góc nhìn của hình thiết kế. */
const CAM_OFFSET = new THREE.Vector3(0, 14.5, 12.3);
/** Thời gian (giây) xác chết còn hiện trên bản đồ. */
const CORPSE_TIME = 4.5;
/** Màu áo của từng lính trong đội: vàng cát, xanh lá, đỏ, xám xanh. */
export const SQUAD_TINTS = [0xb39a62, 0x5a7a2a, 0xa0302a, 0x4f6272];
/** Model súng theo vũ khí của từng lính (xạ thủ cầm AK, bắn tỉa cầm súng bắn tỉa). */
const PLAYER_WEAPON: Record<string, WeaponModel> = { rifle: 'AK', smg: 'SMG', shotgun: 'Shotgun', mg: 'AK', sniper: 'Sniper' };

/** Ngoại hình kẻ địch theo loại: mẫu nhân vật, súng, màu áo và tỉ lệ. */
const ENEMY_LOOK: Record<string, { kind: CharacterKind; weapon: WeaponModel; tint?: number }> = {
  rifleman: { kind: 'enemy', weapon: 'AK', tint: 0x5d6066 },
  gunner: { kind: 'enemy', weapon: 'SMG', tint: 0x3c3c48 },
  grenadier: { kind: 'hazmat', weapon: 'Shotgun' },
  rusher: { kind: 'enemy', weapon: 'SMG', tint: 0x9a3020 },
  bomber: { kind: 'enemy', weapon: 'none' as WeaponModel, tint: 0x2e2a26 },
  shield: { kind: 'enemy', weapon: 'SMG', tint: 0x3a4a5a },
  flamer: { kind: 'hazmat', weapon: 'Shotgun', tint: 0x7a5020 },
  spotter: { kind: 'enemy', weapon: 'none' as WeaponModel, tint: 0x4a5a3a },
  fieldMedic: { kind: 'enemy', weapon: 'SMG', tint: 0xe8e8e0 },
  miner: { kind: 'enemy', weapon: 'AK', tint: 0x5a4a30 },
  ninja: { kind: 'enemy', weapon: 'none' as WeaponModel, tint: 0x1a1a22 },
  mortar: { kind: 'enemy', weapon: 'none' as WeaponModel, tint: 0x5a5a3a },
  officer: { kind: 'enemy', weapon: 'SMG', tint: 0x8a7a30 },
  armored: { kind: 'hazmat', weapon: 'Shotgun', tint: 0x484b52 },
  commander: { kind: 'enemy', weapon: 'RocketLauncher', tint: 0x701818 },
  warlord: { kind: 'hazmat', weapon: 'RocketLauncher', tint: 0x2c1a34 },
};

const VignetteShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, strength: { value: 0.45 }, grade: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float strength; uniform float grade; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float d = distance(vUv, vec2(0.5));
      c.rgb *= 1.0 - smoothstep(0.4, 0.9, d) * strength;
      // Tăng nhẹ độ bão hòa cho tông màu tươi kiểu hoạt hình.
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, 1.05 + grade * 0.1);
      // Chỉnh tông màu điện ảnh: bóng hơi lạnh, vùng sáng hơi ấm, tăng tương phản nhẹ.
      c.rgb = mix(c.rgb, c.rgb * mix(vec3(0.94, 0.99, 1.06), vec3(1.06, 1.01, 0.94), smoothstep(0.1, 0.8, l)), grade);
      c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), grade * 0.25);
      gl_FragColor = c;
    }`,
};

/** Biểu tượng "!" màu đỏ trên đầu kẻ địch đã phát hiện người chơi. */
function alertMaterial(): THREE.SpriteMaterial {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText('!', 32, 50);
  ctx.fillStyle = '#e8241c';
  ctx.fillText('!', 32, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
}

/** Biểu tượng khiên xanh trên đầu lính đang núp sau vật cản. */
function shieldMaterial(): THREE.SpriteMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.beginPath();
  ctx.moveTo(32, 4);
  ctx.lineTo(56, 13);
  ctx.quadraticCurveTo(56, 44, 32, 60);
  ctx.quadraticCurveTo(8, 44, 8, 13);
  ctx.closePath();
  ctx.fillStyle = '#3aa0ff';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(29, 14, 6, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
}

interface UnitView {
  root: THREE.Object3D;
  rig?: CharacterRig;
  /** Phần xoay theo hướng bắn (ổ súng); nếu không có thì xoay cả `root`. */
  head?: THREE.Object3D;
  flash?: THREE.Object3D;
  alert?: THREE.Sprite;
  shield?: THREE.Sprite;
  /** Tia laser của lính bắn tỉa đang ngắm. */
  laser?: THREE.Mesh;
  /** Lính cảm tử: đèn trên khối thuốc nổ và vòng nổ hiện khi đã kích nổ. */
  fuseLight?: THREE.Object3D;
  fuseRing?: THREE.Mesh;
  /** Lính phun lửa: hình nón lửa. Lính gọi pháo: đèn trên ăng-ten. */
  flame?: THREE.Mesh;
  radioLight?: THREE.Object3D;
  /** Ninja: các phần thân (ẩn khi tàng hình) và bóng mờ thay thế. */
  bodyParts?: THREE.Object3D[];
  ghost?: THREE.Mesh;
  /** Sĩ quan: vòng vàng mờ đánh dấu vùng ảnh hưởng. */
  auraRing?: THREE.Mesh;
  /** Xe hoặc chó: không dùng hoạt ảnh ngã của lính khi chết. */
  machine?: boolean;
  lastFlash: number;
}

/** Vòng tròn trên mặt đất có thể vẽ một phần (dùng cho tiến độ). */
function arcRing(inner: number, outer: number, frac: number, color: number, opacity: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 48, 1, Math.PI / 2, -Math.PI * 2 * Math.max(0.001, frac)),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }),
  );
  m.rotation.x = -Math.PI / 2;
  m.userData.frac = frac;
  return m;
}

function setArc(m: THREE.Mesh, frac: number, inner: number, outer: number): void {
  // Làm tròn theo 2% để không tạo lại hình học mỗi khung hình.
  const f = Math.round(Math.max(0.001, Math.min(1, frac)) * 50) / 50;
  if (m.userData.frac === f) return;
  m.userData.frac = f;
  m.geometry.dispose();
  m.geometry = new THREE.RingGeometry(inner, outer, 48, 1, Math.PI / 2, -Math.PI * 2 * Math.max(0.001, f));
}

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 220);

  private readonly canvas: HTMLCanvasElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly sun = new THREE.DirectionalLight(0xfff2d8, 2.6);
  private readonly hemi = new THREE.HemisphereLight(0xd8ecff, 0x8a6a40, 1.5);
  /** Đèn phụ lạnh từ phía sau: viền sáng tách nhân vật khỏi nền và bớt phẳng ở phía tối. */
  private readonly rim = new THREE.DirectionalLight(0x9cc4ff, 0);
  /** Ánh chớp của vụ nổ: một đèn điểm dùng lại cho mọi vụ nổ (số đèn cố định nên không phải biên dịch lại shader). */
  private readonly boom = new THREE.PointLight(0xff8a30, 0, 22, 2);
  private boomT = 0;
  private boomPeak = 0;
  private assets: Assets | null = null;
  private scenery = new Scenery(null);
  private readonly alertMat = alertMaterial();
  private readonly shieldMat = shieldMaterial();

  private levelGroup = new THREE.Group();
  private dynamic = new THREE.Group();
  private bars = new THREE.Group();
  private particles!: Particles;
  private targetRing!: THREE.Mesh;
  private extractionRing!: THREE.Mesh;

  private escortView: UnitView | null = null;
  private tutorialRing: THREE.Mesh | null = null;
  private defendRing: THREE.Mesh | null = null;
  private defendFill: THREE.Mesh | null = null;
  private readonly bombViews = new Map<number, { root: THREE.Object3D; plant: THREE.Mesh; danger: THREE.Mesh; light: THREE.Mesh; bomb: THREE.Object3D }>();
  private readonly units = {
    soldiers: new Map<number, UnitView>(),
    enemies: new Map<number, UnitView>(),
    vehicles: new Map<number, UnitView>(),
    prisoners: new Map<number, UnitView>(),
  };
  private readonly objects = {
    buildings: new Map<number, THREE.Object3D>(),
    obstacles: new Map<number, THREE.Object3D>(),
    pickups: new Map<number, THREE.Object3D>(),
    projectiles: new Map<number, THREE.Object3D>(),
    bars: new Map<number, THREE.Group>(),
  };

  private focus = new THREE.Vector3();
  private quality: Quality = 'high';
  private clock = 0;
  private shake = 0;
  private hasLevel = false;
  private dustTimer = 0;
  private composer: EffectComposer | null = null;
  private composerTier: Quality | null = null;
  private bloom: UnrealBloomPass | null = null;
  private vignette: ShaderPass | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.rim, this.rim.target, this.boom);
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -24;
    sc.right = 24;
    sc.top = 24;
    sc.bottom = -24;
    sc.near = 1;
    sc.far = 90;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.setQuality('high');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Dùng model của bộ kit. Nếu không gọi (tải thất bại), game dùng mô hình dựng bằng code. */
  setAssets(assets: Assets): void {
    this.assets = assets;
    assets.outlines = this.quality !== 'low';
    this.scenery = new Scenery(assets);
  }

  setQuality(q: Quality): void {
    this.quality = q;
    const shadows = q !== 'low';
    this.renderer.shadowMap.enabled = shadows;
    this.sun.castShadow = shadows;
    const mapSize = q === 'ultra' ? 4096 : 2048;
    if (this.sun.shadow.mapSize.x !== mapSize) {
      this.sun.shadow.mapSize.set(mapSize, mapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.shadow.radius = q === 'ultra' ? 3 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'low' ? 1.25 : 2));
    this.renderer.toneMappingExposure = q === 'ultra' ? 1.05 : 1.0;
    this.rim.intensity = q === 'low' ? 0 : q === 'ultra' ? 1.1 : 0.8;
    if (this.assets) this.assets.outlines = q !== 'low';
    this.resize();
    if (q === 'low') this.disposeComposer();
    else this.ensureComposer();
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  private disposeComposer(): void {
    if (!this.composer) return;
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    for (const p of this.composer.passes) p.dispose?.();
    this.composer = null;
    this.composerTier = null;
    this.bloom = null;
    this.vignette = null;
  }

  /**
   * Chuỗi hậu xử lý: MSAA, bloom, tối viền, tone mapping. Mức siêu cao thêm GTAO (đổ bóng môi trường
   * làm vật thể có chiều sâu hơn), bloom mạnh hơn và chỉnh tông màu. Dựng lại khi đổi mức.
   */
  private ensureComposer(): void {
    if (this.composer && this.composerTier === this.quality) return;
    this.disposeComposer();
    const ultra = this.quality === 'ultra';
    const size = this.renderer.getSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(this.renderer, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (ultra) {
      const ao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      ao.blendIntensity = 0.9;
      ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.5, thickness: 1.5, scale: 1.2, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      composer.addPass(ao);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), ultra ? 0.6 : 0.45, ultra ? 0.65 : 0.5, ultra ? 0.85 : 0.92);
    composer.addPass(this.bloom);
    this.vignette = new ShaderPass(VignetteShader);
    this.vignette.uniforms.grade.value = ultra ? 1 : 0.6;
    this.vignette.uniforms.strength.value = ultra ? 0.5 : 0.45;
    composer.addPass(this.vignette);
    composer.addPass(new OutputPass());
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(size.x, size.y);
    this.composer = composer;
    this.composerTier = this.quality;
  }

  // ---------- Màn chơi ----------

  /** Dựng cảnh tĩnh cho một màn chơi mới và xóa mọi thứ của màn trước. */
  loadLevel(world: World): void {
    this.clearLevel();
    const lv = world.level;
    this.scene.background = new THREE.Color(lv.theme.fog);
    this.scene.fog = new THREE.Fog(lv.theme.fog, 40, 90);
    this.sun.color.setHex(lv.theme.sun);
    this.sun.intensity = lv.theme.sunPower;
    this.hemi.color.setHex(lv.theme.sky);
    this.hemi.groundColor.setHex(lv.theme.ground).multiplyScalar(0.6);

    this.levelGroup.add(...this.scenery.dressing(world));

    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.6, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.05;
    this.targetRing.visible = false;
    this.levelGroup.add(this.targetRing);

    this.extractionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1, 40),
      new THREE.MeshBasicMaterial({ color: 0x40ff80, transparent: true, opacity: 0.9 }),
    );
    this.extractionRing.rotation.x = -Math.PI / 2;
    this.extractionRing.position.y = 0.06;
    this.extractionRing.visible = false;
    if (lv.extraction) {
      this.extractionRing.position.x = lv.extraction.x;
      this.extractionRing.position.z = lv.extraction.z;
      this.extractionRing.scale.setScalar(lv.extraction.r);
    }
    this.levelGroup.add(this.extractionRing);

    if (world.tutorial) {
      this.tutorialRing = arcRing(0.85, 1, 1, 0xffe060, 0.9);
      this.tutorialRing.position.y = 0.07;
      this.tutorialRing.visible = false;
      this.levelGroup.add(this.tutorialRing);
    }

    const def = lv.defend;
    if (def) {
      this.defendRing = arcRing(def.r - 0.18, def.r, 1, 0x50b0ff, 0.85);
      this.defendRing.position.set(def.x, 0.06, def.z);
      this.defendFill = arcRing(def.r - 0.6, def.r - 0.22, 0, 0x50b0ff, 0.5);
      this.defendFill.position.set(def.x, 0.065, def.z);
      this.levelGroup.add(this.defendRing, this.defendFill);
    }
    for (const b of world.bombs) {
      const root = new THREE.Group();
      root.position.set(b.x, 0, b.z);
      // Dấu X đỏ đánh dấu chỗ đặt bom.
      for (const r of [Math.PI / 4, -Math.PI / 4]) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.28), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.85, depthWrite: false }));
        bar.rotation.set(-Math.PI / 2, 0, r);
        bar.position.y = 0.05;
        root.add(bar);
      }
      const plant = arcRing(1.25, 1.5, 0, 0xffd040, 0.9);
      plant.position.y = 0.07;
      const danger = arcRing(BOMB_RADIUS - 0.25, BOMB_RADIUS, 1, 0xff2a1a, 0.6);
      danger.position.y = 0.06;
      danger.visible = false;
      const bomb = new THREE.Group();
      bomb.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.4, 0.5), new THREE.MeshLambertMaterial({ color: 0x3a3a34 })));
      bomb.children[0].position.y = 0.2;
      const lightMat = new THREE.MeshBasicMaterial({ toneMapped: false });
      lightMat.color.setRGB(4, 0.4, 0.3);
      const light = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), lightMat);
      light.position.set(0, 0.48, 0);
      bomb.add(light);
      bomb.visible = false;
      root.add(plant, danger, bomb);
      this.levelGroup.add(root);
      this.bombViews.set(b.id, { root, plant, danger, light, bomb });
    }

    this.scene.add(this.levelGroup, this.dynamic, this.bars);
    this.particles = new Particles(this.dynamic);

    const a = world.anchor();
    this.focus.set(a?.x ?? lv.start.x, 0, a?.z ?? lv.start.z);
    this.hasLevel = true;
    this.shake = 0;
    this.updateCamera(0, world, true);
  }

  private clearLevel(): void {
    for (const g of [this.levelGroup, this.dynamic, this.bars]) {
      this.scene.remove(g);
      if (g === this.levelGroup) {
        // Chỉ giải phóng tài nguyên tạo riêng cho màn chơi (mặt đất, cỏ). Model của bộ kit dùng chung.
        g.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh || mesh.userData.shared) return;
          if (mesh.geometry && (mesh.geometry.type === 'PlaneGeometry' || (mesh as THREE.InstancedMesh).isInstancedMesh)) {
            mesh.geometry.dispose();
            const mat = mesh.material as THREE.MeshStandardMaterial;
            mat.map?.dispose();
            mat.bumpMap?.dispose();
            mat.dispose();
          }
        });
      }
    }
    for (const m of Object.values(this.units)) {
      for (const v of m.values()) v.rig?.dispose();
      m.clear();
    }
    this.escortView = null;
    this.tutorialRing = null;
    this.defendRing = null;
    this.defendFill = null;
    this.bombViews.clear();
    for (const m of Object.values(this.objects)) m.clear();
    this.particles?.dispose();
    this.levelGroup = new THREE.Group();
    this.dynamic = new THREE.Group();
    this.bars = new THREE.Group();
    this.hasLevel = false;
  }

  /** Giải phóng toàn bộ cảnh khi rời màn chơi. */
  unloadLevel(): void {
    this.clearLevel();
    this.scene.background = null;
    this.scene.fog = null;
  }

  /** Đổi tọa độ con trỏ thành điểm trên mặt đất. */
  pickGround(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = screenToNdc(clientX, clientY, rect);
    this.raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.camera);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, hit) ? { x: hit.x, z: hit.z } : null;
  }

  handleEvents(events: GameEvent[], world: World): void {
    if (!this.hasLevel) return;
    for (const e of events) {
      switch (e.type) {
        case 'explosion':
          this.particles.explosion(e.x, e.z, Math.min(e.radius, 4));
          if (this.quality !== 'low') {
            this.boom.position.set(e.x, 2.2, e.z);
            this.boomPeak = Math.min(260, 70 + e.radius * 45);
            this.boomT = 0.5;
          }
          this.shake = Math.max(this.shake, Math.min(0.55, e.radius * 0.13));
          break;
        case 'shot':
          if (e.team === 'player' && !e.heavy) this.particles.casing(e.x, e.z, this.clock + e.x);
          break;
        case 'hit':
          this.particles.spark(e.x, 0.9, e.z, 0xffffff);
          break;
        case 'blocked':
          this.particles.spark(e.x, 0.9, e.z, 0x9fd8ff);
          break;
        case 'enemyHeal':
          this.particles.puff(e.x, e.z, 0x60ff90);
          break;
        case 'reveal':
          this.particles.puff(e.x, e.z, 0x30303a);
          break;
        case 'mortar':
          this.particles.emit(e.x + 0.5, 1.1, e.z + 0.5, 0xb8b0a0, 0.3, 1.2, 0.8, 0, 1.6, 0, 0.6, false);
          break;
        case 'flame':
          // Khói và tàn lửa bay lên từ đầu vòi.
          if (Math.random() < 0.5) this.particles.emit(e.x, 1, e.z, 0xff7a20, 0.25, 0.9, 0.5, (Math.random() - 0.5) * 0.6, 1.4, (Math.random() - 0.5) * 0.6, 0.8, false, true);
          break;
        case 'barrage':
          for (let i = 0; i < 4; i++) this.particles.emit(e.x, 0.3, e.z, 0xe04030, 0.4, 2.2, 1.6 + i * 0.2, (i - 2) * 0.2, 1.2, 0.1 * i, 0.7, false);
          break;
        case 'death':
          this.particles.puff(e.x, e.z, e.kind === 'building' ? 0x555555 : 0xc8a070);
          break;
        case 'crush':
          this.particles.puff(e.x, e.z, 0xb08a50);
          break;
        case 'destroyed':
          if (e.kind !== 'barrel') {
            // Mảnh gỗ văng ra khi thùng hoặc hàng rào vỡ.
            this.particles.puff(e.x, e.z, 0x9a6a36);
            for (let i = 0; i < 6; i++) {
              const a = i * 1.05 + e.x;
              this.particles.emit(e.x, 0.6, e.z, i % 2 ? 0x7a5226 : 0xb08a50, 0.22, 0.18, 0.7, Math.sin(a) * 3, 3.5, Math.cos(a) * 3);
            }
          }
          break;
        case 'revive':
          this.particles.puff(e.x, e.z, 0x60ff90);
          break;
        case 'heal':
          for (const s of world.soldiers) if (s.alive && !s.hidden) this.particles.puff(s.x, s.z, 0x60ff90);
          break;
        case 'strikeCalled':
          // Khói đỏ đánh dấu vị trí pháo kích.
          for (let i = 0; i < 5; i++) this.particles.emit(e.x, 0.3, e.z, 0xe04030, 0.4, 2.2, 1.6 + i * 0.2, (i - 2) * 0.2, 1.2, 0.1 * i, 0.7, false);
          break;
        default:
          break;
      }
    }
  }

  // ---------- Tạo hình cho từng loại đối tượng ----------

  private soldierView(tint: number, weaponId: string): UnitView {
    const a = this.assets;
    let view: UnitView;
    if (!a) view = { root: createSoldier(tint, 1, tint), lastFlash: 0 };
    else {
      const rig = a.character('soldier', PLAYER_WEAPON[weaponId] ?? 'AK', tint);
      view = { root: rig.root, rig, flash: this.addMuzzle(rig.root), lastFlash: 0 };
    }
    const shield = new THREE.Sprite(this.shieldMat);
    shield.scale.setScalar(0.42);
    shield.position.set(0.55, 1.95, 0);
    shield.renderOrder = 12;
    shield.visible = false;
    view.root.add(shield);
    view.shield = shield;
    return view;
  }

  private machineView(def: EnemyDef): UnitView {
    const a = this.assets;
    const tint = (root: THREE.Object3D) => {
      const m = root.userData.bodyMat as THREE.MeshLambertMaterial | undefined;
      m?.color.setHex(def.color);
      return root;
    };
    let root: THREE.Object3D;
    switch (def.model) {
      case 'dog':
        root = createDog(def.color);
        break;
      case 'truck':
        root = createTruck(def.color, false);
        break;
      case 'jeep':
        root = tint(createVehicle('jeep', false));
        break;
      default: {
        const boss = def.behavior === 'boss';
        if (a) {
          root = new THREE.Group();
          const tank = a.prop('Tank', { material: 'Tank_Main', color: boss ? 0x2e2e30 : 0x7a3a2a });
          tank.scale.setScalar(boss ? 1.65 : 1.35);
          root.add(tank);
        } else {
          root = tint(createVehicle('tank'));
          if (boss) root.scale.setScalar(1.25);
        }
        if (boss) {
          // Cờ đỏ trên tháp pháo để nhận ra xe tăng chỉ huy.
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), new THREE.MeshLambertMaterial({ color: 0x222222 }));
          pole.position.set(-0.7, 3.3, -0.8);
          const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), new THREE.MeshBasicMaterial({ color: 0xd02020, side: THREE.DoubleSide }));
          flag.position.set(-0.25, 4.1, -0.8);
          root.add(pole, flag);
        }
      }
    }
    const view: UnitView = { root, machine: true, lastFlash: 0 };
    if (def.model !== 'dog' && def.model !== 'truck') {
      const flash = this.addMuzzle(root);
      flash.position.set(0, 1.6, def.model === 'tank' ? 2.4 * (def.behavior === 'boss' ? 1.25 : 1) : 1.2);
      flash.scale.setScalar(def.model === 'tank' ? 2 : 1.2);
      view.flash = flash;
    }
    return view;
  }

  private enemyView(def: EnemyDef): UnitView {
    const a = this.assets;
    let view: UnitView;
    if (def.model) view = this.machineView(def);
    else if (!a) view = { root: createEnemy(def), lastFlash: 0 };
    else if (def.behavior === 'turret') {
      // Ổ súng: vòng bao cát cố định và nòng súng xoay theo mục tiêu.
      const root = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const s = a.prop('SackTrench_Small');
        const ang = (i / 3) * Math.PI * 2;
        s.scale.setScalar(0.62);
        s.position.set(Math.sin(ang) * 0.75, 0, Math.cos(ang) * 0.75);
        s.rotation.y = ang;
        root.add(s);
      }
      const head = createEnemy(def);
      head.scale.setScalar(0.85);
      root.add(head);
      view = { root, head, lastFlash: 0 };
    } else {
      const look = ENEMY_LOOK[def.id] ?? { kind: 'enemy' as const, weapon: 'AK' as const };
      const rig = a.character(look.kind, look.weapon, look.tint, def.scale * 0.95);
      view = { root: rig.root, rig, flash: this.addMuzzle(rig.root), lastFlash: 0 };
    }
    // Các phần thân gốc (trước khi gắn thêm đồ), dùng để ẩn thân ninja khi tàng hình.
    const bodyParts = view.root.children.filter((c) => c !== view.flash);
    if (def.behavior === 'sniper') {
      const m = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.85, depthWrite: false });
      m.color.setRGB(3, 0.2, 0.15);
      const laser = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 1), m);
      laser.visible = false;
      view.root.add(laser);
      view.laser = laser;
    }
    if (def.behavior === 'suicide') {
      // Khối thuốc nổ đeo trước ngực, đèn nháy chậm. Vòng đỏ bán kính nổ chỉ hiện khi đã kích nổ.
      const vest = createBomberVest();
      vest.scale.setScalar(def.scale * 1.1);
      vest.position.set(0, 0.95 * def.scale, 0.3 * def.scale);
      view.root.add(vest);
      view.fuseLight = vest.getObjectByName('fuseLight');
      const ring = arcRing((def.aoe ?? 2.8) - 0.18, def.aoe ?? 2.8, 1, 0xff2a1a, 0.6);
      ring.position.y = 0.06;
      ring.visible = false;
      view.root.add(ring);
      view.fuseRing = ring;
    }
    const sc = def.scale;
    const back = (obj: THREE.Object3D, y: number, z = -0.36) => {
      obj.scale.multiplyScalar(sc);
      obj.position.set(0, y * sc, z * sc);
      view.root.add(obj);
    };
    if (def.heal) back(createMedicPack(), 1.0);
    if (def.mine) back(createMinePack(), 1.0);
    if (def.cloak) {
      back(createKatana(), 1.05, -0.3);
      const m = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending });
      m.color.setRGB(0.5, 0.7, 1);
      const ghost = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), m);
      ghost.scale.set(0.9 * sc, 1.9 * sc, 0.9 * sc);
      ghost.position.y = 0.9 * sc;
      ghost.castShadow = false;
      ghost.visible = false;
      view.root.add(ghost);
      view.ghost = ghost;
      view.bodyParts = bodyParts;
    }
    if (def.mortar) {
      const tube = createMortarTube();
      tube.scale.multiplyScalar(sc);
      tube.position.set(0.55 * sc, 0, 0.45 * sc);
      view.root.add(tube);
    }
    if (def.aura) {
      back(createOfficerFlag(), 0.55, -0.3);
      const ring = arcRing(def.aura.range - 0.12, def.aura.range, 1, 0xf0c040, 0.14);
      ring.position.y = 0.05;
      view.root.add(ring);
      view.auraRing = ring;
    }
    if (def.shield) {
      const sh = createRiotShield();
      sh.scale.setScalar(sc);
      sh.position.set(0.05 * sc, 0.75 * sc, 0.55 * sc);
      view.root.add(sh);
    }
    if (def.behavior === 'flamer') {
      const tanks = createFuelTanks();
      tanks.scale.setScalar(sc);
      tanks.position.set(0, 0.95 * sc, -0.38 * sc);
      view.root.add(tanks);
      const fl = createFlameCone();
      // Hình nón dài bằng tầm phun, rộng theo góc nón.
      const len = def.range;
      fl.scale.set(Math.tan(def.flameHalfAngle ?? 0.42) * len * 2, Math.tan(def.flameHalfAngle ?? 0.42) * len * 2, len);
      fl.position.set(0.15, 0.8, 0.7);
      fl.visible = false;
      view.root.add(fl);
      view.flame = fl;
    }
    if (def.behavior === 'spotter') {
      const pack = createRadioPack();
      pack.scale.setScalar(sc);
      pack.position.set(0, 1.0 * sc, -0.36 * sc);
      view.root.add(pack);
      view.radioLight = pack.getObjectByName('radioLight');
    }
    const alert = new THREE.Sprite(this.alertMat);
    alert.scale.set(0.45, 0.68, 1);
    alert.position.y = (def.model ? 1.3 : 1.75) * def.scale + 0.55;
    alert.renderOrder = 12;
    alert.visible = false;
    view.root.add(alert);
    view.alert = alert;
    return view;
  }

  private vehicleView(type: 'jeep' | 'tank'): UnitView {
    const a = this.assets;
    if (!a || type === 'jeep') return { root: createVehicle(type), lastFlash: 0 };
    const root = new THREE.Group();
    const tank = a.prop('Tank', { material: 'Tank_Main', color: 0x66763e });
    tank.scale.setScalar(1.35);
    root.add(tank);
    root.userData.bodyMat = undefined;
    const flash = this.addMuzzle(root);
    flash.position.set(0, 1.75, 2.6);
    flash.scale.setScalar(2);
    return { root, flash, lastFlash: 0 };
  }

  private prisonerView(): UnitView {
    const a = this.assets;
    if (!a) return { root: createPrisoner(), lastFlash: 0 };
    const rig = a.character('soldier', 'none' as WeaponModel, 0xe08a20);
    const pole = createPrisoner();
    // Chỉ giữ cột cờ của bản dựng bằng code (hai phần tử cuối).
    const flagParts = pole.children.slice(-2);
    for (const p of flagParts) rig.root.add(p);
    return { root: rig.root, rig, lastFlash: 0 };
  }

  private addMuzzle(parent: THREE.Object3D): THREE.Mesh {
    const m = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.95 });
    m.color.setRGB(4, 3, 1.2);
    const flash = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), m);
    flash.scale.set(1, 1, 1.8);
    flash.position.set(0.18, 0.78, 0.78);
    flash.visible = false;
    parent.add(flash);
    return flash;
  }

  private syncUnits<T extends Mover & { id: number }>(
    items: readonly T[], map: Map<number, UnitView>, make: (t: T) => UnitView, update: (t: T, v: UnitView) => void,
  ): void {
    const seen = new Set<number>();
    for (const it of items) {
      let v = map.get(it.id);
      if (!v) {
        v = make(it);
        map.set(it.id, v);
        this.dynamic.add(v.root);
      }
      update(it, v);
      seen.add(it.id);
    }
    for (const [id, v] of map) {
      if (!seen.has(id)) {
        this.dynamic.remove(v.root);
        v.rig?.dispose();
        map.delete(id);
      }
    }
  }

  private sync<T extends { id: number }>(
    items: readonly T[], map: Map<number, THREE.Object3D>, make: (t: T) => THREE.Object3D, update: (t: T, o: THREE.Object3D) => void,
  ): void {
    const seen = new Set<number>();
    for (const it of items) {
      let obj = map.get(it.id);
      if (!obj) {
        obj = make(it);
        map.set(it.id, obj);
        this.dynamic.add(obj);
      }
      update(it, obj);
      seen.add(it.id);
    }
    for (const [id, obj] of map) {
      if (!seen.has(id)) {
        this.dynamic.remove(obj);
        map.delete(id);
      }
    }
  }

  /** Cập nhật tư thế, hoạt ảnh, chớp lửa đầu nòng và nhấp nháy khi trúng đạn của một nhân vật. */
  private poseUnit(u: Mover & { alive: boolean }, v: UnitView, world: World, dt: number, walkBob: boolean): void {
    const shotAge = world.time - u.shotAt;
    v.root.position.set(u.x, 0, u.z);
    if (v.head) v.head.rotation.y = u.facing;
    else v.root.rotation.y = u.facing;
    if (v.rig) {
      if (!u.alive) v.rig.setState('dead');
      else if (u.moving) v.rig.setState(shotAge < 0.35 ? 'runShoot' : 'run');
      else v.rig.setState(shotAge < 0.6 ? 'shoot' : 'idle');
      if (u.hitFlash > 0 && v.lastFlash <= 0 && u.alive) v.rig.hitReact();
      v.rig.setFlash(u.hitFlash > 0);
      v.rig.update(dt);
    } else {
      animateUnit(v.head ?? v.root, u.alive && u.moving && walkBob, this.clock, u.id, shotAge);
      setFlash(v.head ?? v.root, u.hitFlash > 0);
      if (!u.alive && !v.machine) {
        const age = world.time - u.diedAt;
        v.root.rotation.x = -Math.min(1, age / 0.35) * 1.5;
      }
    }
    v.lastFlash = u.hitFlash;
    if (v.flash) v.flash.visible = u.alive && shotAge < 0.05;
    // Xác chìm dần xuống đất trước khi biến mất.
    if (!u.alive) v.root.position.y = -Math.max(0, world.time - u.diedAt - (CORPSE_TIME - 1.2)) * 0.9;
  }

  // ---------- Vẽ mỗi khung hình ----------

  render(world: World, dt: number): void {
    if (!this.hasLevel) return;
    this.clock += dt;
    const U = this.units;
    const O = this.objects;
    const seenBars = new Set<number>();
    const bar = (id: number, x: number, y: number, z: number, frac: number, width: number, color: number) => {
      let b = O.bars.get(id);
      if (!b) {
        b = createBar();
        O.bars.set(id, b);
        this.bars.add(b);
      }
      b.position.set(x, y, z);
      b.quaternion.copy(this.camera.quaternion);
      updateBar(b, frac, width, color);
      seenBars.add(id);
    };
    const showBody = (u: { alive: boolean; diedAt: number }) => u.alive || (u.diedAt >= 0 && world.time - u.diedAt < CORPSE_TIME);

    this.syncUnits(
      world.soldiers.filter((s) => !s.hidden && showBody(s)), U.soldiers,
      (s) => this.soldierView(s.tint, s.weapon.id),
      (s, v) => {
        this.poseUnit(s, v, world, dt, true);
        if (v.shield) v.shield.visible = s.alive && s.inCover;
        if (s.alive) bar(s.id, s.x, 1.95, s.z, s.hp / s.maxHp, 1.0, 0x6ee05a);
      },
    );
    this.syncUnits(
      world.enemies.filter(showBody), U.enemies,
      (e) => this.enemyView(e.def),
      (e: Enemy, v) => {
        this.poseUnit(e, v, world, dt, e.def.behavior !== 'turret' && e.def.model !== 'jeep' && e.def.model !== 'tank' && e.def.model !== 'truck');
        if (v.alert) v.alert.visible = e.alive && e.alert > 0 && e.def.behavior !== 'transport';
        if (v.laser) {
          const aiming = e.alive && e.aimT > 0;
          v.laser.visible = aiming;
          if (aiming) {
            // Tia laser hướng theo `facing` (đã quay về phía mục tiêu), dài tới điểm ngắm.
            const len = Math.hypot(e.aimX - e.x, e.aimZ - e.z);
            v.laser.position.set(0, 0.95, len / 2);
            v.laser.scale.set(1 + e.aimT, 1 + e.aimT, len);
            (v.laser.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.5 * Math.abs(Math.sin(this.clock * 20));
          }
        }
        if (v.ghost && v.bodyParts) {
          // Tàng hình: ẩn thân, chỉ còn bóng mờ lung linh.
          const hide = e.alive && e.cloaked === true;
          for (const p of v.bodyParts) p.visible = !hide;
          v.ghost.visible = hide;
          if (hide) (v.ghost.material as THREE.MeshBasicMaterial).opacity = 0.06 + 0.06 * Math.abs(Math.sin(this.clock * 6 + e.id));
          if (hide && v.alert) v.alert.visible = false;
        }
        if (v.auraRing) {
          v.auraRing.visible = e.alive;
          (v.auraRing.material as THREE.MeshBasicMaterial).opacity = 0.1 + 0.06 * Math.sin(this.clock * 3);
        }
        if (v.flame) {
          const on = e.alive && world.time - e.shotAt < 0.15;
          v.flame.visible = on;
          // Lửa chập chờn: đổi độ dài và độ sáng mỗi khung hình.
          if (on) {
            const f = 0.85 + 0.15 * Math.sin(this.clock * 47 + e.id);
            v.flame.scale.z = e.def.range * f;
            (v.flame.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.3 * Math.abs(Math.sin(this.clock * 31));
          }
        }
        if (v.radioLight) {
          // Vừa gọi pháo: đèn nháy nhanh trong 2 giây, bình thường nháy chậm.
          const calling = world.time - e.shotAt < 2;
          v.radioLight.visible = e.alive && Math.sin(this.clock * (calling ? 30 : 3)) > 0;
        }
        if (v.fuseLight) {
          const armed = e.alive && e.fuse !== undefined;
          v.fuseLight.visible = e.alive && Math.sin(this.clock * (armed ? 40 : 5)) > 0;
          if (v.fuseRing) {
            v.fuseRing.visible = armed;
            if (armed) {
              // Vòng nổ không quay theo lính; nhấp nháy nhanh khi sắp nổ.
              v.fuseRing.rotation.z = -v.root.rotation.y;
              (v.fuseRing.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.4 * Math.abs(Math.sin(this.clock * 18));
            }
          }
        }
        const top = 1.7 * e.def.scale + 0.25;
        if (e.alive && !e.cloaked && (e.hp < e.maxHp || e.alert > 0)) {
          bar(e.id, e.x, top, e.z, e.hp / e.maxHp, 1.0 * Math.max(1, e.def.scale * 0.8), 0xff4a3a);
        }
      },
    );
    this.syncUnits(
      world.vehicles.filter((v) => v.alive), U.vehicles,
      (v) => this.vehicleView(v.def.id),
      (veh, v) => {
        v.root.position.set(veh.x, 0, veh.z);
        v.root.rotation.y = veh.facing;
        animateUnit(v.root, false, this.clock, veh.id, world.time - veh.shotAt);
        setFlash(v.root, veh.hitFlash > 0);
        if (v.flash) v.flash.visible = world.time - veh.shotAt < 0.06;
        if (veh.occupied || veh.hp < veh.maxHp) bar(veh.id, veh.x, 2.9, veh.z, veh.hp / veh.maxHp, 2.2, 0x6ee05a);
      },
    );
    this.syncUnits(
      world.prisoners.filter((p) => !p.rescued).map((p) => ({
        ...p, radius: 0.4, hp: 1, maxHp: 1, facing: Math.sin(this.clock * 0.6 + p.id) * 0.6, hitFlash: 0, moving: false,
        shotAt: -10, diedAt: -1, alive: true,
      })),
      U.prisoners,
      () => this.prisonerView(),
      (p, v) => this.poseUnit(p, v, world, dt, false),
    );
    const esc = world.escort;
    if (esc && (esc.alive || world.time - esc.diedAt < CORPSE_TIME)) {
      if (!this.escortView) {
        this.escortView = { root: createTruck(0x5d7040, true), machine: true, lastFlash: 0 };
        this.dynamic.add(this.escortView.root);
      }
      const v = this.escortView;
      v.root.position.set(esc.x, 0, esc.z);
      v.root.rotation.y = esc.facing;
      animateUnit(v.root, false, this.clock, esc.id, 99);
      setFlash(v.root, esc.hitFlash > 0);
      if (!esc.alive) v.root.position.y = -Math.max(0, world.time - esc.diedAt - (CORPSE_TIME - 1.2)) * 0.9;
      if (esc.alive) bar(esc.id, esc.x, 3, esc.z, esc.hp / esc.maxHp, 2.4, 0x4aa8ff);
    } else if (this.escortView) {
      this.dynamic.remove(this.escortView.root);
      this.escortView = null;
    }
    if (this.tutorialRing) {
      const marker = tutorialInfo(world)?.marker;
      this.tutorialRing.visible = !!marker;
      if (marker) {
        this.tutorialRing.position.x = marker.x;
        this.tutorialRing.position.z = marker.z;
        this.tutorialRing.scale.setScalar(marker.r * (1 + Math.sin(this.clock * 5) * 0.08));
      }
    }
    const dz = world.level.defend;
    if (dz && this.defendRing && this.defendFill) {
      setArc(this.defendFill, world.defendProgress / dz.duration, dz.r - 0.6, dz.r - 0.22);
      const done = world.defendProgress >= dz.duration;
      (this.defendRing.material as THREE.MeshBasicMaterial).color.setHex(done ? 0x50ff90 : 0x50b0ff);
      (this.defendRing.material as THREE.MeshBasicMaterial).opacity = 0.6 + 0.3 * Math.sin(this.clock * 4);
    }
    for (const b of world.bombs) {
      const bv = this.bombViews.get(b.id);
      if (!bv) continue;
      bv.root.visible = !b.exploded;
      setArc(bv.plant, b.planted ? 1 : b.plant / BOMB_PLANT_TIME, 1.25, 1.5);
      bv.plant.visible = b.plant > 0 || b.planted;
      bv.bomb.visible = b.planted;
      bv.danger.visible = b.planted;
      if (b.planted) {
        // Đèn nháy nhanh dần khi sắp nổ.
        const rate = 4 + (1 - b.timer / 8) * 16;
        bv.light.visible = Math.sin(this.clock * rate) > 0;
        (bv.danger.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.35 * Math.abs(Math.sin(this.clock * rate * 0.5));
      }
    }
    this.sync(
      world.buildings, O.buildings,
      (b) => this.scenery.building(b),
      (b, o) => {
        o.getObjectByName('intact')!.visible = b.alive;
        o.getObjectByName('ruin')!.visible = !b.alive;
        setFlash(o, b.hitFlash > 0);
        if (b.alive && b.hp < b.maxHp) bar(b.id, b.x, 4, b.z, b.hp / b.maxHp, 2.4, 0xff4a3a);
      },
    );
    this.sync(world.obstacles, O.obstacles, (o) => this.scenery.obstacle(o), (ob, obj) => {
      const canopy = obj.userData.canopy as THREE.Object3D | undefined;
      if (canopy) {
        canopy.rotation.z = Math.sin(this.clock * 1.3 + ob.x * 0.7) * 0.035;
        canopy.rotation.x = Math.cos(this.clock * 1.1 + ob.z * 0.6) * 0.025;
      }
    });
    this.sync(
      world.pickups, O.pickups,
      (p) => this.pickupView(p.kind),
      (p, o) => {
        o.position.set(p.x, 0.55 + Math.sin(this.clock * 3 + p.id) * 0.12, p.z);
        o.rotation.y = this.clock * 2;
      },
    );
    this.sync(
      world.projectiles, O.projectiles,
      (p) => (p.kind === 'bomb' ? this.droppedBombView(p.aoe)
        : p.kind === 'mine' ? this.mineView(p.aoe)
          : p.kind === 'mortar' ? this.mortarView(p.aoe)
            : this.projectileView(p.kind, p.team === 'player')),
      (p, o) => {
        if (p.kind === 'grenade') {
          const k = p.dur > 0 ? p.t / p.dur : 1;
          o.position.set(p.x, 0.4 + 4 * 2.2 * k * (1 - k), p.z);
          o.rotation.x = this.clock * 10;
        } else if (p.kind === 'mine') {
          // Mìn mờ khi ở xa đội, rõ hơn khi đội tới gần (trong 5 đơn vị). Bị dẫm thì đèn nháy nhanh và hiện vòng nổ.
          o.position.set(p.x, 0, p.z);
          const a = world.anchor();
          const near = !!a && Math.hypot(a.x - p.x, a.z - p.z) < 5;
          const triggered = p.life >= 0;
          (o.userData.disc.material as THREE.MeshLambertMaterial).opacity = near || triggered ? 0.95 : 0.3;
          (o.userData.light as THREE.Object3D).visible = triggered
            ? Math.sin(this.clock * 40) > 0
            : p.t >= p.dur && Math.sin(this.clock * 2.2 + p.id) > 0.92;
          (o.userData.ring as THREE.Object3D).visible = triggered;
        } else if (p.kind === 'mortar') {
          // Đạn cối bay vòng cầu cao, vòng đỏ ở chỗ rơi nháy nhanh dần.
          const k = Math.min(1, p.t / p.dur);
          const shell = o.userData.shell as THREE.Object3D;
          shell.position.set(p.x, 0.6 + 4 * 7 * k * (1 - k), p.z);
          const ring = o.userData.ring as THREE.Mesh;
          ring.position.set(p.tx, 0.06, p.tz);
          (ring.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.4 * Math.abs(Math.sin(this.clock * (6 + k * 20)));
        } else if (p.kind === 'bomb') {
          // Bom rơi ra từ lính cảm tử: đèn nháy nhanh dần, vòng đỏ đánh dấu vùng nổ.
          const k = Math.min(1, p.t / p.dur);
          o.position.set(p.x, 0, p.z);
          const rate = 6 + k * 30;
          (o.userData.light as THREE.Object3D).visible = Math.sin(this.clock * rate) > 0;
          (o.userData.ring.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.45 * Math.abs(Math.sin(this.clock * rate * 0.5));
        } else if (p.kind === 'strike') {
          const k = Math.min(1, p.t / p.dur);
          o.position.set(p.x, 0, p.z);
          const missile = o.userData.missile as THREE.Object3D;
          missile.position.y = 0.6 + 20 * (1 - k);
          const ring = o.userData.ring as THREE.Object3D;
          ring.scale.setScalar(2.2 * (0.75 + 0.25 * Math.abs(Math.sin(this.clock * 8))));
        } else {
          o.position.set(p.x, 0.95, p.z);
          o.rotation.y = Math.atan2(p.vx, p.vz);
        }
      },
    );
    for (const [id, b] of O.bars) {
      if (!seenBars.has(id)) {
        this.bars.remove(b);
        O.bars.delete(id);
      }
    }

    // Vòng đánh dấu điểm đến và điểm rút quân.
    const mt = world.moveTarget;
    this.targetRing.visible = !!mt && !world.boarded;
    if (mt) {
      this.targetRing.position.set(mt.x, 0.05, mt.z);
      this.targetRing.scale.setScalar(1 + Math.sin(this.clock * 8) * 0.12);
    }
    const ex = world.level.extraction;
    if (ex) {
      const active = world.objectives().some((o) => o.type === 'reach' && o.active && !o.done);
      this.extractionRing.visible = active;
      this.extractionRing.scale.setScalar(ex.r * (1 + Math.sin(this.clock * 4) * 0.04));
    }

    this.dustTimer -= dt;
    if (this.dustTimer <= 0 && dt > 0) {
      this.dustTimer = 0.07;
      for (const v of world.vehicles) if (v.alive && v.occupied && v.moving) this.particles.dust(v.x, v.z, this.clock + v.id);
      // Bụi nhẹ dưới chân lính đang chạy.
      for (const s of world.soldiers) {
        if (s.alive && !s.hidden && s.moving && Math.sin(this.clock * 20 + s.id) > 0.6) {
          this.particles.emit(s.x, 0.1, s.z, 0xd8c09a, 0.15, 0.5, 0.5, 0, 0.3, 0, 0.35, false);
        }
      }
    }
    this.particles.update(dt);
    this.boomT = Math.max(0, this.boomT - dt);
    this.boom.intensity = this.boomPeak * (this.boomT / 0.5) ** 2;
    this.updateCamera(dt, world, false);
    if (this.quality !== 'low' && this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  private pickupView(kind: Parameters<typeof createPickup>[0]): THREE.Object3D {
    const a = this.assets;
    if (a && kind === 'medkit') {
      const g = new THREE.Group();
      const m = a.prop('Health');
      m.scale.setScalar(0.85);
      m.position.y = -0.3;
      g.add(m);
      return g;
    }
    return createPickup(kind);
  }

  private mineView(radius: number): THREE.Object3D {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.32, 0.08, 14),
      new THREE.MeshLambertMaterial({ color: 0x3a3a2a, transparent: true, opacity: 0.3 }),
    );
    disc.position.y = 0.04;
    const lm = new THREE.MeshBasicMaterial({ toneMapped: false });
    lm.color.setRGB(4, 0.4, 0.3);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), lm);
    light.position.y = 0.11;
    light.visible = false;
    const ring = arcRing(radius - 0.18, radius, 1, 0xff2a1a, 0.6);
    ring.position.y = 0.06;
    ring.visible = false;
    g.add(disc, light, ring);
    g.userData.disc = disc;
    g.userData.light = light;
    g.userData.ring = ring;
    return g;
  }

  private mortarView(radius: number): THREE.Object3D {
    const g = new THREE.Group();
    const shell = createProjectile({ kind: 'mortar' } as Parameters<typeof createProjectile>[0]);
    const ring = arcRing(radius - 0.18, radius, 1, 0xff2a1a, 0.5);
    g.add(shell, ring);
    g.userData.shell = shell;
    g.userData.ring = ring;
    return g;
  }

  private droppedBombView(radius: number): THREE.Object3D {
    const g = new THREE.Group();
    const vest = createBomberVest();
    vest.position.y = 0.12;
    vest.rotation.x = -Math.PI / 2;
    const ring = arcRing(radius - 0.18, radius, 1, 0xff2a1a, 0.6);
    ring.position.y = 0.06;
    g.add(vest, ring);
    g.userData.light = vest.getObjectByName('fuseLight');
    g.userData.ring = ring;
    return g;
  }

  private projectileView(kind: Parameters<typeof createProjectile>[0]['kind'], player: boolean): THREE.Object3D {
    const a = this.assets;
    if (kind === 'strike') {
      const g = new THREE.Group();
      const missile = createProjectile({ kind } as Parameters<typeof createProjectile>[0]);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.9, 1, 32),
        new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.45, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      g.add(missile, ring);
      g.userData.missile = missile;
      g.userData.ring = ring;
      return g;
    }
    if (a && kind === 'grenade') {
      const g = new THREE.Group();
      const m = a.prop('Grenade');
      m.scale.setScalar(0.55);
      m.position.y = -0.15;
      g.add(m);
      return g;
    }
    return createProjectile({ kind, team: player ? 'player' : 'enemy' } as Parameters<typeof createProjectile>[0]);
  }

  private updateCamera(dt: number, world: World, snap: boolean): void {
    const a = world.anchor();
    const lv = world.level;
    if (a) {
      const k = snap ? 1 : 1 - Math.exp(-5 * dt);
      const mx = Math.max(0, lv.width / 2 - 7);
      const mz = Math.max(0, lv.depth / 2 - 6);
      // Nhìn lệch về phía trước theo hướng di chuyển một chút.
      const lead = world.moveInput.z * 2;
      this.focus.x += (clamp(a.x + world.moveInput.x * 2, -mx, mx) - this.focus.x) * k;
      this.focus.z += (clamp(a.z + lead - 1.5, -mz, mz) - this.focus.z) * k;
    }
    // Màn hình dọc cần lùi camera ra xa hơn để thấy đủ chiều ngang.
    const scale = clamp(1.25 / this.camera.aspect, 1, 1.9);
    this.shake = Math.max(0, this.shake - dt * 1.5);
    const sx = (Math.random() - 0.5) * this.shake;
    const sz = (Math.random() - 0.5) * this.shake;
    this.camera.position.set(
      this.focus.x + CAM_OFFSET.x + sx, CAM_OFFSET.y * scale, this.focus.z + CAM_OFFSET.z * scale + sz,
    );
    this.camera.lookAt(this.focus.x, 0, this.focus.z);
    this.sun.position.set(this.focus.x - 12, 28, this.focus.z + 14);
    this.sun.target.position.set(this.focus.x, 0, this.focus.z);
    this.sun.target.updateMatrixWorld();
    this.rim.position.set(this.focus.x + 10, 14, this.focus.z - 16);
    this.rim.target.position.set(this.focus.x, 0, this.focus.z);
    this.rim.target.updateMatrixWorld();
  }

  get currentQuality(): Quality {
    return this.quality;
  }
}
