/** 2D affine matrix with the same order as CSS matrix(a,b,c,d,e,f). */
export type M = readonly [number, number, number, number, number, number];

/** First applies n, then m. */
export function mul(m: M, n: M): M {
  'worklet';
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** Inverse of a rotation plus a translation. */
export function invert(m: M): M {
  'worklet';
  return [m[0], m[2], m[1], m[3], -(m[0] * m[4] + m[1] * m[5]), -(m[2] * m[4] + m[3] * m[5])];
}

/** As a React Native style. The view needs its origin at the top left. */
export function style(m: M) {
  'worklet';
  return { transform: [{ matrix: [m[0], m[1], 0, 0, m[2], m[3], 0, 0, 0, 0, 1, 0, m[4], m[5], 0, 1] }] };
}
