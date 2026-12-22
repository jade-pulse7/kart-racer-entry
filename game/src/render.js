// Canvas 2D renderer: baked night-neon circuit, karts, items, particles, HUD,
// title / countdown / results overlays. Pure drawing — never touches world.rng.

import { W, H, CFG, COL, ITEMS, TAU, clamp, lerp, fmtTime, rgba, shade, mulberry32 } from './config.js';
import { pointAt, buildTrack } from './track.js';
import { playerRank } from './world.js';

const FONT = '"Trebuchet MS", "DejaVu Sans", "Segoe UI", Arial, sans-serif';

// ---- small path / text helpers ------------------------------------------------

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, r, stroke, fill, lw = 2) {
  ctx.save();
  ctx.fillStyle = fill || 'rgba(8,10,32,0.80)';
  ctx.strokeStyle = stroke || 'rgba(90,200,255,0.5)';
  ctx.lineWidth = lw;
  rr(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function txt(ctx, s, x, y, size, color, align = 'left', weight = 900, spacing = 0) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (spacing) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(s, x, y);
  ctx.restore();
}

function glowTxt(ctx, s, x, y, size, color, align, blur, glow, weight = 900, spacing = 0) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (spacing) ctx.letterSpacing = `${spacing}px`;
  if (blur) {
    ctx.shadowColor = glow || color;
    ctx.shadowBlur = blur;
  }
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
  ctx.restore();
}

function quadOnTrack(ctx, t, s0, s1, lat0, lat1) {
  const a = pointAt(t, s0, lat0);
  const b = pointAt(t, s1, lat0);
  const c = pointAt(t, s1, lat1);
  const d = pointAt(t, s0, lat1);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fill();
}

function padChevron(g, t, s, lat, hw, depth, color, alpha, blur, lw = 7) {
  if (alpha <= 0.01) return;
  const a = pointAt(t, s, lat - hw);
  const b = pointAt(t, s + depth, lat);
  const c = pointAt(t, s, lat + hw);
  g.save();
  g.globalAlpha = alpha;
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  if (blur) {
    g.shadowColor = color;
    g.shadowBlur = blur;
  }
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.lineTo(c.x, c.y);
  g.stroke();
  g.restore();
}

// ---- static background bake ------------------------------------------------------

