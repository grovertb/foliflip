// Port of @foliflip/fold. Only + - * / and sqrt, so both give identical numbers.
// Canonical space: spine at x=0, sheet in [0,W]x[0,H], y pointing down.
// dir=1: the right sheet turns to the left. dir=-1: mirrored in x.
import 'dart:math' as math;

/// The sheet, once folded.
typedef Fold = ({
  bool flat,

  /// Grabbed point once constrained.
  double px,
  double py,

  /// 0 = lying flat, 1 = fully turned.
  double t,

  /// Fold line: a point on it and the unit normal towards the lifted part.
  double mx,
  double my,
  double nx,
  double ny,

  /// Largest depth of the flap, measured from the fold line.
  double depth,

  /// Polygons as [x0, y0, x1, y1, ...], each in the coordinates of its own page.
  List<double> frontClip,
  List<double> backClip,

  /// matrix(a, b, c, d, e, f) that places the back page.
  List<double> back,
});

/// Closest point to the pointer that the paper reaches without stretching.
(double, double) constrain(
  double W,
  double H,
  double gy,
  double px,
  double py,
) {
  final gb = H - gy;
  final r1q = W * W + gy * gy;
  final r2q = W * W + gb * gb;
  const eps = 1e-12;
  final d1q = px * px + py * py;
  final qy = py - H;
  final d2q = px * px + qy * qy;
  final in1 = d1q <= r1q * (1 + eps);
  final in2 = d2q <= r2q * (1 + eps);
  if (in1 && in2) return (px, py);
  if (!in1) {
    final k = math.sqrt(r1q / d1q);
    final x = px * k;
    final y = py * k;
    if (x * x + (y - H) * (y - H) <= r2q * (1 + eps)) return (x, y);
  }
  if (!in2) {
    final k = math.sqrt(r2q / d2q);
    final x = px * k;
    final y = H + qy * k;
    if (x * x + y * y <= r1q * (1 + eps)) return (x, y);
  }
  return (px >= 0 ? W : -W, gy);
}

/// Folds a sheet grabbed at the height [gyIn] and taken to ([pxIn], [pyIn]).
Fold fold(double W, double H, double gyIn, double pxIn, double pyIn, int dir) {
  final gy = gyIn < 0
      ? 0.0
      : gyIn > H
      ? H
      : gyIn;
  // A pointer that is not finite leaves the sheet still.
  final ok = pxIn.isFinite && pyIn.isFinite;
  // Bounds the distance so squaring it cannot overflow.
  final lim = 1e6 * (W + H);
  final cx = ok ? math.max(-lim, math.min(lim, pxIn * dir)) : W;
  final cy = ok ? math.max(-lim, math.min(lim, pyIn)) : gy;
  final (px, py) = constrain(W, H, gy, cx, cy);
  final dx = W - px;
  final dy = gy - py;
  final len = math.sqrt(dx * dx + dy * dy);
  final flat = !(len > 1e-6 * W);
  final nx = flat ? 1.0 : dx / len;
  final ny = flat ? 0.0 : dy / len;
  final mx = flat ? W : (W + px) / 2;
  final my = flat ? gy : (gy + py) / 2;
  final c = mx * nx + my * ny;

  // Cuts the rectangle along the line; both parts share the same cut points.
  final rx = [0.0, W, W, 0.0];
  final ry = [0.0, 0.0, H, H];
  final front = <double>[];
  final lifted = <double>[];
  var depth = 0.0;
  for (var i = 0; i < 4; i++) {
    final j = (i + 1) % 4;
    final ax = rx[i], ay = ry[i], bx = rx[j], by = ry[j];
    final da = flat ? -1.0 : ax * nx + ay * ny - c;
    final db = flat ? -1.0 : bx * nx + by * ny - c;
    if (da > depth) depth = da;
    // Front local x is x when dir=1 and W-x when dir=-1. The back is the opposite.
    if (da <= 0) front.addAll([dir == 1 ? ax : W - ax, ay]);
    if (da >= 0) lifted.addAll([dir == 1 ? W - ax : ax, ay]);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      final s = da / (da - db);
      final ix = ax + (bx - ax) * s;
      final iy = ay + (by - ay) * s;
      front.addAll([dir == 1 ? ix : W - ix, iy]);
      lifted.addAll([dir == 1 ? W - ix : ix, iy]);
    }
  }

  // The back page is already mirrored by its layout, so reflection + mirror is a
  // pure rotation and the text stays readable.
  final cos = 2 * nx * nx - 1;
  final sin = 2 * nx * ny;
  final ox = dir == 1 ? W : 0.0;
  final k = 2 * (ox * nx - c);
  final ex = ox - k * nx;
  final ey = -k * ny;
  return (
    flat: flat,
    px: px * dir,
    py: py,
    t: (W - px) / (2 * W),
    mx: mx * dir,
    my: my,
    nx: nx * dir,
    ny: ny,
    depth: depth,
    frontClip: front,
    backClip: lifted,
    back: dir == 1
        ? [cos, sin, -sin, cos, ex, ey]
        : [cos, -sin, sin, cos, -ex, ey],
  );
}

/// Closed-form damped spring: position and velocity at time [s], in seconds.
(double, double) spring(
  double from,
  double to,
  double v0,
  double omega,
  double zeta,
  double s,
) {
  final d = from - to;
  if (zeta >= 1) {
    final b = v0 + omega * d;
    final e = math.exp(-omega * s);
    return (to + (d + b * s) * e, (v0 - omega * b * s) * e);
  }
  final wd = omega * math.sqrt(1 - zeta * zeta);
  final b = (v0 + zeta * omega * d) / wd;
  final e = math.exp(-zeta * omega * s);
  final cs = math.cos(wd * s);
  final sn = math.sin(wd * s);
  return (
    to + e * (d * cs + b * sn),
    e * ((b * wd - zeta * omega * d) * cs - (d * wd + zeta * omega * b) * sn),
  );
}
