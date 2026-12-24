// Pure fold geometry. No DOM and no trigonometry: only + - * / and sqrt,
// so the TypeScript and Dart versions return identical numbers.
// Canonical space: spine at x=0, sheet in [0,W]x[0,H], y pointing down.
// dir=1: the right sheet turns to the left. dir=-1: mirrored in x.
// Polygons are flat [x0,y0,x1,y1,...] arrays to avoid objects on every frame.

export interface Fold {
  flat: boolean;
  /** Grabbed point once constrained, in book coordinates. */
  px: number;
  py: number;
  /** 0 = sheet lying flat, 1 = sheet fully turned. */
  t: number;
  /** Fold line: a point on it and the unit normal towards the lifted part. */
  mx: number;
  my: number;
  nx: number;
  ny: number;
  /** Largest depth of the flap, measured from the fold line. */
  depth: number;
  /** Part of the front still lying flat, in local sheet coordinates. */
  frontClip: number[];
  /** Lifted part, in local coordinates of the back page. */
  backClip: number[];
  /** matrix(a,b,c,d,e,f) that places the back page; origin at the top of the spine. */
  back: [number, number, number, number, number, number];
}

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

export function fold(W: number, H: number, gyIn: number, pxIn: number, pyIn: number, dir: 1 | -1): Fold {
  'worklet';
  const gy = gyIn < 0 ? 0 : gyIn > H ? H : gyIn;
  // A non-finite pointer leaves the sheet still.
  const ok = Number.isFinite(pxIn) && Number.isFinite(pyIn);
  // Bounds the distance so squaring it cannot overflow.
  const lim = 1e6 * (W + H);
  const cx = ok ? Math.max(-lim, Math.min(lim, pxIn * dir)) : W;
  const cy = ok ? Math.max(-lim, Math.min(lim, pyIn)) : gy;
  const [px, py] = constrain(W, H, gy, cx, cy);
  const dx = W - px;
  const dy = gy - py;
  const len = Math.sqrt(dx * dx + dy * dy);
  const flat = !(len > 1e-6 * W);
  const nx = flat ? 1 : dx / len;
  const ny = flat ? 0 : dy / len;
  const mx = flat ? W : (W + px) / 2;
  const my = flat ? gy : (gy + py) / 2;
  const c = mx * nx + my * ny;

  // Cuts the rectangle along the line; both parts share the same cut points.
  const rx = [0, W, W, 0];
  const ry = [0, 0, H, H];
  const frontClip: number[] = [];
  const backClip: number[] = [];
  let depth = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const ax = rx[i], ay = ry[i], bx = rx[j], by = ry[j];
    const da = flat ? -1 : ax * nx + ay * ny - c;
    const db = flat ? -1 : bx * nx + by * ny - c;
    if (da > depth) depth = da;
    // Front local x is x when dir=1 and W-x when dir=-1. The back is the opposite.
    if (da <= 0) frontClip.push(dir === 1 ? ax : W - ax, ay);
    if (da >= 0) backClip.push(dir === 1 ? W - ax : ax, ay);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const s = da / (da - db);
      const ix = ax + (bx - ax) * s;
      const iy = ay + (by - ay) * s;
      frontClip.push(dir === 1 ? ix : W - ix, iy);
      backClip.push(dir === 1 ? W - ix : ix, iy);
    }
  }

  // Reflection R(q) = q - 2(q·n - c)n. The back page is already mirrored by its
  // layout, so reflection + mirror = pure rotation and the text stays readable.
  const cos = 2 * nx * nx - 1;
  const sin = 2 * nx * ny;
  const ox = dir === 1 ? W : 0; // local corner (0,0) of the back page on the sheet
  const k = 2 * (ox * nx - c);
  const ex = ox - k * nx;
  const ey = -k * ny;
  return {
    flat,
    px: px * dir, py, t: (W - px) / (2 * W),
    mx: mx * dir, my, nx: nx * dir, ny,
    depth, frontClip, backClip,
    back: dir === 1 ? [cos, sin, -sin, cos, ex, ey] : [cos, -sin, sin, cos, -ex, ey],
  };
}

/** Closed-form damped spring: position and velocity at time s, in seconds. */
export function spring(from: number, to: number, v0: number, omega: number, zeta: number, s: number): [number, number] {
  'worklet';
  const d = from - to;
  if (zeta >= 1) {
    const b = v0 + omega * d;
    const e = Math.exp(-omega * s);
    return [to + (d + b * s) * e, (v0 - omega * b * s) * e];
  }
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  const b = (v0 + zeta * omega * d) / wd;
  const e = Math.exp(-zeta * omega * s);
  const cs = Math.cos(wd * s);
  const sn = Math.sin(wd * s);
  return [to + e * (d * cs + b * sn), e * ((b * wd - zeta * omega * d) * cs - (d * wd + zeta * omega * b) * sn)];
}