function buildBackground(t, seed) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const rnd = mulberry32(((seed | 0) * 2654435761 + 0x9e3779b9) >>> 0);
  const L = t.L;
  const hw = CFG.HALF_W;
  const kb = CFG.KERB;

  // deep indigo field
  const gr = g.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, '#161c56');
  gr.addColorStop(0.45, '#0e1342');
  gr.addColorStop(1, '#080b28');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);

  const pools = ['rgba(90,56,200,', 'rgba(18,116,178,', 'rgba(170,38,128,', 'rgba(30,74,170,'];
  for (let i = 0; i < 18; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 110 + rnd() * 230;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, pools[i % 4] + '0.20)');
    rg.addColorStop(1, pools[i % 4] + '0)');
    g.fillStyle = rg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // faint mowing stripes
  g.save();
  g.globalAlpha = 0.04;
  g.strokeStyle = '#9fb4ff';
  g.lineWidth = 30;
  for (let x = -H; x < W + H; x += 104) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + H, H);
    g.stroke();
  }
  g.restore();
  // speckle
  for (let i = 0; i < 6500; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const s = 1 + rnd() * 1.7;
    g.fillStyle = rnd() < 0.45 ? 'rgba(150,180,255,0.08)' : 'rgba(2,4,20,0.22)';
    g.fillRect(x, y, s, s);
  }
  // grass tufts
  g.lineWidth = 1.1;
  g.lineCap = 'round';
  for (let i = 0; i < 1200; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const h = 4 + rnd() * 8;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(100,144,248,0.24)' : 'rgba(2,4,22,0.52)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 6, y - h);
    g.stroke();
  }
  // glowing motes
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 6 + rnd() * 16;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    const col = ['rgba(110,240,255,', 'rgba(255,110,210,', 'rgba(255,210,110,'][i % 3];
    rg.addColorStop(0, col + '0.55)');
    rg.addColorStop(0.3, col + '0.12)');
    rg.addColorStop(1, col + '0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }

  // ---- circuit -----------------------------------------------------------------
  const path = new Path2D();
  path.moveTo(t.X[0], t.Y[0]);
  for (let i = 1; i < t.N; i++) path.lineTo(t.X[i], t.Y[i]);
  path.closePath();
  g.lineJoin = 'round';
  g.lineCap = 'round';

  g.strokeStyle = 'rgba(70,90,255,0.10)';
  g.lineWidth = (hw + kb + 34) * 2;
  g.stroke(path);
  // dark run-off apron
  g.strokeStyle = '#151a4c';
  g.lineWidth = (hw + kb + 16) * 2;
  g.stroke(path);
  g.strokeStyle = 'rgba(150,170,255,0.16)';
  g.lineWidth = 2;
  // (thin outer line is drawn via a slightly smaller apron stroke below)
  g.strokeStyle = '#1a2058';
  g.lineWidth = (hw + kb + 12) * 2;
  g.stroke(path);
  // pink neon rim just outside the kerbs
  g.strokeStyle = 'rgba(255,70,135,0.55)';
  g.lineWidth = (hw + kb + 5) * 2;
  g.stroke(path);

  // kerbs: alternating red / white blocks on both edges
  const seg = 16;
  const nSeg = Math.floor(L / seg);
  for (let i = 0; i < nSeg; i++) {
    const s0 = i * seg;
    const s1 = s0 + seg;
    g.fillStyle = i % 2 === 0 ? '#ff2f5e' : '#f1efff';
    quadOnTrack(g, t, s0, s1 + 0.6, hw - 1, hw + kb);
    quadOnTrack(g, t, s0, s1 + 0.6, -hw - kb, -hw + 1);
  }

  // asphalt
  g.strokeStyle = '#14162c';
  g.lineWidth = hw * 2;
  g.stroke(path);
  g.strokeStyle = '#252845';
  g.lineWidth = (hw - 4) * 2;
  g.stroke(path);
  g.strokeStyle = 'rgba(86,96,160,0.10)';
  g.lineWidth = (hw - 30) * 2;
  g.stroke(path);

  // asphalt grain: specks + faint streaks along the direction of travel
  for (let i = 0; i < 5200; i++) {
    const s = rnd() * L;
    const lat = (rnd() * 2 - 1) * (hw - 8);
    const p = pointAt(t, s, lat);
    const light = rnd() < 0.5;
    g.fillStyle = light ? `rgba(170,186,255,${(0.04 + rnd() * 0.09).toFixed(3)})` : `rgba(0,0,12,${(0.10 + rnd() * 0.16).toFixed(3)})`;
    const sz = 1 + rnd() * 1.8;
    g.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
  }
  g.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const s = rnd() * L;
    const lat = (rnd() * 2 - 1) * (hw - 12);
    const len = 10 + rnd() * 26;
    const a = pointAt(t, s, lat);
    const b = pointAt(t, s + len, lat);
    g.strokeStyle = rnd() < 0.5 ? 'rgba(190,200,255,0.06)' : 'rgba(0,0,10,0.18)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
  }

  // dashed centre line hint
  for (let s = 26; s < L - 50; s += 74) {
    const a = pointAt(t, s, 0);
    const b = pointAt(t, s + 34, 0);
    g.strokeStyle = 'rgba(255,226,140,0.26)';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
  }
  // a few thin lane ticks across the ribbon for depth
  for (let s = 60; s < L - 40; s += 148) {
    g.fillStyle = 'rgba(180,195,255,0.07)';
    quadOnTrack(g, t, s, s + 3, -hw + 8, hw - 8);
  }

  // start / finish checker at s = 0
  const cols = 14;
  const rows = 3;
  const rowH = 8;
  for (let r = 0; r < rows; r++) {
    for (let ci = 0; ci < cols; ci++) {
      const s0 = -rows * rowH * 0.5 + r * rowH;
      const l0 = -hw + (ci * 2 * hw) / cols;
      const l1 = -hw + ((ci + 1) * 2 * hw) / cols;
      g.fillStyle = (r + ci) % 2 ? '#f3f1ff' : '#0a0b1c';
      quadOnTrack(g, t, s0, s0 + rowH + 0.4, l0, l1 + 0.3);
    }
  }
  g.fillStyle = 'rgba(243,241,255,0.85)';
  quadOnTrack(g, t, -rows * rowH * 0.5 - 5, -rows * rowH * 0.5 - 2, -hw, hw);
  quadOnTrack(g, t, rows * rowH * 0.5 + 2, rows * rowH * 0.5 + 5, -hw, hw);
  // grid slot marks behind the line
  for (let i = 0; i < 4; i++) {
    const row = i < 2 ? 0 : 1;
    const s = L - 72 - row * 58 + 20;
    const lat = i % 2 === 0 ? -30 : 30;
    g.fillStyle = 'rgba(243,241,255,0.55)';
    quadOnTrack(g, t, s, s + 4, lat - 20, lat + 20);
  }

  // boost pads
  for (const p of t.pads) {
    g.fillStyle = 'rgba(5,24,46,0.92)';
    quadOnTrack(g, t, p.s0, p.s1, p.lat - p.halfW, p.lat + p.halfW);
    g.strokeStyle = 'rgba(34,230,255,0.9)';
    g.lineWidth = 2.5;
    g.shadowColor = '#22e6ff';
    g.shadowBlur = 12;
    quadOutline(g, t, p.s0, p.s1, p.lat - p.halfW, p.lat + p.halfW);
    g.shadowBlur = 0;
    padChevron(g, t, p.s0 + 14, p.lat, p.halfW - 8, 15, '#22e6ff', 0.95, 14, 8);
    padChevron(g, t, p.s0 + 16, p.lat, p.halfW - 8, 15, '#22e6ff', 0.55, 12, 7);
    padChevron(g, t, p.s0 + 18, p.lat, p.halfW - 8, 15, '#ffb03a', 0.42, 10, 6);
  }
  // corner brake banners (tiny neon strokes outside a few corners) for flair
  for (let i = 0; i < 10; i++) {
    const s = (i / 10) * L + 40;
    const p = pointAt(t, s, 1);
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.ang);
    g.fillStyle = i % 2 ? 'rgba(34,230,255,0.5)' : 'rgba(255,62,165,0.5)';
    rr(g, -5, hw + kb + 5, 10, 5, 2);
    g.fill();
    g.restore();
  }
  return c;
}

function quadOutline(ctx, t, s0, s1, lat0, lat1) {
  const a = pointAt(t, s0, lat0);
  const b = pointAt(t, s1, lat0);
  const c = pointAt(t, s1, lat1);
  const d = pointAt(t, s0, lat1);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.stroke();
}

// ---- minimap geometry ---------------------------------------------------------------

function buildMini(t, x0, y0, w, h, pad) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < t.N; i++) {
    if (t.X[i] < minX) minX = t.X[i];
    if (t.X[i] > maxX) maxX = t.X[i];
    if (t.Y[i] < minY) minY = t.Y[i];
    if (t.Y[i] > maxY) maxY = t.Y[i];
  }
  const sc = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxY - minY));
  const ox = x0 + (w - (maxX - minX) * sc) / 2 - minX * sc;
  const oy = y0 + (h - (maxY - minY) * sc) / 2 - minY * sc;
  const pts = [];
  for (let i = 0; i < t.N; i += 6) pts.push([ox + t.X[i] * sc, oy + t.Y[i] * sc]);
  return { x0, y0, w, h, ox, oy, sc };
}

