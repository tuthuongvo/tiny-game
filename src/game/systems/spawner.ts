import { dist } from '../../core/math';
import type { World } from '../world';
import { collide } from './movement';

/** Kích hoạt các đợt tiếp viện khi đội vào vùng, tới thời điểm định sẵn, hoặc đã giữ vùng phòng thủ đủ lâu. */
export function updateWaves(w: World): void {
  const waves = w.level.waves;
  if (!waves) return;
  const a = w.anchor();
  // Trên bản đồ hết địch mà đội chưa vào vùng kích hoạt: tiếp viện vẫn tới, để mục tiêu "tiêu diệt hết" không bị kẹt.
  const fieldClear = !w.enemies.some((e) => e.alive);
  waves.forEach((wave, i) => {
    if (w.wavesFired[i]) return;
    const t = wave.trigger;
    let fire: boolean;
    if (t.kind === 'zone') fire = fieldClear || (!!a && dist(a.x, a.z, t.x, t.z) <= t.r);
    else if (t.kind === 'time') fire = w.time >= t.at;
    else fire = w.defendProgress >= t.at;
    if (!fire) return;
    w.wavesFired[i] = true;
    if (wave.truck) {
      // Lính ngồi trên xe chở quân, xuống xe khi tới điểm thả.
      const truck = w.spawnEnemy('truck', wave.truck.from.x, wave.truck.from.z, false);
      truck.cargo = wave.enemies.map((e) => e.type);
      truck.drop = { ...wave.truck.to };
      truck.home = { ...wave.truck.from };
      truck.alert = 999;
    } else {
      for (const s of wave.enemies) {
        const e = w.spawnEnemy(s.type, s.x, s.z, true);
        // Lính tiếp viện đã biết vị trí đội nên lao vào ngay.
        e.alert = 12;
        collide(w, e, false);
      }
    }
    w.events.push({ type: 'reinforce', count: wave.enemies.length });
  });
}

/** Thả lính từ xe chở quân xuống quanh vị trí của xe. */
export function unloadTruck(w: World, truckX: number, truckZ: number, cargo: string[], alive: boolean): void {
  cargo.forEach((type, i) => {
    const a = (i / Math.max(1, cargo.length)) * Math.PI * 2;
    const e = w.spawnEnemy(type, truckX + Math.sin(a) * 2, truckZ + Math.cos(a) * 2, true);
    e.alert = 12;
    collide(w, e, false);
    // Xe bị phá khi còn chở quân: lính trên xe chết theo (vẫn được tính điểm và kinh nghiệm).
    if (!alive) w.hurtEnemy(e, 1e6);
  });
}
