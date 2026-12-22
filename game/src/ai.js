// Opponent (and autopilot) driving: follow the centre line with lookahead,
// personal lateral preference, corner-aware target speed, light rubber-banding,
// simple avoidance of karts + bananas, and sensible item use.

import { CFG, clamp, angDiff } from './config.js';
import { pointAt, curvAt, wrapDelta } from './track.js';

export function makePersona(id, skill, pref, lanePhase) {
  return { skill, pref, lanePhase, holdTime: 0, lastItem: null, stuck: 0, phase: id * 1.73 };
}

export function aiControl(w, k) {
  const t = w.track;
  const L = t.L;
  const p = k.persona;
  const dt = w.dt;
  const speed = k.speed;
  const playerAuto = k.isPlayer && w.autopilot;

  // ---- lateral target -------------------------------------------------
  let lat;
  if (playerAuto) {
    lat = 15 * Math.sin(w.raceTime * 0.5 + p.phase); // gentle sweeping line
  } else {
    const sign = p.pref >= 0 ? 1 : -1;
    lat = sign * Math.abs(p.pref) * Math.sin(w.raceTime * 0.42 * p.lanePhase + p.phase);
  }
  // keep clear of nearby karts
  for (const o of w.karts) {
    if (o === k) continue;
    const ahead = wrapDelta(o.s - k.s, L);
    if (ahead > -8 && ahead < 110 && Math.abs(o.lat - k.lat) < 44) {
      const wgt = 1 - Math.max(0, ahead) / 110;
      lat += (o.lat > k.lat ? -1 : 1) * 46 * wgt;
    }
  }
  // go around bananas
  for (const b of w.bananas) {
    const ahead = wrapDelta(b.s - k.s, L);
    if (ahead > -12 && ahead < 230 && Math.abs(b.lat - k.lat) < 46) {
      const wgt = 1 - Math.max(0, ahead) / 230;
      lat += (b.lat > 0 ? -1 : 1) * 60 * wgt;
    }
  }
  lat = clamp(lat, -40, 40);

  // ---- steering ---------------------------------------------------------
  const la = 72 + Math.abs(speed) * 0.3;
  const tp = pointAt(t, k.s + la, lat);
  const want = Math.atan2(tp.y - k.y, tp.x - k.x);
  let steer = clamp(angDiff(want, k.angle) * 2.6, -1, 1);

  // ---- target speed from the curvature ahead ----------------------------
  let kmax = 0;
  for (let d = 26; d <= la * 2.0; d += 34) {
    const c = Math.abs(curvAt(t, k.s + d));
    if (c > kmax) kmax = c;
  }
  let target = Math.min(CFG.MAX_SPEED * p.skill, Math.sqrt(CFG.GRIP / (kmax + 1e-4)) + 8);
  if (!k.isPlayer) {
    const dp = k.prog - w.player.prog;
    if (dp < -320) target *= 1.08;
    else if (dp > 320) target *= 0.94;
  }
  if (k.boostTime > 0) target = CFG.BOOST_SPEED;

  let throttle = 1;
  if (speed > target + 10) throttle = -1;
  else if (speed > target + 2) throttle = 0;

  // ---- never get stuck: if speed stays near zero, aim at the centre line
  if (w.state === 'racing' && Math.abs(speed) < 26) p.stuck += dt;
  else p.stuck = Math.max(0, p.stuck - dt * 3);
  if (p.stuck > 0.8) {
    const c = pointAt(t, k.s + 110, 0);
    steer = clamp(angDiff(Math.atan2(c.y - k.y, c.x - k.x), k.angle) * 3, -1, 1);
    throttle = 1;
    if (p.stuck > 1.4) p.stuck = 0.9; // stay in recovery until moving again
  }
  const headOff = Math.abs(angDiff(k.angle, tp.ang));
  if (headOff > 1.25 && Math.abs(speed) > 40) {
    throttle = 0.6; // scrub speed and let the steering pull us around
  }

  // ---- item use -----------------------------------------------------------
  let use = false;
  if (k.item !== p.lastItem) {
    p.lastItem = k.item;
    p.holdTime = 0;
  }
  if (k.item && k.spinTime <= 0 && w.state === 'racing') {
    p.holdTime += dt;
    if (k.item === 'BOOST') {
      use = p.holdTime > 0.3 && (kmax < 0.006 || p.holdTime > 3.0);
    } else if (k.item === 'BANANA') {
      let behind = Infinity;
      for (const o of w.karts) {
        if (o === k) continue;
        const a = wrapDelta(k.s - o.s, L);
        if (a > 0 && a < behind) behind = a;
      }
      use = p.holdTime > 0.35 && (behind < 250 || p.holdTime > 4.5);
    } else if (k.item === 'MISSILE') {
      const rank = w.order.indexOf(k.id);
      use = p.holdTime > 0.4 && (rank > 0 || p.holdTime > 1.6);
    }
  }
  return { throttle, steer, use };
}