function miniPath(ctx, m, t) {
  ctx.beginPath();
  for (let i = 0; i < t.N; i += 6) {
    const x = m.ox + t.X[i] * m.sc;
    const y = m.oy + t.Y[i] * m.sc;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawMiniTrack(ctx, m, t, lw, halo) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (halo) {
    ctx.strokeStyle = 'rgba(90,110,255,0.22)';
    ctx.lineWidth = lw + 8;
    miniPath(ctx, m, t);
    ctx.stroke();
  }
  ctx.strokeStyle = '#0c0f2c';
  ctx.lineWidth = lw + 4;
  miniPath(ctx, m, t);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(150,170,255,0.75)';
  ctx.lineWidth = lw;
  miniPath(ctx, m, t);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(34,230,255,0.55)';
  ctx.lineWidth = Math.max(1, lw * 0.4);
  miniPath(ctx, m, t);
  ctx.stroke();
  // start tick
  const p0 = pointAt(t, 0, 0);
  const sx = m.ox + p0.x * m.sc;
  const sy = m.oy + p0.y * m.sc;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(sx - 2.5, sy - 2.5, 5, 5);
  ctx.restore();
}

// ---- renderer ------------------------------------------------------------------------

export function createRenderer(canvas, seed) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const track = buildTrack();
  const R = {
    ctx,
    seed: seed | 0,
    track,
    bg: buildBackground(track, seed),
    mini: buildMini(track, 1058, 32, 186, 122, 12),
    titleMini: buildMini(track, 112, 322, 486, 196, 16),
  };
  R.draw = (w, view) => drawFrame(R, w, view || {});
  return R;
}


function drawFrame(R, w, view) {
  const ctx = R.ctx;
  const logged = view.logged || 'race';
  const time = view.time != null ? view.time : w.time;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.drawImage(R.bg, 0, 0);
  drawPads(ctx, R, time);
  drawSkids(ctx, w);
  drawBoxes(ctx, w, time);
  drawBananas(ctx, w, time);
  drawMissiles(ctx, w, time);
  drawKarts(ctx, w, time);
  drawParticles(ctx, w);
  ctx.restore();

  const screen = view.screen || (w.state === 'results' ? 'results' : w.state === 'countdown' ? 'title' : 'race');
  if (screen === 'title') {
    drawTitle(ctx, R, w, time);
  } else if (screen === 'results') {
    drawResults(ctx, R, w, time);
  } else {
    drawHud(ctx, R, w, time);
    drawCentre(ctx, R, w, time);
  }
}

// ---- animated track bits ------------------------------------------------------------------

function drawPads(ctx, R, time) {
  const t = R.track;
  for (const p of t.pads) {
    const ph = (time * 1.6 + p.f * 5) % 1;
    const s = p.s0 + 8 + ph * (p.len - 26);
    padChevron(ctx, t, s, p.lat, p.halfW - 6, 16, '#ffffff', 0.7 * Math.sin(Math.PI * ph), 16, 8);
  }
}

function drawSkids(ctx, w) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 5.5;
  for (const s of w.skids) {
    const a = 0.5 * (1 - s.age / s.life);
    ctx.strokeStyle = `rgba(5,5,14,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(s.x + Math.cos(s.ang) * 6, s.y + Math.sin(s.ang) * 6);
    ctx.lineTo(s.x - Math.cos(s.ang) * 7, s.y - Math.sin(s.ang) * 7);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBoxes(ctx, w, time) {
  for (const b of w.boxes) {
    if (!b.active) continue;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.2 + b.id * 1.3);
    const rot = time * 1.7 + b.id * 0.9;
    ctx.save();
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(b.x + 4, b.y + 8, 17, 11, 0, 0, TAU);
    ctx.fill();
    // halo
    const rg = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, 36);
    rg.addColorStop(0, `rgba(60,220,255,${0.34 + 0.16 * pulse})`);
    rg.addColorStop(1, 'rgba(60,220,255,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 36, 0, TAU);
    ctx.fill();

    ctx.translate(b.x, b.y);
    ctx.rotate(rot);
    const h = 11 + pulse * 1.6;
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 12 + pulse * 8;
    ctx.fillStyle = 'rgba(10,34,72,0.92)';
    ctx.strokeStyle = '#63f2ff';
    ctx.lineWidth = 3;
    rr(ctx, -h, -h, h * 2, h * 2, 4);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.rotate(-rot * 2.3);
    ctx.strokeStyle = 'rgba(255,96,200,0.9)';
    ctx.lineWidth = 2;
    rr(ctx, -h * 0.55, -h * 0.55, h * 1.1, h * 1.1, 3);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.font = `900 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('?', b.x, b.y + 1.5);
    ctx.restore();
  }
}

function drawBananas(ctx, w, time) {
  for (const b of w.bananas) {
    const bob = Math.sin(time * 5 + b.id) * 1.1;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(b.x + 4, b.y + 7, 16, 9, 0.3, 0, TAU);
    ctx.fill();
    ctx.translate(b.x, b.y + bob);
    ctx.rotate((b.spin || 0) + Math.sin(time * 1.4 + b.id) * 0.25);
    ctx.lineCap = 'round';
    ctx.shadowColor = '#ffe14a';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = '#ffe14a';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 4, 11, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fff7b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 4, 11, Math.PI * 1.32, Math.PI * 1.68);
    ctx.stroke();
    ctx.fillStyle = '#6b4a0c';
    for (const a of [Math.PI * 1.15, Math.PI * 1.85]) {
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 11, 4 + Math.sin(a) * 11, 2.4, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawMissiles(ctx, w, time) {
  for (const m of w.missiles) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(m.x + 4, m.y + 7, 14, 8, 0, 0, TAU);
    ctx.fill();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.angle + Math.sin(time * 30 + m.id) * 0.05);
    ctx.shadowColor = '#ff7a2e';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffd166';
    rr(ctx, -15, -6, 30, 12, 6);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ff4d6d';
    rr(ctx, -16, -6, 13, 12, 5);
    ctx.fill();
    ctx.fillStyle = '#fff6d6';
    rr(ctx, 0, -3.2, 11, 6.4, 3);
    ctx.fill();
    ctx.restore();
  }
}

// ---- karts ------------------------------------------------------------------------------------

