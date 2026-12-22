// Neon Kart Circuit — global tunables, palette and the seeded RNG.
// Everything here is plain data so the simulation stays identical on every run.

export const W = 1280;
export const H = 720;
export const FIXED_DT = 1 / 60;
export const TAU = Math.PI * 2;

export const CFG = {
  LAPS: 3,
  HALF_W: 62, // half of the asphalt ribbon width (ribbon = 124 px)
  KERB: 9,
  WALL_MULT: 2.2, // soft wall at 2.2 x half width (~136 px off the centre line)
  KART_R: 17,
  MAX_SPEED: 220,
  ACCEL: 225,
  BRAKE: 420,
  REV_SPEED: -80,
  DRAG: 0.62,
  COAST_DRAG: 1.15,
  STEER_RATE: 3.7,
  GRIP: 178, // lateral grip used to pick corner speeds for the AI
  BOOST_SPEED: 318,
  BOOST_ACCEL: 400,
  BOOST_TIME: 2.5, // item boost lasts 2.5 s
  PAD_BOOST: 1.0,
  SPIN_TIME: 1.2,
  OFFROAD_DRAG: 2.7,
  ITEM_RESPAWN: 2.6,
  BOX_R: 26,
  BANANA_R: 19,
  MISSILE_SPEED: 575,
  MISSILE_TURN: 3.4,
  MISSILE_LIFE: 5.5,
  FINISH_DELAY: 1.7,
  COUNTDOWN: 3.0,
};

export const COL = {
  cyan: '#22e6ff',
  magenta: '#ff3ea5',
  orange: '#ff9a2e',
  lime: '#a4ff3c',
  yellow: '#ffe14a',
  white: '#f3f1ff',
  red: '#ff2f5e',
  violet: '#8a5bff',
  asphalt: '#23253d',
  grass0: '#0a0e2e',
  grass1: '#171d55',
  ink: '#06081c',
};

export const ITEMS = {
  BOOST: { label: 'TURBO', color: '#22e6ff' },
  BANANA: { label: 'BANANA', color: '#ffe14a' },
  MISSILE: { label: 'MISSILE', color: '#ff4d6d' },
};

// Grid order: the player starts on row 2 (P3) and has to fight forward.
export const KART_DEFS = [
  { name: 'YOU', color: '#22e6ff', accent: '#c9fbff', isPlayer: true, slot: { row: 1, col: -1 } },
  { name: 'BLAZE', color: '#ff3ea5', accent: '#ffd0ea', slot: { row: 0, col: -1 } },
  { name: 'TANGO', color: '#ff9a2e', accent: '#ffe6c2', slot: { row: 0, col: 1 } },
  { name: 'VENOM', color: '#a4ff3c', accent: '#ecffd2', slot: { row: 1, col: 1 } },
];

// mulberry32 — small, fast, fully deterministic 32-bit PRNG.
export function mulberry32(a) {
  let s = a >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);

export function angDiff(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return d;
}

// "0:42.37" style race clock
export function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = Math.floor(t - m * 60);
  const c = Math.floor((t - Math.floor(t)) * 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

// hex (#rrggbb) -> rgba() string with the given alpha
export function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// hex -> lighter/darker hex, f in [-1, 1]
export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
