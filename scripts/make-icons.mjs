// Tạo biểu tượng PNG cho PWA (mũ sắt vàng cát có kính bảo hộ trên nền xanh quân đội).
// Chạy: node scripts/make-icons.mjs. Không cần thư viện ngoài: tự vẽ điểm ảnh và mã hóa PNG bằng zlib.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(OUT, { recursive: true });

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x / size, y / size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const BG_TOP = [74, 106, 52];
const BG_BOTTOM = [42, 64, 30];
const HELMET = [196, 168, 106];
const HELMET_DARK = [140, 116, 66];
const FACE = [242, 192, 138];
const GOGGLE = [106, 192, 255];
const DARK = [40, 30, 20];

/** Vẽ một điểm (u, v trong 0..1). `pad`: lề an toàn cho biểu tượng maskable. */
function draw(u, v, pad, rounded) {
  // Nền bo góc (biểu tượng thường) hoặc phủ kín (maskable).
  if (rounded) {
    const r = 0.2;
    const dx = Math.max(0, Math.abs(u - 0.5) - (0.5 - r));
    const dy = Math.max(0, Math.abs(v - 0.5) - (0.5 - r));
    if (dx * dx + dy * dy > r * r) return [0, 0, 0, 0];
  }
  let c = mix(BG_TOP, BG_BOTTOM, v);
  const s = 1 - pad * 2;
  const x = (u - pad) / s - 0.5;
  const y = (v - pad) / s - 0.5;
  // Mặt (ellipse) phía dưới mũ.
  if ((x / 0.27) ** 2 + ((y - 0.12) / 0.28) ** 2 < 1) c = FACE;
  // Mũ sắt: nửa ellipse trên, có vành.
  if (y < 0.04 && (x / 0.36) ** 2 + ((y + 0.02) / 0.34) ** 2 < 1) c = (x + y * 0.4) < -0.12 ? mix(HELMET, [255, 240, 200], 0.25) : HELMET;
  if (Math.abs(y - 0.04) < 0.035 && Math.abs(x) < 0.4) c = HELMET_DARK;
  // Kính bảo hộ: hai ô tròn xanh viền tối.
  for (const gx of [-0.11, 0.11]) {
    const d = ((x - gx) / 0.095) ** 2 + ((y + 0.0) / 0.075) ** 2;
    if (d < 1) c = d > 0.62 ? DARK : GOGGLE;
  }
  // Miệng cười.
  const my = y - 0.24;
  if (Math.abs(Math.hypot(x, my + 0.06) - 0.1) < 0.014 && my > -0.02) c = DARK;
  return [...c, 255];
}

for (const [name, size, pad, rounded] of [
  ['icon-192.png', 192, 0.08, true], ['icon-512.png', 512, 0.08, true], ['maskable-512.png', 512, 0.18, false],
  ['apple-touch-icon.png', 180, 0.1, false],
]) {
  writeFileSync(join(OUT, name), png(size, (u, v) => draw(u, v, pad, rounded)));
  console.log(`public/icons/${name}`);
}
