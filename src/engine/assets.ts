import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

export type CharacterKind = 'soldier' | 'enemy' | 'hazmat';
export type WeaponModel = 'AK' | 'SMG' | 'Shotgun' | 'RocketLauncher' | 'Sniper';

/** Các đạo cụ môi trường lấy từ bộ Toon Shooter Game Kit (Quaternius, CC0). */
export const PROP_NAMES = [
  'SackTrench', 'SackTrench_Small', 'Fence_Long', 'Crate', 'CardboardBoxes_1',
  'CardboardBoxes_3', 'Container_Small', 'ExplodingBarrel', 'Debris_Tires', 'Debris_Pile', 'Pallet',
  'Structure_1', 'Tank', 'Tree_1', 'Tree_2', 'Tree_3', 'Tree_4', 'WaterTank_Platform', 'Health', 'GasTank',
  'TrafficCone', 'WoodPlanks', 'Grenade', 'Barrier_Single', 'BrickWall_2', 'MetalFence', 'Container_Long', 'Structure_2',
] as const;
export type PropName = (typeof PROP_NAMES)[number];

const CHARACTER_KINDS: CharacterKind[] = ['soldier', 'enemy', 'hazmat'];
const WEAPONS: WeaponModel[] = ['AK', 'SMG', 'Shotgun', 'RocketLauncher', 'Sniper'];
/** Tên vật liệu quần áo chính của từng nhân vật, dùng để đổi màu theo phe và loại lính. */
const MAIN_MATERIAL: Record<CharacterKind, string> = {
  soldier: 'Character_Main',
  enemy: 'Enemy_Red',
  hazmat: 'Hazmat_Main',
};
/** Nhân vật gốc cao khoảng 2,2 đơn vị; thu nhỏ để hợp với kích thước va chạm của game. */
export const CHARACTER_SCALE = 0.68;

interface CharacterAsset {
  scene: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
}

function prepare(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const sm = m as THREE.MeshStandardMaterial;
      if (sm.isMeshStandardMaterial) {
        sm.roughness = 0.75;
        sm.metalness = 0;
      }
    }
  });
}

/** Đưa đạo cụ về gốc tọa độ: tâm nằm ở (0, 0), đáy chạm y = 0. Lưu kích thước vào userData.size. */
function normalize(scene: THREE.Object3D): THREE.Group {
  const box = new THREE.Box3().setFromObject(scene);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  scene.position.set(-center.x, -box.min.y, -center.z);
  const g = new THREE.Group();
  g.add(scene);
  g.userData.size = size;
  return g;
}

/** Độ dày viền (theo đơn vị của model gốc, nhân vật gốc cao khoảng 2,2). */
const OUTLINE_THICKNESS = 0.028;
let outlineMat: THREE.MeshBasicMaterial | null = null;
/** Vật liệu viền: vỏ lật mặt, đẩy đỉnh ra theo pháp tuyến (sau skinning nên chạy đúng với hoạt ảnh xương). */
function outlineMaterial(): THREE.MeshBasicMaterial {
  if (outlineMat) return outlineMat;
  const m = new THREE.MeshBasicMaterial({ color: 0x1c140e, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <skinning_vertex>',
      `#include <skinning_vertex>
       transformed += normalize(objectNormal) * ${OUTLINE_THICKNESS.toFixed(4)};`,
    );
  };
  outlineMat = m;
  return m;
}

