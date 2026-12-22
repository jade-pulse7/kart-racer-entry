// The simulation: karts, laps, items, bananas, missiles, particles.
// Pure JS (no DOM), fully deterministic for a given seed + input stream.

import { CFG, KART_DEFS, clamp, angDiff, mulberry32 } from './config.js';
import { buildTrack, locate, pointAt, wrapS, wrapDelta, tangentAngle } from './track.js';
import { makePersona, aiControl } from './ai.js';

const MAX_PARTICLES = 620;
const MAX_SKIDS = 700;

export function createWorld(seed, opts = {}) {
  const track = opts.track || buildTrack();
  const L = track.L;
  const rng = mulberry32(seed >>> 0);
  const fx = mulberry32((seed ^ 0x9e3779b9) >>> 0);

  const w = {
    seed,
    track,
    rng,
    fx,
    autopilot: !!opts.autopilot,
    dt: 1 / 60,
    time: 0,
    raceTime: 0,
    state: 'countdown', // countdown -> racing -> results
    countdown: CFG.COUNTDOWN,
    finishT: 0,
    karts: [],
    order: [0, 1, 2, 3],
    player: null,
    bananas: [],
    missiles: [],
    particles: [],
    skids: [],
    boxes: [],
    pads: track.pads.map((p) => ({ ...p })),
    lastUse: -100,
    useCount: 0,
    lapMsg: '',
    lapMsgT: 0,
    idSeq: 1,
  };

  for (const b of track.boxDefs) {
    const p = pointAt(track, b.s, b.lat);
    w.boxes.push({ id: w.boxes.length, s: b.s, lat: b.lat, x: p.x, y: p.y, active: true, timer: 0 });
  }

  KART_DEFS.forEach((def, i) => {
    const rowS = wrapS(L - 72 - def.slot.row * 58, L);
    const lat = def.slot.col * 30;
    const p = pointAt(track, rowS, lat);
    const skill = def.isPlayer ? 0.99 : 0.952 + rng() * 0.022;
    const pref = def.isPlayer ? 0 : (i % 2 ? -1 : 1) * (12 + rng() * 14);
    const k = {
      id: i,
      name: def.name,
      color: def.color,
      accent: def.accent,
      isPlayer: !!def.isPlayer,
      persona: makePersona(i, skill, pref, 0.7 + rng() * 0.5),
      x: p.x,
      y: p.y,
      angle: p.ang,
      speed: 0,
      si: -1,
      s: wrapS(rowS, L),
      lat,
      prog: rowS - L,
      lap: 0,
      cp: false,
      lapStart: 0,
      bestLap: null,
      lapTimes: [],
      finished: false,
      finishTime: null,
      spinTime: 0,
      spinDir: 1,
      hitImmune: 0,
      boostTime: 0,
      item: null,
      itemFlash: 0,
      padCD: 0,
      emitAcc: 0,
      puffAcc: 0,
      skidAcc: 0,
      off: false,
      wallT: 0,
      wrong: false,
      lastUse: -100,
    };
    const loc = locate(track, p.x, p.y, -1);
    k.si = loc.i;
    w.karts.push(k);
  });
  w.player = w.karts[0];
  updateOrder(w);
  return w;
}

// ---- items -----------------------------------------------------------------

export function useItem(w, k) {
  if (!k.item || k.spinTime > 0 || w.state !== 'racing') return false;
  const it = k.item;
  const t = w.track;
  const L = t.L;
  k.item = null;
  k.itemFlash = 0.45;
  k.lastUse = w.time;
  w.lastUse = w.time;
  w.useCount += 1;
  w.idSeq += 1;

  if (it === 'BOOST') {
    k.boostTime = Math.max(k.boostTime, CFG.BOOST_TIME);
    k.speed = Math.max(k.speed, CFG.MAX_SPEED * 0.9);
    emitSparks(w, k.x - Math.cos(k.angle) * 20, k.y - Math.sin(k.angle) * 20, k.angle + Math.PI, 16, '#22e6ff');
  } else if (it === 'BANANA') {
    const sB = wrapS(k.s - 42, L);
    const latB = clamp(k.lat, -(CFG.HALF_W - 14), CFG.HALF_W - 14);
    const p = pointAt(t, sB, latB);
    w.bananas.push({ id: w.idSeq, x: p.x, y: p.y, s: sB, lat: latB, owner: k.id, age: 0, spin: (w.fx() - 0.5) * 0.6 });
  } else if (it === 'MISSILE') {
    const rank = w.order.indexOf(k.id);
    const targetId = rank > 0 ? w.order[rank - 1] : -1;
    const fx = k.x + Math.cos(k.angle) * 26;
    const fy = k.y + Math.sin(k.angle) * 26;
    w.missiles.push({ id: w.idSeq, x: fx, y: fy, angle: k.angle, targetId, owner: k.id, life: CFG.MISSILE_LIFE, age: 0 });
    emitSparks(w, fx, fy, k.angle, 8, '#ffb03a');
  }
  k.persona.lastItem = null;
  k.persona.holdTime = 0;
  return true;
}

