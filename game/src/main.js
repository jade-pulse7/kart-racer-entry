// Neon Kart Circuit — entry point.
// ?shot=start|play|item|end renders ONE deterministic frame and stops;
// without ?shot the game runs interactively at a fixed 60 Hz timestep.

import { FIXED_DT, CFG } from './config.js';
import { createRenderer } from './render.js';
import { createWorld, stepWorld, playerRank } from './world.js';
import { createInput } from './input.js';
import { runShot } from './shots.js';

const params = new URLSearchParams(location.search);
const seedRaw = parseInt(params.get('seed') ?? '1', 10);
const seed = Number.isFinite(seedRaw) ? seedRaw >>> 0 : 1;
const shot = params.get('shot');
const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

const setStatus = (s) => {
  if (statusEl) statusEl.textContent = s;
};

const renderer = createRenderer(canvas, seed);

if (shot) {
  const { world, view } = runShot(shot, seed, renderer);
  canvas.dataset.shot = shot;
  canvas.dataset.seed = String(seed);
  canvas.dataset.state = world.state;
  canvas.dataset.time = (view.time ?? world.time).toFixed(3);
  document.documentElement.dataset.ready = '1';
  setStatus(`Neon Kart Circuit — ${shot} preview, seed ${seed}`);
} else {
  startGame();
}

function startGame() {
  const input = createInput(window);
  let world = createWorld(seed, { autopilot: false });
  let state = 'title'; // title | racing | results
  let acc = 0;
  let last = 0;
  let statusTimer = 0;

  const beginRace = () => {
    world = createWorld(seed, { autopilot: false });
    state = 'racing';
    input.clearEdges();
    setStatus('Get ready — 3, 2, 1, GO!');
  };
  const toTitle = () => {
    world = createWorld(seed, { autopilot: false });
    state = 'title';
    input.clearEdges();
    setStatus('Neon Kart Circuit — press Enter to race');
  };

  const tick = (dt) => {
    if (state === 'title') {
      if (input.takeStart()) beginRace();
      return;
    }
    if (input.takeRestart()) {
      beginRace();
      return;
    }
    if (state === 'results') {
      input.takeUse();
      if (input.takeStart()) toTitle();
      return;
    }
    const useEdge = input.takeUse();
    input.takeStart(); // Space/Enter both start and use: swallow the start edge while racing
    const ctrl = {
      throttle:
        (input.down('ArrowUp') || input.down('KeyW') ? 1 : 0) -
        (input.down('ArrowDown') || input.down('KeyS') ? 1 : 0),
      steer:
        (input.down('ArrowRight') || input.down('KeyD') ? 1 : 0) -
        (input.down('ArrowLeft') || input.down('KeyA') ? 1 : 0),
      use: useEdge,
    };
    stepWorld(world, dt, ctrl);
    if (world.state === 'results') {
      state = 'results';
      const rank = playerRank(world);
      setStatus(`Race finished — you placed ${rank} of ${world.karts.length}. Press R to race again.`);
    }
  };

  const draw = (realT) => {
    if (state === 'title') renderer.draw(world, { screen: 'title', time: realT });
    else if (state === 'results') renderer.draw(world, { screen: 'results', time: world.time });
    else renderer.draw(world, { screen: 'race', time: world.time });
  };

  const frame = (now) => {
    requestAnimationFrame(frame);
    if (!last) last = now;
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    acc += dt;
    let guard = 0;
    while (acc >= FIXED_DT && guard < 10) {
      acc -= FIXED_DT;
      guard++;
      tick(FIXED_DT);
    }
    if (acc > FIXED_DT * 4) acc = 0;
    draw(now / 1000);

    statusTimer += dt;
    if (statusTimer > 1) {
      statusTimer = 0;
      if (state === 'racing' && world.state === 'racing') {
        const lap = Math.min(CFG.LAPS, world.player.lap + 1);
        setStatus(`Lap ${lap} of ${CFG.LAPS}, position ${playerRank(world)} of ${world.karts.length}`);
      } else if (state === 'racing' && world.state === 'countdown') {
        setStatus(`Get ready — ${Math.ceil(world.countdown)}`);
      }
    }
  };

  setStatus('Neon Kart Circuit — press Enter to race');
  requestAnimationFrame(frame);
}
