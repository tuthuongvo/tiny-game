export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const dist = (ax: number, az: number, bx: number, bz: number): number => Math.hypot(bx - ax, bz - az);
export const dist2 = (ax: number, az: number, bx: number, bz: number): number => {
  const dx = bx - ax;
  const dz = bz - az;
  return dx * dx + dz * dz;
};
/** Góc quay quanh trục Y để hướng về (dx, dz). */
export const facingOf = (dx: number, dz: number): number => Math.atan2(dx, dz);

/** Đổi tọa độ con trỏ trên màn hình sang tọa độ chuẩn hóa thiết bị (NDC, -1..1). */
export function screenToNdc(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  return {
    x: ((clientX - rect.left) / rect.width) * 2 - 1,
    y: -(((clientY - rect.top) / rect.height) * 2 - 1),
  };
}
