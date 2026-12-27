/** Exact projection of the pointer on the lens where the two spine discs overlap: paper does not stretch. */
export function constrain(W: number, H: number, gy: number, px: number, py: number): [number, number] {
  'worklet';
  const gb = H - gy;
  const r1q = W * W + gy * gy;
  const r2q = W * W + gb * gb;
  const eps = 1e-12;
  const d1q = px * px + py * py;
  const qy = py - H;
  const d2q = px * px + qy * qy;
  const in1 = d1q <= r1q * (1 + eps);
  const in2 = d2q <= r2q * (1 + eps);
  if (in1 && in2) return [px, py];
  if (!in1) {
    const k = Math.sqrt(r1q / d1q);
    const x = px * k;
    const y = py * k;
    if (x * x + (y - H) * (y - H) <= r2q * (1 + eps)) return [x, y];
  }
  if (!in2) {
    const k = Math.sqrt(r2q / d2q);
    const x = px * k;
    const y = H + qy * k;
    if (x * x + y * y <= r1q * (1 + eps)) return [x, y];
  }
  return [px >= 0 ? W : -W, gy];
}