export function drawItemIcon(ctx, cx, cy, s, item, alpha = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha *= alpha;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (item === 'BOOST') {
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#5ff2ff';
    ctx.beginPath();
    ctx.moveTo(0.18 * s, -1.0 * s);
    ctx.lineTo(-0.62 * s, 0.12 * s);
    ctx.lineTo(-0.1 * s, 0.12 * s);
    ctx.lineTo(-0.24 * s, 1.0 * s);
    ctx.lineTo(0.62 * s, -0.16 * s);
    ctx.lineTo(0.08 * s, -0.16 * s);
    ctx.closePath();
    ctx.fill();
  } else if (item === 'BANANA') {
    ctx.shadowColor = '#ffe14a';
    ctx.shadowBlur = 10;
    ctx.strokeStyle = '#ffe14a';
    ctx.lineWidth = s * 0.42;
    ctx.beginPath();
    ctx.arc(0, s * 0.3, s * 0.52, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fff7b8';
    ctx.lineWidth = s * 0.12;
    ctx.beginPath();
    ctx.arc(0, s * 0.3, s * 0.52, Math.PI * 1.3, Math.PI * 1.7);
    ctx.stroke();
  } else if (item === 'MISSILE') {
    ctx.rotate(-0.6);
    ctx.shadowColor = '#ff7a2e';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(0, -1.05 * s);
    ctx.quadraticCurveTo(s * 0.42, -s * 0.3, s * 0.32, s * 0.55);
    ctx.lineTo(-s * 0.32, s * 0.55);
    ctx.quadraticCurveTo(-s * 0.42, -s * 0.3, 0, -1.05 * s);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ff4d6d';
    ctx.beginPath();
    ctx.moveTo(0, -1.05 * s);
    ctx.quadraticCurveTo(s * 0.34, -s * 0.55, s * 0.3, -s * 0.18);
    ctx.lineTo(-s * 0.3, -s * 0.18);
    ctx.quadraticCurveTo(-s * 0.34, -s * 0.55, 0, -1.05 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff9a2e';
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, s * 0.3);
    ctx.lineTo(-s * 0.66, s * 0.95);
    ctx.lineTo(-s * 0.1, s * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(s * 0.3, s * 0.3);
    ctx.lineTo(s * 0.66, s * 0.95);
    ctx.lineTo(s * 0.1, s * 0.6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawKarts(ctx, w, time) {
  const order = w.karts.filter((k) => !k.isPlayer).concat([w.player]);
  for (const k of order) {
    drawKart(ctx, k, time);
  }
  // item bubbles (AI only; the player's item lives in the HUD slot)
  for (const k of w.karts) {
    if (k.isPlayer || !k.item || k.spinTime > 0) continue;
    const bx = k.x;
    const by = k.y - 40 + Math.sin(time * 5 + k.id) * 2;
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,32,0.88)';
    ctx.strokeStyle = rgba(k.color, 0.95);
    ctx.lineWidth = 2;
    rr(ctx, bx - 16, by - 16, 32, 32, 9);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx - 6, by + 15);
    ctx.lineTo(bx, by + 23);
    ctx.lineTo(bx + 6, by + 15);
    ctx.closePath();
    ctx.fillStyle = 'rgba(8,10,32,0.88)';
    ctx.fill();
    ctx.restore();
    drawItemIcon(ctx, bx, by + 1, 11, k.item);
  }
}

function drawKart(ctx, k, time) {
  const col = k.color;
  ctx.save();
  ctx.translate(k.x, k.y);
  // ground glow
  const gg = ctx.createRadialGradient(0, 0, 4, 0, 0, 48);
  gg.addColorStop(0, rgba(col, k.boostTime > 0 ? 0.52 : 0.26));
  gg.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, TAU);
  ctx.fill();

  // drop shadow
  ctx.save();
  ctx.translate(6, 9);
  ctx.rotate(k.angle);
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  rr(ctx, -24, -16, 48, 32, 11);
  ctx.fill();
  ctx.restore();

  ctx.rotate(k.angle);
  ctx.scale(1.14, 1.14);

  // boost flame cone
  if (k.boostTime > 0 && k.spinTime <= 0) {
    const fl = 30 + Math.sin(time * 46 + k.id * 2) * 7;
    const fg = ctx.createLinearGradient(-18, 0, -18 - fl, 0);
    fg.addColorStop(0, 'rgba(255,255,235,0.95)');
    fg.addColorStop(0.3, rgba(col, 0.92));
    fg.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-16, -9);
    ctx.lineTo(-18 - fl, 0);
    ctx.lineTo(-16, 9);
    ctx.closePath();
    ctx.fill();
  }

  // wheels
  ctx.fillStyle = '#0a0b17';
  rr(ctx, 9, -17.5, 12, 7.5, 3);
  ctx.fill();
  rr(ctx, 9, 10, 12, 7.5, 3);
  ctx.fill();
  rr(ctx, -19, -17.5, 13, 7.5, 3);
  ctx.fill();
  rr(ctx, -19, 10, 13, 7.5, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(130,150,235,0.4)';
  ctx.fillRect(11, -16.4, 7, 1.5);
  ctx.fillRect(11, 15, 7, 1.5);
  ctx.fillRect(-17, -16.4, 8, 1.5);
  ctx.fillRect(-17, 15, 8, 1.5);

  // rear wing
  ctx.fillStyle = shade(col, -0.5);
  rr(ctx, -27, -17, 7, 34, 3);
  ctx.fill();
  ctx.fillStyle = rgba(col, 0.96);
  rr(ctx, -27, -17, 3.6, 34, 2);
  ctx.fill();
  ctx.fillStyle = '#111228';
  rr(ctx, -29, -20, 10, 5.5, 2);
  ctx.fill();
  rr(ctx, -29, 14.5, 10, 5.5, 2);
  ctx.fill();

  // side pods
  ctx.fillStyle = shade(col, -0.28);
  rr(ctx, -10, -14.5, 18, 4.5, 2);
  ctx.fill();
  rr(ctx, -10, 10, 18, 4.5, 2);
  ctx.fill();

  // body
  const bg = ctx.createLinearGradient(-22, -12, 24, 12);
  bg.addColorStop(0, shade(col, -0.38));
  bg.addColorStop(0.5, col);
  bg.addColorStop(1, shade(col, 0.38));
  ctx.fillStyle = bg;
  rr(ctx, -22, -11.5, 38, 23, 8);
  ctx.fill();
  // nose
  ctx.fillStyle = shade(col, 0.3);
  ctx.beginPath();
  ctx.moveTo(13, -8.5);
  ctx.lineTo(27, 0);
  ctx.lineTo(13, 8.5);
  ctx.closePath();
  ctx.fill();
  // outline
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1.2;
  rr(ctx, -22, -11.5, 38, 23, 8);
  ctx.stroke();
  // front bumper
  ctx.fillStyle = '#0d0e1e';
  rr(ctx, 23, -7, 5, 14, 2.5);
  ctx.fill();
  // cockpit
  ctx.fillStyle = '#0a0b1a';
  rr(ctx, -9, -7.5, 17, 15, 5.5);
  ctx.fill();
  // driver helmet
  ctx.fillStyle = k.accent;
  ctx.beginPath();
  ctx.arc(-1.5, 0, 5.8, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0a0b1a';
  rr(ctx, 0.2, -4.4, 5, 8.8, 2.5);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.arc(-3.2, -2.2, 1.6, 0, TAU);
  ctx.fill();

  // spin stars
  if (k.spinTime > 0) {
    ctx.rotate(time * 9);
    ctx.fillStyle = 'rgba(255,240,150,0.9)';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 20, Math.sin(a) * 20, 2.6, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();

}

function drawParticles(ctx, w) {
  ctx.save();
  for (const p of w.particles) {
    if (p.type !== 'puff') continue;
    const f = 1 - p.age / p.life;
    ctx.fillStyle = rgba(p.color, 0.28 * f);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.7 + 1.1 * (1 - f)), 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter';
  for (const p of w.particles) {
    const f = 1 - p.age / p.life;
    if (p.type === 'flame') {
      const r = p.size * (0.5 + 0.8 * f);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, rgba(p.color, 0.95 * f));
      g.addColorStop(0.45, rgba(p.color, 0.4 * f));
      g.addColorStop(1, rgba(p.color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
    } else if (p.type === 'spark') {
      ctx.strokeStyle = rgba(p.color, Math.min(1, f * 1.4));
      ctx.lineWidth = p.size * 0.85;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
      ctx.stroke();
    } else if (p.type === 'ring') {
      const rr2 = p.size * (0.35 + 1.5 * (1 - f));
      ctx.strokeStyle = rgba(p.color, 0.85 * f);
      ctx.lineWidth = 1 + 3 * f;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rr2, 0, TAU);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---- HUD -------------------------------------------------------------------------------------

function drawHud(ctx, R, w, time) {
  const p = w.player;
  const rank = playerRank(w);
  const t = R.track;
  const lapShown = Math.min(CFG.LAPS, p.lap + 1);

  // LAP
  panel(ctx, 22, 18, 176, 80, 14, 'rgba(34,230,255,0.6)');
  txt(ctx, 'LAP', 38, 43, 14, 'rgba(140,190,240,0.95)', 'left', 800, 2);
  glowTxt(ctx, `${lapShown}`, 38, 84, 42, '#ffffff', 'left', 10, 'rgba(34,230,255,0.8)');
  ctx.save();
  ctx.font = `900 42px ${FONT}`;
  const lw = ctx.measureText(`${lapShown}`).width;
  ctx.restore();
  txt(ctx, `/ ${CFG.LAPS}`, 48 + lw, 84, 22, 'rgba(190,214,255,0.8)', 'left', 800);

  // POS
  const posCol = rank === 1 ? '#ffe14a' : rank === 2 ? '#dfe7ff' : rank === 3 ? '#ffb070' : '#ff7a9a';
  panel(ctx, 206, 18, 168, 80, 14, 'rgba(255,62,165,0.6)');
  txt(ctx, 'POS', 222, 43, 14, 'rgba(244,170,215,0.95)', 'left', 800, 2);
  glowTxt(ctx, `${rank}`, 222, 84, 42, posCol, 'left', 10, posCol);
  ctx.save();
  ctx.font = `900 42px ${FONT}`;
  const pw = ctx.measureText(`${rank}`).width;
  ctx.restore();
  txt(ctx, `/ ${w.karts.length}`, 232 + pw, 84, 22, 'rgba(220,205,240,0.8)', 'left', 800);

  // TIME + BEST
  panel(ctx, 492, 18, 296, 64, 14, 'rgba(150,120,255,0.55)');
  txt(ctx, 'TIME', 510, 40, 12, 'rgba(170,180,240,0.9)', 'left', 800, 2);
  txt(ctx, fmtTime(w.raceTime), 510, 70, 28, '#ffffff', 'left', 900);
  const best = p.bestLap != null ? p.bestLap : null;
  txt(ctx, 'BEST LAP', 774, 40, 12, 'rgba(170,180,240,0.9)', 'right', 800, 2);
  txt(ctx, best != null ? fmtTime(best) : '-:--.--', 774, 68, 21, best != null ? '#ffe14a' : 'rgba(220,225,255,0.6)', 'right', 900);

  // MINIMAP
  const m = R.mini;
  panel(ctx, 1044, 18, 214, 150, 14, 'rgba(34,230,255,0.45)', 'rgba(8,10,32,0.74)');
  drawMiniTrack(ctx, m, t, 4, true);
  for (const b of w.bananas) {
    ctx.fillStyle = '#ffe14a';
    ctx.beginPath();
    ctx.arc(m.ox + b.x * m.sc, m.oy + b.y * m.sc, 1.8, 0, TAU);
    ctx.fill();
  }
  for (const k of w.karts) {
    const x = m.ox + k.x * m.sc;
    const y = m.oy + k.y * m.sc;
    if (k.isPlayer) {
      ctx.shadowColor = k.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = k.color;
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = k.color;
      ctx.beginPath();
      ctx.arc(x, y, 3.6, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(6,8,24,0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // SPEED
  const kmh = Math.round(Math.abs(p.speed) * 1.55);
  panel(ctx, 22, 632, 300, 70, 14, 'rgba(34,230,255,0.5)');
  const boosting = p.boostTime > 0;
  glowTxt(ctx, `${kmh}`, 38, 686, 48, boosting ? '#5ff2ff' : '#ffffff', 'left', boosting ? 16 : 0, '#22e6ff');
  txt(ctx, 'KM/H', 158, 664, 14, 'rgba(150,190,240,0.95)', 'left', 800, 2);
  txt(ctx, boosting ? 'TURBO!' : p.off ? 'OFF TRACK' : 'NEON KART', 158, 688, 14, boosting ? '#5ff2ff' : p.off ? '#ffb070' : 'rgba(150,165,220,0.8)', 'left', 800, 1);
  // speed bar
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  rr(ctx, 248, 652, 56, 8, 4);
  ctx.fill();
  ctx.restore();
  const frac = clamp(Math.abs(p.speed) / CFG.BOOST_SPEED, 0, 1);
  const sg = ctx.createLinearGradient(248, 0, 304, 0);
  sg.addColorStop(0, '#22e6ff');
  sg.addColorStop(0.6, '#b14bff');
  sg.addColorStop(1, '#ff3ea5');
  ctx.save();
  ctx.fillStyle = sg;
  rr(ctx, 248, 652, Math.max(6, 56 * frac), 8, 4);
  ctx.fill();
  ctx.restore();

  // ITEM SLOT
  const sx = 1160;
  const sy = 590;
  const ss = 96;
  txt(ctx, 'ITEM  ·  SPACE', sx + ss / 2, sy - 10, 13, 'rgba(180,200,255,0.9)', 'center', 800, 2);
  const flash = p.itemFlash > 0 ? p.itemFlash / 0.45 : 0;
  const itemCol = p.item ? ITEMS[p.item].color : 'rgba(110,140,220,0.6)';
  ctx.save();
  ctx.shadowColor = itemCol;
  ctx.shadowBlur = p.item ? 16 + flash * 22 : 0;
  panel(ctx, sx, sy, ss, ss, 18, itemCol, 'rgba(8,10,34,0.84)', 3);
  ctx.restore();
  // inner rotating diamond frame
  ctx.save();
  ctx.translate(sx + ss / 2, sy + ss / 2);
  ctx.rotate(time * (p.item ? 1.3 : 0.4));
  ctx.strokeStyle = p.item ? rgba(ITEMS[p.item].color, 0.55) : 'rgba(110,140,220,0.25)';
  ctx.lineWidth = 2;
  rr(ctx, -31, -31, 62, 62, 8);
  ctx.stroke();
  ctx.restore();
  if (p.item) {
    drawItemIcon(ctx, sx + ss / 2, sy + ss / 2 + 2, 24, p.item);
    txt(ctx, ITEMS[p.item].label, sx + ss / 2, sy + ss + 20, 14, ITEMS[p.item].color, 'center', 900, 2);
  } else {
    txt(ctx, 'EMPTY', sx + ss / 2, sy + ss / 2 + 6, 15, 'rgba(140,160,220,0.55)', 'center', 800, 2);
  }

  // early-race hint
  if (w.state === 'racing' && w.raceTime < 7 && !p.item) {
    const a = clamp((7 - w.raceTime) / 1.5, 0, 1) * 0.9;
    ctx.save();
    ctx.globalAlpha = a;
    panel(ctx, 452, 664, 376, 40, 20, 'rgba(34,230,255,0.5)', 'rgba(8,10,32,0.78)');
    txt(ctx, 'DRIVE THROUGH ITEM BOXES  •  SPACE = USE', 640, 690, 15, '#dff4ff', 'center', 800, 1);
    ctx.restore();
  }
}

function drawCentre(ctx, R, w, time) {
  ctx.save();
  ctx.textAlign = 'center';
  if (w.state === 'countdown') {
    const n = Math.max(1, Math.ceil(w.countdown));
    const frac = w.countdown - Math.floor(w.countdown);
    const sc = 1 + (1 - frac) * 0.25;
    ctx.save();
    ctx.translate(640, 350);
    // ring
    ctx.strokeStyle = 'rgba(10,12,40,0.65)';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(0, 0, 148, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = n === 1 ? '#ffe14a' : n === 2 ? '#ff9a2e' : '#ff3ea5';
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 24;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 148, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - frac));
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.scale(sc, sc);
    glowTxt(ctx, `${n}`, 0, 62, 170, '#ffffff', 'center', 36, ctx.strokeStyle);
    ctx.restore();
    txt(ctx, 'GET READY', 640, 548, 22, 'rgba(220,230,255,0.9)', 'center', 900, 6);
  } else if (w.state === 'racing' && w.raceTime < 1.1) {
    const f = 1 - w.raceTime / 1.1;
    ctx.save();
    ctx.globalAlpha = clamp(f * 1.6, 0, 1);
    ctx.translate(640, 330);
    ctx.scale(1 + (1 - f) * 0.5, 1 + (1 - f) * 0.5);
    glowTxt(ctx, 'GO!', 0, 50, 150, '#b8ff5a', 'center', 40, '#8dff3a');
    ctx.restore();
  }
  if (w.lapMsgT > 0 && w.state === 'racing' && w.raceTime >= 1.1) {
    const a = clamp(w.lapMsgT / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    const big = w.lapMsg === 'FINISH!';
    panel(ctx, 440, 150, 400, 76, 20, big ? 'rgba(255,225,74,0.8)' : 'rgba(34,230,255,0.7)', 'rgba(8,10,34,0.78)', 3);
    glowTxt(ctx, w.lapMsg, 640, 204, 44, big ? '#ffe14a' : '#ffffff', 'center', 18, big ? '#ffe14a' : '#22e6ff', 900, 3);
    ctx.restore();
  }
  if (w.state === 'racing' && w.player.wrong && w.raceTime > 2) {
    const a = 0.6 + 0.4 * Math.sin(time * 12);
    ctx.save();
    ctx.globalAlpha = a;
    panel(ctx, 500, 250, 280, 60, 16, 'rgba(255,70,100,0.85)', 'rgba(40,6,20,0.82)', 3);
    glowTxt(ctx, 'WRONG WAY!', 640, 292, 32, '#ff6b8a', 'center', 14, '#ff2f5e');
    ctx.restore();
  }
  ctx.restore();
}

// ---- results ------------------------------------------------------------------------------------

function estFinish(w, k) {
  if (k.finished) return k.finishTime;
  const target = CFG.LAPS * w.track.L;
  const remain = Math.max(0, target - k.prog);
  return w.raceTime + remain / (CFG.MAX_SPEED * 0.82);
}

function drawResults(ctx, R, w, time) {
  ctx.save();
  ctx.fillStyle = 'rgba(4,6,22,0.74)';
  ctx.fillRect(0, 0, W, H);
  const px = 250;
  const py = 62;
  const pw = 780;
  const ph = 596;
  const rg = ctx.createRadialGradient(640, 200, 60, 640, 360, 640);
  rg.addColorStop(0, 'rgba(50,60,170,0.22)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  panel(ctx, px, py, pw, ph, 26, 'rgba(34,230,255,0.55)', 'rgba(8,10,34,0.92)', 3);
  ctx.fillStyle = rg;
  rr(ctx, px + 2, py + 2, pw - 4, ph - 4, 24);
  ctx.fill();

  // title
  const tg = ctx.createLinearGradient(400, 0, 880, 0);
  tg.addColorStop(0, '#3ff0ff');
  tg.addColorStop(0.5, '#c59bff');
  tg.addColorStop(1, '#ff4fb4');
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `900 56px ${FONT}`;
  ctx.letterSpacing = '6px';
  ctx.shadowColor = 'rgba(120,130,255,0.9)';
  ctx.shadowBlur = 26;
  ctx.fillStyle = tg;
  ctx.fillText('RACE RESULTS', 646, 138);
  ctx.restore();
  txt(ctx, 'SUNSET LOOP  ·  3 LAPS  ·  NEON KART CIRCUIT', 640, 170, 15, 'rgba(170,190,240,0.9)', 'center', 800, 3);

  // header
  const rowX = 280;
  const rowW = 720;
  txt(ctx, 'POS', rowX + 38, 216, 12, 'rgba(150,175,235,0.9)', 'center', 800, 2);
  txt(ctx, 'DRIVER', rowX + 116, 216, 12, 'rgba(150,175,235,0.9)', 'left', 800, 2);
  txt(ctx, 'TOTAL TIME', rowX + 520, 216, 12, 'rgba(150,175,235,0.9)', 'right', 800, 2);
  txt(ctx, 'BEST LAP', rowX + 700, 216, 12, 'rgba(150,175,235,0.9)', 'right', 800, 2);
  ctx.fillStyle = 'rgba(120,140,230,0.25)';
  ctx.fillRect(rowX, 226, rowW, 1.5);

  for (let i = 0; i < w.order.length; i++) {
    const k = w.karts[w.order[i]];
    const y = 246 + i * 70;
    const isP = k.isPlayer;
    ctx.save();
    if (isP) {
      ctx.shadowColor = 'rgba(34,230,255,0.7)';
      ctx.shadowBlur = 18;
    }
    ctx.fillStyle = isP ? 'rgba(34,230,255,0.14)' : 'rgba(255,255,255,0.045)';
    ctx.strokeStyle = isP ? 'rgba(34,230,255,0.85)' : 'rgba(150,165,230,0.18)';
    ctx.lineWidth = isP ? 2.5 : 1.5;
    rr(ctx, rowX, y, rowW, 58, 14);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const cy = y + 29;
    // place badge
    const medal = ['#ffe14a', '#d7dcf5', '#ff9f5a', '#8b93c8'][i] || '#8b93c8';
    ctx.save();
    ctx.shadowColor = rgba(medal, 0.8);
    ctx.shadowBlur = i === 0 ? 16 : 0;
    ctx.fillStyle = medal;
    ctx.beginPath();
    ctx.arc(rowX + 38, cy, 21, 0, TAU);
    ctx.fill();
    ctx.restore();
    txt(ctx, `${i + 1}`, rowX + 38, cy + 9, 26, '#0a0c22', 'center', 900);

    // colour chip
    ctx.save();
    ctx.shadowColor = k.color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = k.color;
    rr(ctx, rowX + 78, cy - 11, 12, 22, 5);
    ctx.fill();
    ctx.restore();

    // name
    txt(ctx, k.name, rowX + 102, cy + 10, 28, isP ? '#ffffff' : 'rgba(236,240,255,0.96)', 'left', 900, 2);
    // total + best
    txt(ctx, fmtTime(estFinish(w, k)), rowX + 520, cy + 9, 26, isP ? '#5ff2ff' : '#e8ecff', 'right', 900);
    txt(ctx, k.bestLap != null ? fmtTime(k.bestLap) : '-:--.--', rowX + 700, cy + 9, 24, '#ffe14a', 'right', 900);
  }

  // footer
  const pulse = 0.5 + 0.5 * Math.sin(time * 4.2);
  ctx.save();
  ctx.shadowColor = 'rgba(34,230,255,0.85)';
  ctx.shadowBlur = 12 + pulse * 16;
  ctx.fillStyle = 'rgba(10,34,58,0.9)';
  ctx.strokeStyle = 'rgba(34,230,255,0.95)';
  ctx.lineWidth = 2.5;
  rr(ctx, 400, 548, 480, 64, 32);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  glowTxt(ctx, 'PRESS R TO RACE AGAIN', 640, 589, 28, '#ffffff', 'center', 12, '#22e6ff', 900, 2);
  txt(ctx, 'ENTER  ·  BACK TO TITLE', 640, 640, 13, 'rgba(160,180,235,0.8)', 'center', 800, 3);
  ctx.restore();
}

// ---- title --------------------------------------------------------------------------------------

function keyCap(ctx, label, x, y, w, h, color) {
  ctx.save();
  ctx.shadowColor = rgba(color, 0.55);
  ctx.shadowBlur = 10;
  ctx.fillStyle = 'rgba(14,18,48,0.95)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  rr(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  txt(ctx, label, x + w / 2, y + h / 2 + 6, 17, '#f2f5ff', 'center', 900, 1);
}

function drawTitle(ctx, R, w, time) {
  const t = R.track;
  // dim the live circuit behind
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(5,6,24,0.84)');
  g.addColorStop(0.5, 'rgba(6,8,30,0.68)');
  g.addColorStop(1, 'rgba(4,5,18,0.90)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const vg = ctx.createRadialGradient(640, 330, 200, 640, 360, 800);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  // kicker chip
  panel(ctx, 430, 26, 420, 34, 17, 'rgba(34,230,255,0.5)', 'rgba(8,14,44,0.8)');
  txt(ctx, 'MAKEFUN GRAND PRIX  ·  3 LAPS  ·  4 KARTS', 640, 49, 14, '#bfeaff', 'center', 800, 2);

  // logo
  ctx.save();
  ctx.translate(640, 146);
  ctx.transform(1, 0, -0.1, 1, 0, 0);
  ctx.font = `900 122px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(5,7,26,0.95)';
  ctx.strokeText('NEON KART', 0, 0);
  const lg = ctx.createLinearGradient(-400, -60, 400, 60);
  lg.addColorStop(0, '#4df2ff');
  lg.addColorStop(0.4, '#8f8bff');
  lg.addColorStop(0.72, '#ff45b2');
  lg.addColorStop(1, '#ff9a2e');
  ctx.shadowColor = 'rgba(110,120,255,0.95)';
  ctx.shadowBlur = 38;
  ctx.fillStyle = lg;
  ctx.fillText('NEON KART', 0, 4);
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.font = `900 122px ${FONT}`;
  ctx.fillText('NEON KART', 0, 2);
  ctx.restore();

  // CIRCUIT subtitle with side rules
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 46px ${FONT}`;
  ctx.letterSpacing = '22px';
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#f6f4ff';
  ctx.fillText('CIRCUIT', 650, 242);
  ctx.restore();
  for (const dir of [-1, 1]) {
    const x0 = 640 + dir * 210;
    const x1 = 640 + dir * 370;
    const lg2 = ctx.createLinearGradient(x0, 0, x1, 0);
    lg2.addColorStop(0, dir < 0 ? 'rgba(34,230,255,0)' : 'rgba(34,230,255,0.9)');
    lg2.addColorStop(1, dir < 0 ? 'rgba(34,230,255,0.9)' : 'rgba(34,230,255,0)');
    ctx.fillStyle = lg2;
    ctx.fillRect(Math.min(x0, x1), 240, Math.abs(x1 - x0), 3);
  }

  // preview card
  panel(ctx, 86, 282, 540, 262, 20, 'rgba(34,230,255,0.5)', 'rgba(8,11,38,0.84)');
  txt(ctx, 'SUNSET LOOP', 108, 312, 16, '#dff2ff', 'left', 900, 3);
  txt(ctx, 'CIRCUIT PREVIEW  ·  16 TURNS  ·  3 LAPS', 604, 312, 12, 'rgba(160,190,240,0.8)', 'right', 800, 2);
  drawMiniTrack(ctx, R.titleMini, t, 7, true);
  // grid dots on the preview
  for (const k of w.karts) {
    const mx = R.titleMini.ox + k.x * R.titleMini.sc;
    const my = R.titleMini.oy + k.y * R.titleMini.sc;
    ctx.save();
    ctx.shadowColor = k.color;
    ctx.shadowBlur = 10;
    ctx.fillStyle = k.color;
    ctx.beginPath();
    ctx.arc(mx, my, 4.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // controls card
  panel(ctx, 654, 282, 540, 262, 20, 'rgba(255,62,165,0.5)', 'rgba(10,10,36,0.84)');
  txt(ctx, 'CONTROLS', 676, 312, 16, '#ffd6ee', 'left', 900, 3);
  keyCap(ctx, 'W', 676, 330, 40, 36, '#22e6ff');
  keyCap(ctx, 'A', 720, 330, 40, 36, '#22e6ff');
  keyCap(ctx, 'S', 764, 330, 40, 36, '#22e6ff');
  keyCap(ctx, 'D', 808, 330, 40, 36, '#22e6ff');
  txt(ctx, 'or', 864, 355, 16, 'rgba(170,190,240,0.8)', 'left', 800);
  keyCap(ctx, '↑ ↓ ← →', 896, 330, 150, 36, '#22e6ff');
  txt(ctx, 'DRIVE', 1062, 355, 17, '#e9f2ff', 'left', 900, 2);

  keyCap(ctx, 'SPACE', 676, 380, 130, 36, '#ffe14a');
  keyCap(ctx, 'ENTER', 812, 380, 110, 36, '#ffe14a');
  txt(ctx, 'USE ITEM', 940, 405, 17, '#e9f2ff', 'left', 900, 2);

  keyCap(ctx, 'R', 676, 430, 40, 36, '#ff3ea5');
  txt(ctx, 'RESTART RACE', 732, 455, 17, '#e9f2ff', 'left', 900, 2);

  // item legend
  const legend = [
    ['BOOST', 'TURBO', '#22e6ff'],
    ['BANANA', 'TRAP', '#ffe14a'],
    ['MISSILE', 'HOMING', '#ff4d6d'],
  ];
  legend.forEach(([it, sub, col], i) => {
    const lx = 690 + i * 160;
    ctx.save();
    ctx.fillStyle = 'rgba(14,18,48,0.9)';
    ctx.strokeStyle = rgba(col, 0.7);
    ctx.lineWidth = 2;
    rr(ctx, lx, 478, 46, 46, 10);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawItemIcon(ctx, lx + 23, 502, 13, it);
    txt(ctx, it, lx + 54, 498, 13, col, 'left', 900, 1);
    txt(ctx, sub, lx + 54, 516, 11, 'rgba(170,190,240,0.8)', 'left', 800, 1);
  });

  // press enter pill
  const pulse = 0.5 + 0.5 * Math.sin(time * 4.4);
  ctx.save();
  ctx.shadowColor = 'rgba(34,230,255,0.9)';
  ctx.shadowBlur = 18 + pulse * 22;
  ctx.fillStyle = `rgba(20,60,90,${0.78 + 0.12 * pulse})`;
  ctx.strokeStyle = 'rgba(110,240,255,0.95)';
  ctx.lineWidth = 3;
  rr(ctx, 400, 572, 480, 68, 34);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  glowTxt(ctx, 'PRESS ENTER TO RACE', 640, 616, 31, '#ffffff', 'center', 14, '#22e6ff', 900, 3);

  txt(ctx, 'Grab item boxes  ·  hit boost pads  ·  keep your skid marks on the asphalt  ·  fastest over 3 laps wins', 640, 676, 14, 'rgba(190,205,250,0.82)', 'center', 800, 1);
  ctx.restore();
}
