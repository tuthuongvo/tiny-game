export type Headgear = 'helmet' | 'beret';

export interface OutfitDef {
  id: string;
  name: string;
  /** Màu áo và mũ, áp dụng lên model và chân dung lính. */
  color: number;
  headgear: Headgear;
  /** Giá bằng kim cương. 0 là có sẵn từ đầu. */
  cost: number;
}

export const OUTFITS: OutfitDef[] = [
  { id: 'desert', name: 'Sa mạc', color: 0xb39a62, headgear: 'helmet', cost: 0 },
  { id: 'jungle', name: 'Rừng rậm', color: 0x5a7a2a, headgear: 'helmet', cost: 0 },
  { id: 'redBeret', name: 'Mũ nồi đỏ', color: 0xa0302a, headgear: 'beret', cost: 0 },
  { id: 'steel', name: 'Thép xanh', color: 0x4f6272, headgear: 'helmet', cost: 0 },
  { id: 'navy', name: 'Hải quân', color: 0x2f4a7a, headgear: 'helmet', cost: 15 },
  { id: 'urban', name: 'Đô thị', color: 0x5a5a62, headgear: 'helmet', cost: 15 },
  { id: 'greenBeret', name: 'Mũ nồi xanh', color: 0x3a6a2a, headgear: 'beret', cost: 20 },
  { id: 'arctic', name: 'Băng tuyết', color: 0xd8dde4, headgear: 'helmet', cost: 20 },
  { id: 'pink', name: 'Hồng phấn', color: 0xd86a9a, headgear: 'beret', cost: 25 },
  { id: 'blackOps', name: 'Đặc nhiệm đêm', color: 0x1e1e22, headgear: 'beret', cost: 30 },
  { id: 'gold', name: 'Hoàng kim', color: 0xd4a020, headgear: 'helmet', cost: 60 },
];

export const FREE_OUTFITS = OUTFITS.filter((o) => o.cost === 0).map((o) => o.id);
export const outfitById = (id: string): OutfitDef => OUTFITS.find((o) => o.id === id) ?? OUTFITS[0];
