// Circuit geometry: 16 hand-placed waypoints -> closed Catmull-Rom spline ->
// uniform arc-length resampling. Built once, then only queried.

import { CFG, TAU, clamp, angDiff } from './config.js';

// Clockwise-on-screen loop (bottom straight runs left -> right, the start/finish line).
export const WAYPOINTS = [
  [330, 588],  // 0  start / finish straight
  [610, 596],  // 1
  [880, 588],  // 2
  [1080, 552], // 3  bottom-right corner
  [1150, 448], // 4  right side
  [1000, 352], // 5  right-hand hairpin dent
  [1150, 248], // 6
  [1054, 150], // 7  top-right corner
  [850, 140],  // 8
  [672, 212],  // 9  top dent
  [490, 140],  // 10
  [280, 146],  // 11 top-left
  [130, 232],  // 12 left side upper
  [150, 360],  // 13 left dent
  [120, 470],  // 14 left side lower
  [190, 560],  // 15 bottom-left corner
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a, b, c, d) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

let _track = null;

export function buildTrack() {
  if (_track) return _track;
  const n = WAYPOINTS.length;
  const SUB = 48;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = WAYPOINTS[(i - 1 + n) % n];
    const p1 = WAYPOINTS[i];
    const p2 = WAYPOINTS[(i + 1) % n];
    const p3 = WAYPOINTS[(i + 2) % n];
    for (let j = 0; j < SUB; j++) raw.push(catmull(p0, p1, p2, p3, j / SUB));
  }
  const m = raw.length;
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const L = cum[m];
  const targetStep = 4;
  const N = Math.round(L / targetStep);
  const ds = L / N;
  let X = new Float32Array(N);
  let Y = new Float32Array(N);
  let seg = 0;
  for (let i = 0; i < N; i++) {
    const target = i * ds;
    while (seg < m - 1 && cum[seg + 1] < target) seg++;
    const a = raw[seg];
    const b = raw[(seg + 1) % m];
    const f = (target - cum[seg]) / Math.max(1e-9, cum[seg + 1] - cum[seg]);
    X[i] = a[0] + (b[0] - a[0]) * f;
    Y[i] = a[1] + (b[1] - a[1]) * f;
  }
  // two light smoothing passes knock the resampling jitter off the corners
  for (let pass = 0; pass < 2; pass++) {
    const nx = new Float32Array(N);
    const ny = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N;
      const b = (i + 1) % N;
      nx[i] = X[a] * 0.25 + X[i] * 0.5 + X[b] * 0.25;
      ny[i] = Y[a] * 0.25 + Y[i] * 0.5 + Y[b] * 0.25;
    }
    X = nx;
    Y = ny;
  }
  const TX = new Float32Array(N);
  const TY = new Float32Array(N);
  const NX = new Float32Array(N);
  const NY = new Float32Array(N);
  const ANG = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N;
    const b = (i + 1) % N;
    let tx = X[b] - X[a];
    let ty = Y[b] - Y[a];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    TX[i] = tx;
    TY[i] = ty;
    NX[i] = -ty; // +normal = right-hand side of travel on screen
    NY[i] = tx;
    ANG[i] = Math.atan2(ty, tx);
  }
  // signed curvature (rad/px, smoothed over ~90 px each side)
  const CURV = new Float32Array(N);
  const K = Math.max(2, Math.round(110 / ds));
  for (let i = 0; i < N; i++) {
    const a = ANG[(i - K + N) % N];
    const b = ANG[(i + K) % N];
    // average the diff over a few sub-windows so single kinks don't spike
    let acc = 0;
    for (let j = -K; j <= K; j += Math.max(1, Math.round(K / 4))) {
      const i0 = (((i + j - 4) % N) + N) % N;
      const i1 = (((i + j + 4) % N) + N) % N;
      acc += angDiff(ANG[i1], ANG[i0]);
    }
    CURV[i] = acc / (Math.max(1, Math.round(K / 4)) * 2 + 1) / (8 * ds);
    void a;
    void b;
  }
  const t = { X, Y, TX, TY, NX, NY, ANG, CURV, N, ds, L };
  t.pads = [
    { f: 0.035, lat: 0, halfW: 31, len: 92 },
    { f: 0.405, lat: 4, halfW: 31, len: 92 },
    { f: 0.755, lat: -6, halfW: 31, len: 92 },
  ].map((p) => {
    const s0 = wrapS(p.f * L - p.len / 2, L);
    return { s0, s1: s0 + p.len, lat: p.lat, halfW: p.halfW, len: p.len, f: p.f };
  });
  t.boxDefs = [
    { f: 0.105, lat: -34 },
    { f: 0.215, lat: 32 },
    { f: 0.475, lat: -2 },
    { f: 0.565, lat: -36 },
    { f: 0.645, lat: 34 },
    { f: 0.885, lat: 24 },
  ].map((b) => ({ s: wrapS(b.f * L, L), lat: b.lat, f: b.f }));
  _track = t;
  return t;
}

