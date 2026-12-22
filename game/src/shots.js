// Deterministic screenshot scenes: run the REAL simulation forward with the
// built-in autopilot for a fixed number of seconds, then hand one frame to the
// renderer. Same seed + same shot  ->  identical pixels.

import { createWorld, stepWorld } from './world.js';
import { CFG } from './config.js';

const DT = 1 / 60;

function toRacing(w) {
  w.state = 'racing';
  w.countdown = 0;
  return w;
}

function minPairDist(w) {
  let best = Infinity;
  for (let i = 0; i < w.karts.length; i++) {
    for (let j = i + 1; j < w.karts.length; j++) {
      const a = w.karts[i];
      const b = w.karts[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < best) best = d;
    }
  }
  return best;
}

export function simulateShot(kind, seed) {
  // ---- title screen over the circuit (karts on the grid) --------------------
  if (kind === 'start') {
    const w = createWorld(seed, { autopilot: true });
    w.time = 0.4;
    w.countdown = CFG.COUNTDOWN - 0.4;
    return { world: w, view: { screen: 'title', time: 0.72 } };
  }

  // ---- mid-race, ~12 s in, player boosting ------------------------------------
  if (kind === 'play') {
    const w = toRacing(createWorld(seed, { autopilot: true }));
    let steps = 0;
    while (w.raceTime < 12 && w.state === 'racing' && steps < 3000) {
      stepWorld(w, DT, null);
      steps++;
    }
    let extra = 0;
    while (extra < 600 && w.state === 'racing' && !(w.player.boostTime > 0.35)) {
      stepWorld(w, DT, null);
      extra++;
    }
    return { world: w, view: { screen: w.state === 'results' ? 'results' : 'race', time: w.time, extra } };
  }

  // ---- ~20-25 s in: pack close together, the player firing TURBO, bananas on track ----
  if (kind === 'item') {
    const w = toRacing(createWorld(seed, { autopilot: true }));
    let steps = 0;
    while (w.raceTime < 20 && w.state === 'racing' && steps < 4000) {
      stepWorld(w, DT, null);
      steps++;
    }
    let extra = 0;
    let relaxed = false;
    while (extra < 3600 && w.state === 'racing') {
      const sinceP = w.time - w.player.lastUse;
      const since = w.time - w.lastUse;
      const close = minPairDist(w) < 150;
      const strict = sinceP >= 0 && sinceP < 0.55 && w.player.boostTime > 1.2 && w.bananas.length > 0 && close;
      const loose = since >= 0 && since < 0.42 && w.bananas.length > 0 && close;
      if (strict) break;
      if (!relaxed && loose && extra > 1200) break;
      stepWorld(w, DT, null);
      extra++;
      if (extra === 1200) relaxed = true;
    }
    return { world: w, view: { screen: w.state === 'results' ? 'results' : 'race', time: w.time, extra } };
  }

  // ---- results screen, three laps simulated at dt = 1/30 -------------------------
  if (kind === 'end') {
    const w = toRacing(createWorld(seed, { autopilot: true }));
    const dt = 1 / 30;
    let steps = 0;
    while (w.state !== 'results' && steps < 6000) {
      stepWorld(w, dt, null);
      steps++;
    }
    return { world: w, view: { screen: 'results', time: w.time, extra: steps } };
  }

  // unknown shot name: fall back to a plain race frame
  const w = toRacing(createWorld(seed, { autopilot: true }));
  for (let i = 0; i < 300 && w.state === 'racing'; i++) stepWorld(w, DT, null);
  return { world: w, view: { screen: w.state === 'results' ? 'results' : 'race', time: w.time } };
}

export function runShot(kind, seed, renderer) {
  const { world, view } = simulateShot(kind, seed);
  renderer.draw(world, view);
  return { world, view };
}