// ---- particles / skids ------------------------------------------------------

export function addParticle(w, type, x, y, vx, vy, life, size, color, drag) {
  if (w.particles.length >= MAX_PARTICLES) return;
  w.particles.push({ type, x, y, vx, vy, age: 0, life, size, color, drag });
}

export function emitSparks(w, x, y, baseAng, n, color) {
  for (let i = 0; i < n; i++) {
    const a = baseAng + (w.fx() - 0.5) * 2.4;
    const sp = 70 + w.fx() * 230;
    addParticle(w, 'spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.22 + w.fx() * 0.3, 1.6 + w.fx() * 2.2, color, 3.4);
  }
}

function addSkid(w, x, y, ang) {
  if (w.skids.length >= MAX_SKIDS) w.skids.shift();
  w.skids.push({ x, y, ang, age: 0, life: 5.0 });
}

// ---- one kart ---------------------------------------------------------------

function spinKart(w, k, dir) {
  if (k.spinTime > 0 || k.hitImmune > 0) return;
  k.spinTime = CFG.SPIN_TIME;
  k.spinDir = dir >= 0 ? 1 : -1;
  k.speed *= 0.55;
  k.boostTime = 0;
  k.hitImmune = 0.55;
  emitSparks(w, k.x, k.y, k.angle, 12, '#ffe14a');
  addParticle(w, 'ring', k.x, k.y, 0, 0, 0.45, 30, '#ffe14a', 0);
}

function stepKart(w, k, ctrl, dt, racing) {
  const t = w.track;
  const L = t.L;
  if (k.itemFlash > 0) k.itemFlash -= dt;
  if (k.hitImmune > 0) k.hitImmune -= dt;
  if (k.padCD > 0) k.padCD -= dt;
  if (k.wallT > 0) k.wallT -= dt;
  if (!racing) return;

  if (k.boostTime > 0) k.boostTime = Math.max(0, k.boostTime - dt);

  const spinning = k.spinTime > 0;
  if (spinning) {
    k.spinTime -= dt;
    k.angle += 15 * dt * k.spinDir;
    k.speed *= Math.exp(-2.3 * dt);
    if (k.spinTime <= 0) {
      k.spinTime = 0;
      const ta = tangentAngle(t, k.s);
      k.angle = ta + (Math.cos(angDiff(ta, k.angle)) < 0 ? Math.PI : 0);
      k.speed *= 0.7;
    }
  } else {
    const boost = k.boostTime > 0;
    const off = k.off;
    const limit = boost ? CFG.BOOST_SPEED : CFG.MAX_SPEED * (off ? 0.6 : 1);
    const th = ctrl.throttle;
    if (th > 0) k.speed += (boost ? CFG.BOOST_ACCEL : CFG.ACCEL) * th * dt * (off ? 0.5 : 1);
    else if (th < 0) k.speed += CFG.BRAKE * th * dt;
    k.speed -= k.speed * (th > 0 ? CFG.DRAG : CFG.COAST_DRAG) * dt;
    if (off) k.speed -= k.speed * CFG.OFFROAD_DRAG * dt;
    if (k.speed > limit) k.speed += (limit - k.speed) * Math.min(1, (off ? 7 : 2.6) * dt);
    if (k.speed < CFG.REV_SPEED) k.speed = CFG.REV_SPEED;

    // steering needs rolling speed and tightens as speed rises
    const roll = clamp(Math.abs(k.speed) / 60, 0, 1);
    const sf = 1 - 0.36 * clamp(Math.abs(k.speed) / CFG.MAX_SPEED, 0, 1.45);
    k.angle += ctrl.steer * CFG.STEER_RATE * sf * roll * dt * (k.speed >= 0 ? 1 : -1);
    if (off) k.angle += Math.sin(w.time * 41 + k.id * 2.3) * 1.5 * dt; // wobble on the grass
  }
  k.x += Math.cos(k.angle) * k.speed * dt;
  k.y += Math.sin(k.angle) * k.speed * dt;

  // ---- track location + soft wall ---------------------------------------
  const loc = locate(t, k.x, k.y, k.si);
  let s = loc.s;
  let lat = loc.lat;
  const maxLat = CFG.HALF_W * CFG.WALL_MULT;
  if (Math.abs(lat) > maxLat) {
    const sgn = lat > 0 ? 1 : -1;
    const over = Math.abs(lat) - maxLat;
    k.x -= t.NX[loc.i] * over * sgn;
    k.y -= t.NY[loc.i] * over * sgn;
    lat = sgn * maxLat;
    const ta = t.ANG[loc.i];
    let d = angDiff(ta, k.angle);
    if (Math.abs(d) > Math.PI / 2) d = angDiff(ta + Math.PI, k.angle);
    if (k.wallT <= 0) {
      k.speed *= 0.8;
      k.wallT = 0.2;
      emitSparks(w, k.x, k.y, ta + (sgn > 0 ? Math.PI / 2 : -Math.PI / 2), 9, '#bfe8ff');
      addParticle(w, 'ring', k.x, k.y, 0, 0, 0.3, 22, '#9fd0ff', 0);
    }
    k.angle += d * Math.min(1, 10 * dt);
  }

  // ---- progress + laps ---------------------------------------------------
  const prevS = k.s;
  const d = wrapDelta(s - prevS, L);
  k.prog += d;
  k.s = s;
  k.si = loc.i;
  k.lat = lat;
  k.off = Math.abs(lat) > CFG.HALF_W + 3;
  const ta = t.ANG[loc.i];
  k.wrong = Math.abs(angDiff(k.angle, ta)) > 2.2 && k.speed > 45;

  if (s > L * 0.42 && s < L * 0.58) k.cp = true; // far checkpoint
  if (k.cp && d > 0 && prevS > L * 0.78 && s < L * 0.22 && !k.finished) {
    k.cp = false;
    k.lap += 1;
    const lt = w.raceTime - k.lapStart;
    k.lapStart = w.raceTime;
    if (lt > 4) {
      k.lapTimes.push(lt);
      if (k.bestLap == null || lt < k.bestLap) k.bestLap = lt;
    }
    if (k.lap >= CFG.LAPS) {
      k.finished = true;
      k.finishTime = w.raceTime;
      k.finishPlace = 0;
      for (const o of w.karts) if (o.finished && o.finishTime < k.finishTime) k.finishPlace += 1;
      k.finishPlace += 1;
      emitSparks(w, k.x, k.y, k.angle, 22, k.color);
      if (k.isPlayer) {
        w.lapMsg = 'FINISH!';
        w.lapMsgT = 2.2;
      }
    } else if (k.isPlayer) {
      w.lapMsg = k.lap === CFG.LAPS - 1 ? 'FINAL LAP' : `LAP ${k.lap + 1}`;
      w.lapMsgT = 1.7;
    }
  }

  // ---- visuals: boost flames, exhaust puffs, skid marks ---------------------
  if (k.boostTime > 0 && !spinning) {
    k.emitAcc += dt;
    while (k.emitAcc >= 0.022) {
      k.emitAcc -= 0.022;
      const bx = k.x - Math.cos(k.angle) * 22;
      const by = k.y - Math.sin(k.angle) * 22;
      const a = k.angle + Math.PI + (w.fx() - 0.5) * 0.7;
      const sp = 30 + w.fx() * 80;
      addParticle(
        w,
        'flame',
        bx + (w.fx() - 0.5) * 9,
        by + (w.fx() - 0.5) * 9,
        Math.cos(a) * sp + Math.cos(k.angle) * k.speed * 0.22,
        Math.sin(a) * sp + Math.sin(k.angle) * k.speed * 0.22,
        0.2 + w.fx() * 0.22,
        7 + w.fx() * 7,
        w.fx() < 0.35 ? '#fff6c8' : k.color,
        3.0
      );
    }
  } else {
    k.emitAcc = 0;
  }
  if (!spinning && Math.abs(k.speed) > 170) {
    k.puffAcc += dt;
    if (k.puffAcc > 0.06) {
      k.puffAcc = 0;
      const bx = k.x - Math.cos(k.angle) * 24;
      const by = k.y - Math.sin(k.angle) * 24;
      addParticle(w, 'puff', bx, by, -Math.cos(k.angle) * 18 + (w.fx() - 0.5) * 16, -Math.sin(k.angle) * 18 + (w.fx() - 0.5) * 16, 0.38, 4 + w.fx() * 3, k.boostTime > 0 ? k.color : '#3a3f7a', 1.2);
    }
  }
  if (!spinning && !k.off && Math.abs(ctrl.steer) > 0.55 && Math.abs(k.speed) > 140) {
    k.skidAcc += dt;
    if (k.skidAcc > 0.035) {
      k.skidAcc = 0;
      for (const side of [-1, 1]) {
        const ox = -11;
        const oy = side * 12;
        addSkid(w, k.x + Math.cos(k.angle) * ox - Math.sin(k.angle) * oy, k.y + Math.sin(k.angle) * ox + Math.cos(k.angle) * oy, k.angle);
      }
    }
  }
}

// ---- standings --------------------------------------------------------------

function updateOrder(w) {
  const arr = w.karts.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime || a.id - b.id;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.prog - a.prog || a.id - b.id;
  });
  w.order = arr.map((k) => k.id);
}