export function wrapS(s, L) {
  s %= L;
  return s < 0 ? s + L : s;
}

// shortest signed distance from a to b along the loop
export function wrapDelta(d, L) {
  d %= L;
  if (d > L / 2) d -= L;
  else if (d < -L / 2) d += L;
  return d;
}

// interpolated point on the centre line at arc distance s with lateral offset
export function pointAt(t, s, lat = 0) {
  const { X, Y, TX, TY, NX, NY, ds, N, L } = t;
  s = wrapS(s, L);
  const fi = s / ds;
  const i = Math.floor(fi) % N;
  const j = (i + 1) % N;
  const f = fi - Math.floor(fi);
  let tx = TX[i] + (TX[j] - TX[i]) * f;
  let ty = TY[i] + (TY[j] - TY[i]) * f;
  const l = Math.hypot(tx, ty) || 1;
  tx /= l;
  ty /= l;
  const nx = -ty;
  const ny = tx;
  const cx = X[i] + (X[j] - X[i]) * f;
  const cy = Y[i] + (Y[j] - Y[i]) * f;
  return { x: cx + nx * lat, y: cy + ny * lat, tx, ty, nx, ny, ang: Math.atan2(ty, tx), cx, cy };
}

export function curvAt(t, s) {
  const { CURV, ds, N, L } = t;
  const i = Math.floor(wrapS(s, L) / ds) % N;
  return CURV[i];
}

// nearest centre-line sample; hint = last known sample index (windowed search)
export function locate(t, x, y, hint) {
  const { X, Y, TX, TY, NX, NY, ds, N, L } = t;
  let best = -1;
  let bd = Infinity;
  if (hint >= 0) {
    const win = 72;
    for (let k = -win; k <= win; k++) {
      let i = hint + k;
      if (i < 0) i += N;
      else if (i >= N) i -= N;
      const dx = x - X[i];
      const dy = y - Y[i];
      const d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
  } else {
    for (let i = 0; i < N; i += 2) {
      const dx = x - X[i];
      const dy = y - Y[i];
      const d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    for (let k = -3; k <= 3; k++) {
      const i = (best + k + N) % N;
      const dx = x - X[i];
      const dy = y - Y[i];
      const d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
  }
  const dx = x - X[best];
  const dy = y - Y[best];
  const along = dx * TX[best] + dy * TY[best];
  const lat = dx * NX[best] + dy * NY[best];
  return { i: best, s: wrapS(best * ds + along, L), lat };
}

export function tangentAngle(t, s) {
  const { ANG, ds, N, L } = t;
  const i = Math.floor(wrapS(s, L) / ds) % N;
  return ANG[i];
}

// exported for tests / tuning
export function trackStats(t) {
  const { X, Y, N, L, ds } = t;
  let minSelf = Infinity;
  for (let i = 0; i < N; i += 4) {
    for (let j = i + 60; j < N; j += 4) {
      const gap = Math.min(j - i, N - (j - i));
      if (gap < Math.round(330 / ds)) continue;
      const d = Math.hypot(X[i] - X[j], Y[i] - Y[j]);
      if (d < minSelf) minSelf = d;
    }
  }
  return { L, N, ds, minSelf };
}
