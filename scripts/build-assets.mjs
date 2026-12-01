// Chuyển model glTF trong assets-src/ thành GLB gọn nhẹ trong public/models/.
// Chạy: npm run assets (cần chạy scripts/fetch-assets.sh trước nếu chưa có assets-src/).
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { dedup, prune, resample, weld } from '@gltf-transform/functions';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'assets-src');
const OUT = join(ROOT, 'public', 'models');

const CHARACTERS = ['Soldier', 'Enemy', 'Hazmat'];
const KEEP_ANIMS = new Set(['Death', 'HitReact', 'Idle', 'Idle_Shoot', 'Run', 'Run_Gun', 'Run_Shoot', 'Walk_Shoot']);
const KEEP_WEAPONS = new Set(['AK', 'SMG', 'Shotgun', 'RocketLauncher', 'Sniper']);
const ALL_WEAPONS = new Set([
  'AK', 'GrenadeLauncher', 'Knife_1', 'Knife_2', 'Pistol', 'Revolver', 'Revolver_Small', 'RocketLauncher',
  'ShortCannon', 'Shotgun', 'Shovel', 'SMG', 'Sniper', 'Sniper_2',
]);
const PROPS = [
  'SackTrench', 'SackTrench_Small', 'Fence_Long', 'Crate', 'CardboardBoxes_1', 'CardboardBoxes_3', 'Container_Small',
  'ExplodingBarrel', 'Debris_Tires', 'Debris_Pile', 'Pallet', 'Structure_1', 'Tank', 'Tree_1', 'Tree_2', 'Tree_3',
  'Tree_4', 'WaterTank_Platform', 'Health', 'GasTank', 'TrafficCone', 'WoodPlanks',
  'Barrier_Single', 'BrickWall_2', 'MetalFence', 'Container_Long', 'Structure_2',
];
const GUNS = ['Grenade'];

const io = new NodeIO();
mkdirSync(OUT, { recursive: true });

async function convert(src, dest, edit) {
  if (!existsSync(src)) throw new Error(`Thiếu ${src}. Hãy chạy scripts/fetch-assets.sh trước.`);
  const doc = await io.read(src);
  if (edit) edit(doc);
  await doc.transform(resample(), weld(), dedup(), prune());
  await io.write(dest, doc);
  const kb = (statSync(dest).size / 1024).toFixed(0);
  console.log(`${dest.replace(ROOT + '/', '')}: ${kb} KB`);
}

for (const c of CHARACTERS) {
  await convert(join(SRC, 'Characters/glTF', `Character_${c}.gltf`), join(OUT, `${c.toLowerCase()}.glb`), (doc) => {
    const root = doc.getRoot();
    for (const a of root.listAnimations()) if (!KEEP_ANIMS.has(a.getName())) a.dispose();
    for (const n of root.listNodes()) {
      const name = n.getName();
      if (ALL_WEAPONS.has(name) && !KEEP_WEAPONS.has(name)) n.dispose();
    }
  });
}
for (const p of PROPS) await convert(join(SRC, 'Environment/glTF', `${p}.gltf`), join(OUT, `${p}.glb`));
for (const g of GUNS) await convert(join(SRC, 'Guns/glTF', `${g}.gltf`), join(OUT, `${g}.glb`));
copyFileSync(join(SRC, 'LICENSE.txt'), join(OUT, 'LICENSE.txt'));