// ---- the world step -----------------------------------------------------------

export function stepWorld(w, dt, playerCtrl) {
  w.dt = dt;
  w.time += dt;
  if (w.lapMsgT > 0) w.lapMsgT = Math.max(0, w.lapMsgT - dt);

  if (w.state === 'countdown') {
    w.countdown -= dt;
    if (w.countdown <= 0) {
      w.countdown = 0;
      w.state = 'racing';
    }
    return;
  }
  if (w.state === 'results') return;

  const t = w.track;
  const L = t.L;

  w.raceTime += dt;

  // ---- controls ----------------------------------------------------------
  const ctrls = [];
  for (const k of w.karts) {
    let c;
    if (k.isPlayer && !w.autopilot && !k.finished) c = playerCtrl || { throttle: 0, steer: 0, use: false };
    else c = aiControl(w, k);
    ctrls.push(c);
    if (c.use) useItem(w, k);
  }

  // ---- move -----------------------------------------------------------------
  for (let i = 0; i < w.karts.length; i++) stepKart(w, w.karts[i], ctrls[i], dt, true);

  // ---- kart vs kart -----------------------------------------------------------
  for (let i = 0; i < w.karts.length; i++) {
    for (let j = i + 1; j < w.karts.length; j++) {
      const a = w.karts[i];
      const b = w.karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const minD = CFG.KART_R * 2;
      if (d2 < minD * minD && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const push = (minD - d) * 0.5;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const closing = Math.abs(a.speed - b.speed) + 50;
        a.speed *= 0.99;
        b.speed *= 0.99;
        if (closing > 90) {
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          emitSparks(w, mx, my, Math.atan2(ny, nx), 4, '#ffe9a8');
        }
      }
    }
  }

  // ---- item boxes -----------------------------------------------------------------
  for (const b of w.boxes) {
    if (!b.active) {
      b.timer -= dt;
      if (b.timer <= 0) b.active = true;
      continue;
    }
    for (const k of w.karts) {
      if (k.item || k.spinTime > 0) continue;
      const dx = k.x - b.x;
      const dy = k.y - b.y;
      if (dx * dx + dy * dy < CFG.BOX_R * CFG.BOX_R) {
        const r = w.rng();
        k.item = r < 0.36 ? 'BOOST' : r < 0.68 ? 'BANANA' : 'MISSILE';
        k.itemFlash = 0.4;
        k.persona.lastItem = null;
        k.persona.holdTime = 0;
        b.active = false;
        b.timer = CFG.ITEM_RESPAWN;
        emitSparks(w, b.x, b.y, 0, 10, k.item === 'BOOST' ? '#22e6ff' : k.item === 'BANANA' ? '#ffe14a' : '#ff4d6d');
        addParticle(w, 'ring', b.x, b.y, 0, 0, 0.4, 26, '#9fe9ff', 0);
        break;
      }
    }
  }

  // ---- boost pads -------------------------------------------------------------------
  for (const k of w.karts) {
    if (k.padCD > 0 || k.spinTime > 0 || k.speed < 50) continue;
    for (const p of w.pads) {
      const ahead = wrapDelta(k.s - p.s0, L);
      if (ahead >= 0 && ahead <= p.len && Math.abs(k.lat - p.lat) < p.halfW + 6) {
        k.padCD = 0.9;
        k.boostTime = Math.max(k.boostTime, CFG.PAD_BOOST);
        k.speed = Math.max(k.speed, CFG.MAX_SPEED * 0.96);
        emitSparks(w, k.x, k.y, k.angle + Math.PI, 10, '#22e6ff');
        break;
      }
    }
  }

  // ---- bananas ------------------------------------------------------------------------
  for (let i = w.bananas.length - 1; i >= 0; i--) {
    const b = w.bananas[i];
    b.age += dt;
    for (const k of w.karts) {
      if (k.spinTime > 0 || k.hitImmune > 0) continue;
      if (b.age < 0.5 && b.owner === k.id) continue;
      const dx = k.x - b.x;
      const dy = k.y - b.y;
      if (dx * dx + dy * dy < CFG.BANANA_R * CFG.BANANA_R) {
        spinKart(w, k, k.lat - b.lat >= 0 ? 1 : -1);
        w.bananas.splice(i, 1);
        break;
      }
    }
  }

  // ---- missiles ------------------------------------------------------------------------
  for (let i = w.missiles.length - 1; i >= 0; i--) {
    const m = w.missiles[i];
    m.life -= dt;
    m.age += dt;
    const tg = m.targetId >= 0 ? w.karts[m.targetId] : null;
    if (tg && !tg.finished) {
      const lead = Math.atan2(tg.y + Math.sin(tg.angle) * tg.speed * 0.12 - m.y, tg.x + Math.cos(tg.angle) * tg.speed * 0.12 - m.x);
      m.angle += clamp(angDiff(lead, m.angle), -1, 1) * CFG.MISSILE_TURN * dt;
    }
    m.x += Math.cos(m.angle) * CFG.MISSILE_SPEED * dt;
    m.y += Math.sin(m.angle) * CFG.MISSILE_SPEED * dt;
    addParticle(w, 'flame', m.x - Math.cos(m.angle) * 10, m.y - Math.sin(m.angle) * 10, -Math.cos(m.angle) * 40 + (w.fx() - 0.5) * 30, -Math.sin(m.angle) * 40 + (w.fx() - 0.5) * 30, 0.26, 6 + w.fx() * 4, w.fx() < 0.4 ? '#ffe9a8' : '#ff7a3a', 2.4);

    let hit = null;
    for (const k of w.karts) {
      if (k.spinTime > 0 || k.hitImmune > 0) continue;
      if (k.id === m.owner && m.age < 0.7) continue;
      const dx = k.x - m.x;
      const dy = k.y - m.y;
      if (dx * dx + dy * dy < 28 * 28) {
        hit = k;
        break;
      }
    }
    if (hit) {
      spinKart(w, hit, hit.lat >= 0 ? 1 : -1);
      emitSparks(w, m.x, m.y, m.angle, 18, '#ff4d6d');
      addParticle(w, 'ring', m.x, m.y, 0, 0, 0.4, 34, '#ffb03a', 0);
      w.missiles.splice(i, 1);
      continue;
    }
    if (m.life <= 0) {
      emitSparks(w, m.x, m.y, m.angle, 7, '#ffb03a');
      w.missiles.splice(i, 1);
    }
  }

  // ---- particles + skids ----------------------------------------------------------------
  let n = 0;
  for (let i = 0; i < w.particles.length; i++) {
    const p = w.particles[i];
    p.age += dt;
    if (p.age >= p.life) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const k = Math.exp(-p.drag * dt);
    p.vx *= k;
    p.vy *= k;
    w.particles[n++] = p;
  }
  w.particles.length = n;

  n = 0;
  for (let i = 0; i < w.skids.length; i++) {
    const s = w.skids[i];
    s.age += dt;
    if (s.age < s.life) w.skids[n++] = s;
  }
  w.skids.length = n;

  // ---- standings + finish ------------------------------------------------------------------
  updateOrder(w);
  if (w.player.finished) {
    w.finishT += dt;
    const allDone = w.karts.every((k) => k.finished);
    if (w.finishT >= CFG.FINISH_DELAY && (allDone || w.finishT >= 7)) w.state = 'results';
  }
}

export function playerRank(w) {
  return w.order.indexOf(w.player.id) + 1;
}