const rigidOutlines = new Map<string, THREE.MeshBasicMaterial>();
/** Viền cho mesh không có xương (đầu của lính phe ta): đẩy đỉnh theo pháp tuyến với độ dày tính theo hệ tọa độ của mesh. */
function rigidOutlineMaterial(thickness: number): THREE.MeshBasicMaterial {
  const key = thickness.toFixed(4);
  let m = rigidOutlines.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: 0x1c140e, side: THREE.BackSide });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         transformed += normalize(normal) * ${key};`,
      );
    };
    rigidOutlines.set(key, m);
  }
  return m;
}

/** Tỉ lệ chibi: đầu phóng to, thân thu nhỏ để chiều cao chung gần như cũ. */
const CHIBI_HEAD = 1.65;
const CHIBI_BODY = 0.88;

export class Assets {
  /** Bật viền tối quanh nhân vật (áp dụng cho nhân vật tạo sau khi đổi). */
  outlines = true;

  private constructor(
    private readonly characters: Map<CharacterKind, CharacterAsset>,
    private readonly props: Map<PropName, THREE.Group>,
  ) {}

  /** Tải toàn bộ model. `onProgress` nhận giá trị 0..1. Ném lỗi nếu thiếu file. */
  static async load(base: string, onProgress: (k: number) => void): Promise<Assets> {
    const loader = new GLTFLoader();
    const total = CHARACTER_KINDS.length + PROP_NAMES.length;
    let done = 0;
    const tick = () => onProgress(++done / total);

    const charEntries = await Promise.all(
      CHARACTER_KINDS.map(async (kind) => {
        const gltf = await loader.loadAsync(`${base}models/${kind}.glb`);
        prepare(gltf.scene);
        tick();
        const clips = new Map(gltf.animations.map((a) => [a.name, a] as const));
        return [kind, { scene: gltf.scene, clips }] as const;
      }),
    );
    const propEntries = await Promise.all(
      PROP_NAMES.map(async (name) => {
        const gltf = await loader.loadAsync(`${base}models/${name}.glb`);
        prepare(gltf.scene);
        tick();
        return [name, normalize(gltf.scene)] as const;
      }),
    );
    return new Assets(new Map(charEntries), new Map(propEntries));
  }

  /** Kích thước gốc của đạo cụ. */
  size(name: PropName): THREE.Vector3 {
    return (this.props.get(name)!.userData.size as THREE.Vector3).clone();
  }

  /** Bản sao đạo cụ (dùng chung hình học và vật liệu). `tint` đổi màu toàn bộ vật liệu có tên chứa `tintMaterial`. */
  prop(name: PropName, tint?: { material: string; color: number }): THREE.Group {
    const src = this.props.get(name)!;
    const g = src.clone(true);
    if (tint) {
      g.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const m = mesh.material as THREE.MeshStandardMaterial;
        if (m.name.includes(tint.material)) {
          const c = m.clone();
          c.color.setHex(tint.color);
          mesh.material = c;
        }
      });
    }
    return g;
  }

  /** Tạo nhân vật có hoạt ảnh. Mỗi nhân vật có vật liệu riêng để đổi màu và nhấp nháy khi trúng đạn. */
  character(kind: CharacterKind, weapon: WeaponModel, tint?: number, scale = 1): CharacterRig {
    const asset = this.characters.get(kind)!;
    const model = cloneSkinned(asset.scene);
    const flashMats: THREE.MeshStandardMaterial[] = [];
    const cache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    const outlined: THREE.SkinnedMesh[] = [];
    const rigid: THREE.Mesh[] = [];
    model.traverse((o) => {
      // Phóng to xương đầu: cả mesh đầu cứng (lính ta) lẫn mesh đầu có skin (địch) đều lớn theo.
      if ((o as THREE.Bone).isBone && o.name === 'Head') o.scale.multiplyScalar(CHIBI_HEAD);
      const mesh = o as THREE.Mesh;
      if (WEAPONS.includes(o.name as WeaponModel)) o.visible = o.name === weapon;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      const src = mesh.material as THREE.MeshStandardMaterial;
      let m = cache.get(src);
      if (!m) {
        m = src.clone();
        if (tint !== undefined && src.name === MAIN_MATERIAL[kind]) m.color.setHex(tint);
        cache.set(src, m);
        flashMats.push(m);
      }
      mesh.material = m;
      if (this.outlines && (mesh as THREE.SkinnedMesh).isSkinnedMesh && mesh.visible) outlined.push(mesh as THREE.SkinnedMesh);
      else if (this.outlines && !(mesh as THREE.SkinnedMesh).isSkinnedMesh && (mesh.parent as THREE.Bone | null)?.isBone && mesh.parent!.name === 'Head') rigid.push(mesh);
    });
    model.updateMatrixWorld(true);
    for (const mesh of rigid) {
      const ws = mesh.getWorldScale(new THREE.Vector3());
      const line = new THREE.Mesh(mesh.geometry, rigidOutlineMaterial(OUTLINE_THICKNESS / Math.max(0.01, ws.x)));
      line.castShadow = false;
      line.receiveShadow = false;
      mesh.add(line);
    }
    for (const mesh of outlined) {
      const line = new THREE.SkinnedMesh(mesh.geometry, outlineMaterial());
      line.bind(mesh.skeleton, mesh.bindMatrix);
      line.frustumCulled = false;
      line.castShadow = false;
      line.receiveShadow = false;
      mesh.add(line);
    }
    model.scale.setScalar(CHARACTER_SCALE * CHIBI_BODY * scale);
    return new CharacterRig(model, asset.clips, flashMats);
  }
}

export type RigState = 'idle' | 'run' | 'shoot' | 'runShoot' | 'dead';

const STATE_CLIP: Record<RigState, string> = {
  idle: 'Idle',
  run: 'Run_Gun',
  shoot: 'Idle_Shoot',
  runShoot: 'Run_Shoot',
  dead: 'Death',
};

/** Nhân vật có xương: giữ AnimationMixer và chuyển hoạt ảnh mượt giữa các trạng thái. */
export class CharacterRig {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private state: RigState | null = null;
  private flashing = false;

  constructor(
    model: THREE.Object3D,
    clips: Map<string, THREE.AnimationClip>,
    private readonly materials: THREE.MeshStandardMaterial[],
  ) {
    this.root.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    for (const [name, clip] of clips) {
      const action = this.mixer.clipAction(clip);
      if (name === 'Death') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(name, action);
    }
    // Lệch pha để cả đội không chạy cùng một nhịp.
    this.mixer.setTime(Math.random() * 2);
  }

  setState(state: RigState): void {
    if (state === this.state) return;
    const next = this.actions.get(STATE_CLIP[state]);
    if (!next) return;
    const prev = this.state ? this.actions.get(STATE_CLIP[this.state]) : undefined;
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, state === 'dead' ? 0.1 : 0.18, false);
    this.state = state;
  }

  /** Phát hoạt ảnh trúng đạn chồng lên hoạt ảnh hiện tại. */
  hitReact(): void {
    const a = this.actions.get('HitReact');
    if (!a || this.state === 'dead') return;
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.setEffectiveWeight(0.6);
    a.play();
  }

  setFlash(on: boolean): void {
    if (on === this.flashing) return;
    this.flashing = on;
    for (const m of this.materials) {
      m.emissive.setHex(on ? 0xffffff : 0x000000);
      m.emissiveIntensity = on ? 0.55 : 0;
    }
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    for (const m of this.materials) m.dispose();
  }
}
