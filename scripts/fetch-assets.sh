#!/bin/bash
# Tải các model cần dùng của "Toon Shooter Game Kit" (Quaternius, CC0) vào assets-src/.
# Nguồn gốc: https://quaternius.com/packs/toonshootergamekit.html
# Bản mirror dùng để tải tự động: https://github.com/MarcoPaoletta/xogot---toon-shooter
set -euo pipefail
cd "$(dirname "$0")/.."

BASE="https://raw.githubusercontent.com/MarcoPaoletta/xogot---toon-shooter/main/assets/Toon%20Shooter%20Game%20Kit%20-%20Dec%202022"
OUT="assets-src"
mkdir -p "$OUT/Characters/glTF" "$OUT/Environment/glTF" "$OUT/Guns/glTF"

get() {
  local dest="$OUT/$1"
  if [ ! -s "$dest" ]; then
    curl -sfL -m 120 "$BASE/$1" -o "$dest"
  fi
  echo "ok $1"
}

for c in Soldier Enemy Hazmat; do get "Characters/glTF/Character_$c.gltf"; done
for e in SackTrench SackTrench_Small Fence_Long Crate CardboardBoxes_1 CardboardBoxes_3 Container_Small \
  ExplodingBarrel Debris_Tires Debris_Pile Pallet Structure_1 Tank Tree_1 Tree_2 Tree_3 Tree_4 WaterTank_Platform \
  Health GasTank TrafficCone WoodPlanks Barrier_Single BrickWall_2 MetalFence Container_Long Structure_2; do
  get "Environment/glTF/$e.gltf"
done
get "Guns/glTF/Grenade.gltf"
get "LICENSE.txt"
