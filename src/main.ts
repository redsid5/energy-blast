import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import './style.css';
import * as THREE from 'three';
import { Tracker, dist, type Pt } from './input/tracker';
import { Audio } from './audio/audio';
import { Gestures, type GEvent } from './gestures/engine';
import { Stage } from './fx/stage';
import { Fireworks } from './fx/fireworks';
import { hex } from './fx/particles';
import { A } from './fx/atlas';
import { UI } from './ui/ui';
import { Recorder } from './ui/recorder';

const $ = (id: string) => document.getElementById(id)!;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const qs = new URLSearchParams(location.search);
let MSG1 = qs.get('msg') || 'I like you, idiot';
let MSG2 = qs.get('reply') || 'Love you too';

const tracker = new Tracker();
const audio = new Audio();
const gest = new Gestures();
const stage = new Stage($('gl') as HTMLCanvasElement, tracker);
const fw = new Fireworks(stage.glow, stage.sprites, audio, (x, y, k) => { stage.shockwave(x, y, k * 0.6); if (k >= 1) stage.flash = Math.max(stage.flash, 0.25); });
const ui = new UI();
const rec = new Recorder($('gl') as HTMLCanvasElement, audio);

// ---------- effect state ----------
const fx = { aura: 0, auraCol: new THREE.Color(0.35, 0.85, 1), night: 0, nightT: 0, pink: 0, pinkT: 0, warm: 0 };
const ch = { k: 0, x: 0, y: 0, r: 0, vis: 0, ang: null as number | null, hist: [] as { x: number; y: number; t: number }[], full: 0, sepHist: [] as { t: number; s: number }[], beam: 0, bx: 0, by: 0, hinted: false, twists: 0 };
let crown = 0, petalRain = 0, roseRain = 0, nightHold = 0, claps: number[] = [];
let lastDraw: Pt | null = null, hue = 0, demo = false, started = false;
const mouse = { x: 0, y: 0, down: false };
let forceSmile = 0;

function toast(t: string, col = '#ffffff') {
  const e = $('toast'); e.textContent = t; e.style.color = col; e.animate([{ opacity: 0, transform: 'translateX(-50%) scale(1.4)' }, { opacity: 1, transform: 'translateX(-50%) scale(1)', offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0, transform: 'translateX(-50%) scale(.96)' }], { duration: 1400, easing: 'ease-out' });
}
function sparks(x: number, y: number, n: number, cols: string[], sp: number, life = 1.2, g = 200, k = 2.4, kind = 0) {
  for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = Math.pow(Math.random(), 0.45) * sp; stage.glow.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.2, g, life: rnd(0.6, 1) * life, size: rnd(8, 14), color: [...hex(pick(cols), k), 1], kind }); }
}
function sprites(x: number, y: number, n: number, atlas: number[], sp: number, opt: { life?: number; g?: number; size?: [number, number]; up?: number } = {}) {
  for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = Math.pow(Math.random(), 0.5) * sp; stage.sprites.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (opt.up ?? 0), drag: 1.3, g: opt.g ?? 160, life: rnd(0.7, 1) * (opt.life ?? 3), size: rnd(...(opt.size ?? [28, 52])), color: [1, 1, 1, 1], kind: 1, atlas: pick(atlas), spin: rnd(-4, 4) }); }
}

// ---------- gesture reactions ----------
function onEvent(e: GEvent) {
  const W = stage.W, H = stage.H;
  switch (e.type) {
    case 'clap': {
      const now = performance.now(); claps = claps.filter(t => now - t < 1800); claps.push(now);
      stage.shockwave(e.x, e.y, 0.7 + e.k * 0.5); stage.shake = 10 + e.k * 6; stage.ca = 0.6; audio.clap();
      sparks(e.x, e.y, 260, ['#ffd36b', '#fff3c4', '#ffffff', '#ff9a3c'], Math.min(W, H) * 0.55, 1.1, 260, 2.6, 3);
      for (let i = 0; i < 2; i++) stage.glow.emit({ x: e.x, y: e.y, life: 0.25, size: 260, color: [2.5, 2.2, 1.6, 1] });
      ui.hit('clap', claps.length > 1 ? `×${claps.length}` : '');
      if (claps.length >= 3) { toast('CLAP ×3 · SKY SHOTS!', '#ffd36b'); fw.volley(4, 0.22); claps = []; } else toast(claps.length === 2 ? 'CLAP ×2' : 'CLAP', '#ffd36b');
      break;
    }
    case 'snap': {
      fx.pinkT = 1; nightHold = Math.max(nightHold, 0); audio.snap(); stage.shockwave(e.x, e.y, 0.6);
      sparks(e.x, e.y, 140, ['#ff6fae', '#ffd1e6', '#ffffff'], 380, 1, 120, 2.4, 3);
      sprites(e.x, e.y, 34, A.ROSE, 560, { life: 3.2, g: 260, size: [30, 58] });
      sprites(e.x, e.y, 22, A.FLOWER, 480, { life: 3.2, g: 220, size: [26, 48] });
      sprites(e.x, e.y, 40, A.PETAL, 420, { life: 3.4, g: 140, size: [16, 26] });
      roseRain = 6; petalRain = 8; ui.hit('snap'); toast('SNAP', '#ff8ac2');
      break;
    }
    case 'wave': {
      stage.moon.visT = 1; stage.moon.wave = 2.6; audio.sparkle(); ui.hit('wave');
      for (let i = 0; i < 120; i++) { const c = new THREE.Color().setHSL(i / 120, 1, 0.6); stage.glow.emit({ x: e.x + rnd(-60, 60), y: e.y + rnd(-60, 60), vx: rnd(-90, 90), vy: rnd(-160, -40), drag: 1.5, g: 40, life: rnd(1, 1.8), size: rnd(8, 12), color: [c.r * 2.4, c.g * 2.4, c.b * 2.4, 1], kind: 3 }); }
      const b = $('bubble'); b.style.left = `${stage.moon.x - stage.moon.size * 1.25}px`; b.style.top = `${stage.moon.y - stage.moon.size * 0.9}px`; b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 2200);
      toast('HI!', '#9ff3ff');
      break;
    }
    case 'smile': {
      audio.chime(); ui.hit('smile'); stage.moon.visT = 1;
      const f = gest.faceBox; if (f) for (const p of f.top) sparks(p.x, p.y - f.w * 0.1, 14, ['#ffd36b', '#ffffff', '#ffb3cf'], 160, 1.2, -40, 2.2, 3);
      sprites(e.x, e.y - 40, 16, A.PETAL, 260, { life: 3, g: 120, size: [14, 24], up: 120 });
      break;
    }
    case 'heart': {
      audio.chime(); ui.hit('heart'); toast('♥', '#ff6fae'); fx.pinkT = Math.max(fx.pinkT, 0.5);
      const R = Math.max(90, e.r * 1.2);
      for (let i = 0; i < 520; i++) {
        const t = (i / 520) * Math.PI * 2, hx = 16 * Math.pow(Math.sin(t), 3), hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        const tx = e.x + (hx / 16) * R, ty = e.y + (hy / 16) * R - R * 0.1;
        stage.glow.emit({ x: e.x, y: e.y, tx, ty, life: 3.2, size: rnd(9, 14), color: [...hex(pick(['#ff4f9a', '#ff8ac2', '#ffd1e6']), 2.6), 1], kind: 2, spin: Math.random(), delay: rnd(0, 0.12) });
      }
      for (let i = 0; i < 18; i++) stage.sprites.emit({ x: e.x + rnd(-R, R), y: e.y + rnd(-R * 0.5, R * 0.5), vx: rnd(-30, 30), vy: rnd(-160, -70), drag: 0.6, g: -20, life: rnd(2.2, 3.4), size: rnd(26, 46), color: [1, 1, 1, 1], kind: 1, atlas: A.HEART, spin: rnd(-1, 1) });
      break;
    }
    case 'twist': {
      if (ch.k >= 1 || ch.beam > 0) break;
      ch.k = Math.min(1, ch.k + 0.34); ch.twists++; audio.zap(); audio.whoosh(ch.k);
      stage.shockwave(e.x, e.y, 0.35 + ch.k * 0.4); stage.ca = Math.max(stage.ca, 0.4 + ch.k * 0.5); stage.shake = 6 + ch.k * 10;
      sparks(e.x, e.y, 90 + ch.k * 120, ch.k > 0.66 ? ['#ffd36b', '#fff3c4', '#ffffff'] : ['#9ff3ff', '#ffffff', '#5fe1ff'], 260 + ch.k * 240, 0.7, 0, 2.8, 3);
      ui.hit('charge', `${Math.round(ch.k * 100)}%`);
      break;
    }
    case 'release': {
      if (ch.k >= 0.99 && ch.beam <= 0) { ch.x = e.x; ch.y = e.y; blast(); }
      break;
    }
    case 'miss': {
      ui.hit('miss'); toast('I miss you', '#ffd1e6'); audio.chime(); fx.pinkT = Math.max(fx.pinkT, 0.7); stage.moon.visT = 1; stage.moon.smileT = 1;
      fx.nightT = 1; nightHold = 20;
      fw.launch(W / 2, H * 0.42, { text: MSG2, textCol: ['#ff4f9a', '#ffd1e6', '#ffffff', '#ff8ac2'], dur: 1.15, pal: ['#ff4f9a', '#ffd1e6', '#fff'] });
      setTimeout(() => { for (let i = 0; i < 30; i++) stage.sprites.emit({ x: rnd(0, W), y: H + 20, vx: rnd(-20, 20), vy: rnd(-260, -140), drag: 0.3, g: -10, life: rnd(4, 6), size: rnd(24, 44), color: [1, 1, 1, 1], kind: 1, atlas: A.HEART, spin: rnd(-1, 1) }); fw.volley(4, 0.35, 0.08, 0.22); }, 1300);
      break;
    }
  }
}

function blast() {
  const W = stage.W, H = stage.H, x = ch.x, y = ch.y;
  ch.k = 0; ch.full = 0; ch.beam = 1; ch.hinted = false; ch.twists = 0; ch.bx = x; ch.by = y; audio.humStop(); audio.beam(); audio.boom(true);
  stage.flash = 0.42; stage.ca = 1.4; stage.shake = 28; stage.shockwave(x, y, 1.6); setTimeout(() => stage.shockwave(x, y, 1.0), 180);
  toast('HAAAA!', '#9ff3ff'); ui.hit('charge');
  sparks(x, y, 700, ['#ffffff', '#9ff3ff', '#5fe1ff', '#3d7bff'], Math.max(W, H) * 0.7, 1.4, 60, 3, 0);
  sprites(x, y, 110, [...A.FLOWER, ...A.PETAL, ...A.ROSE], Math.max(W, H) * 0.55, { life: 5, g: 240, size: [22, 52], up: 160 });
  // flower spiral: golden-angle (phyllotaxis) bloom expanding from the blast
  for (let i = 0; i < 120; i++) {
    const a = i * 2.39996, r = Math.sqrt(i / 120), sp = Math.max(W, H) * 0.62 * r + 60;
    stage.sprites.emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 1.6, g: 30, life: 4.2 + r, size: 26 + 26 * (1 - r), color: [1, 1, 1, 1], kind: 1, atlas: A.FLOWER[i % A.FLOWER.length], spin: (i % 2 ? 1 : -1) * 0.8, delay: r * 0.35 });
  }
  fx.nightT = 1; nightHold = 32;
  [0.2, 0.8, 0.5, 0.33, 0.67, 0.12, 0.88].forEach((f, i) => setTimeout(() => fw.launch(W * f, H * rnd(0.12, 0.32)), 600 + i * 320));
  setTimeout(() => { fw.fountain(W * 0.05, 7); fw.fountain(W * 0.95, 7); fw.fountain(W * 0.28, 5, ['#9ff3ff', '#ffffff', '#5fe1ff']); fw.fountain(W * 0.72, 5, ['#ff8ac2', '#ffffff', '#ffd1e6']); }, 400);
  setTimeout(() => fw.launch(W / 2, H * 0.2, { text: MSG1, dur: 1.25 }), 3000);
  setTimeout(() => fw.volley(5, 0.5, 0.34, 0.5), 5200);
}

// ---------- charge (two hands facing, moving in circles) ----------
function updateCharge(dt: number, now: number) {
  let c: { x: number; y: number } | null = null, sep = 0;
  if (gest.fist) { c = gest.fist; sep = gest.fist.size * 2.8; }
  else if (gest.pair) { c = gest.pair; sep = gest.pair.sep; }
  else if (mouse.down && demo) { c = mouse; sep = 220; }
  if (c) {
    if (ch.vis < 0.05) { ch.x = c.x; ch.y = c.y; }
    ch.x += (c.x - ch.x) * 0.45; ch.y += (c.y - ch.y) * 0.45; ch.vis += (1 - ch.vis) * 0.12;
    ch.r += (clamp(sep * 0.3, 26, Math.min(stage.W, stage.H) * 0.15) * (0.45 + ch.k * 0.8) - ch.r) * 0.2;
    ch.hist.push({ x: c.x, y: c.y, t: now }); while (ch.hist.length && now - ch.hist[0].t > 1200) ch.hist.shift();
    let mx = 0, my = 0; for (const h of ch.hist) { mx += h.x; my += h.y; } mx /= ch.hist.length; my /= ch.hist.length;
    const rad = Math.hypot(c.x - mx, c.y - my), a = Math.atan2(c.y - my, c.x - mx);
    let gain = 0; if (ch.ang !== null && rad > Math.min(stage.W, stage.H) * 0.018) { let d = a - ch.ang; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; gain = Math.min(Math.abs(d), 0.6); }
    ch.ang = a;
    if (ch.k < 1) { ch.k = clamp(ch.k + (gain / (Math.PI * 2)) * 0.32 + dt * 0.07, 0, 1); if (ch.k > 0.02) audio.humStart(); }
    if (!ch.hinted && ch.k > 0.04 && ch.k < 0.5) { ch.hinted = true; toast(gest.fist ? 'Twist your fist ⟲⟳' : 'Move your hands in circles ↻', '#9ff3ff'); }
    ch.sepHist.push({ t: now, s: sep }); while (ch.sepHist.length && now - ch.sepHist[0].t > 320) ch.sepHist.shift();
    if (ch.k >= 1) {
      if (!ch.full) { ch.full = now; toast(gest.fist ? 'FULL POWER — OPEN YOUR HAND!' : 'FULL POWER — PUSH!', '#ffd36b'); audio.boom(); stage.shockwave(ch.x, ch.y, 0.5); }
      const s0 = ch.sepHist[0]?.s ?? sep, pushed = sep > s0 * 1.35;
      if (pushed || now - ch.full > 1600) blast();
    }
  } else {
    ch.ang = null; ch.hist = []; ch.vis += (0 - ch.vis) * 0.06;
    if (ch.k >= 1 && ch.full) blast(); else ch.k = Math.max(0, ch.k - dt * 0.05);
  }
  if (ch.k < 0.01 && !c) audio.humStop(); else audio.humSet(ch.k);
  // visuals
  stage.setBall(ch.x, ch.y, ch.r, ch.k > 0.01 ? ch.vis * (0.35 + ch.k * 0.65) : 0, ch.k);
  const bolts: number[][] = [];
  if (ch.k > 0.04 && ch.vis > 0.3) {
    const tips: Pt[] = []; for (const h of tracker.freshHands()) for (const t of [4, 8, 12, 16, 20]) tips.push(h.pts[t]);
    const nb = Math.floor(1 + ch.k * 5);
    for (let b = 0; b < nb; b++) {
      if (Math.random() < 0.35) continue;
      let tx: number, ty: number;
      if (tips.length && Math.random() < 0.75) { const t = pick(tips); tx = t.x; ty = t.y; } else { const a = rnd(0, Math.PI * 2), d = ch.r * rnd(1.4, 3.2); tx = ch.x + Math.cos(a) * d; ty = ch.y + Math.sin(a) * d; }
      let px = ch.x, py = ch.y; const n = 7;
      for (let i = 1; i <= n; i++) { const t = i / n, j = i < n ? ch.r * 0.35 : 0; const nx = ch.x + (tx - ch.x) * t + rnd(-j, j), ny = ch.y + (ty - ch.y) * t + rnd(-j, j); bolts.push([px, py, nx, ny]); px = nx; py = ny; }
    }
    if (Math.random() < ch.k * 0.5) audio.zap();
    // energy streams spiralling in
    const n = Math.floor(2 + ch.k * 9);
    for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), d = rnd(1.8, 4.5) * ch.r; const px = ch.x + Math.cos(a) * d, py = ch.y + Math.sin(a) * d; stage.glow.emit({ x: px, y: py, vx: (ch.x - px) * 2.6 + Math.cos(a + 1.57) * ch.r * 2, vy: (ch.y - py) * 2.6 + Math.sin(a + 1.57) * ch.r * 2, drag: 2.5, life: 0.42, size: rnd(6, 11), color: [...hex(ch.k > 0.7 ? pick(['#ffd36b', '#fff3c4']) : pick(['#9ff3ff', '#ffffff']), 2.4), 1] }); }
    stage.shake = Math.max(stage.shake, ch.k * 6);
  }
  stage.setBolts(bolts);
  // beam after release
  if (ch.beam > 0) { ch.beam = Math.max(0, ch.beam - dt * 0.9); stage.setBeam(ch.bx, ch.by, Math.min(stage.W, stage.H) * 0.3 * ch.beam, Math.pow(ch.beam, 0.6)); } else stage.setBeam(0, 0, 0, 0);
  fx.aura = Math.max(ch.k > 0.02 ? 0.25 + ch.k * 0.6 : 0, ch.beam * 0.6);
  fx.auraCol.setRGB(...(ch.k > 0.7 ? [1.0, 0.82, 0.35] : [0.35, 0.85, 1.0]) as [number, number, number]);
}

// ---------- continuous face effects ----------
function updateFace(dt: number) {
  const s = Math.max(gest.smile, forceSmile > 0 ? 1 : 0);
  stage.moon.smileT = Math.max(s, stage.moon.smileT * 0.98);
  if (s > 0.5) stage.moon.visT = 1;
  crown += ((s > 0.45 ? 1 : 0) - crown) * Math.min(1, dt * (s > 0.45 ? 3 : 1.2));
  fx.warm += (s * 0.8 - fx.warm) * 0.08;
  stage.face.begin();
  const f = gest.faceBox;
  if (f && crown > 0.01) {
    f.top.forEach((p, i) => {
      const k = clamp(crown * 1.6 - Math.abs(i - 5) * 0.08, 0, 1), pop = k * (1 + 0.15 * Math.sin(stage.time * 3 + i));
      const nx = p.x - f.cx, up = f.w * 0.07;
      stage.face.add(p.x + nx * 0.08, p.y - up, f.w * (i % 2 ? 0.2 : 0.26) * pop, i % 3 === 0 ? A.ROSE[i % 2] : A.FLOWER[(i * 3) % A.FLOWER.length], k, (i - 5) * 0.18);
    });
    for (const c of f.cheeks) stage.face.add(c.x, c.y, f.w * 0.42, -1, s * 0.9);
    if (s > 0.5 && Math.random() < dt * 6) { const p = pick(f.top); stage.glow.emit({ x: p.x + rnd(-20, 20), y: p.y - f.w * 0.1, vx: rnd(-20, 20), vy: rnd(-60, -20), drag: 1, life: 1.2, size: rnd(7, 11), color: [...hex(pick(['#ffd36b', '#ffffff', '#ffb3cf']), 2.4), 1], kind: 3 }); }
    if (s > 0.6 && Math.random() < dt * 2) stage.sprites.emit({ x: f.cx + rnd(-f.w * 0.6, f.w * 0.6), y: f.top[5].y - f.w * 0.2, vx: rnd(-20, 20), vy: rnd(10, 40), drag: 0.5, g: 30, life: 3, size: rnd(14, 22), color: [1, 1, 1, 1], kind: 1, atlas: pick(A.PETAL), spin: rnd(-2, 2) });
  }
  if (forceSmile > 0) forceSmile -= dt;
}

// ---------- light painting ----------
function updateDraw(dt: number) {
  const p = gest.draw ?? (demo && keys.has('KeyP') ? mouse : null);
  if (p) {
    hue = (hue + dt * 0.25) % 1;
    const jump = lastDraw ? dist(lastDraw, p) > Math.min(stage.W, stage.H) * 0.25 : false;
    const from = !lastDraw || jump ? p : lastDraw, steps = Math.max(1, Math.ceil(dist(from, p) / 4));
    for (let i = 0; i < steps; i++) {
      const t = i / steps, x = from.x + (p.x - from.x) * t, y = from.y + (p.y - from.y) * t, c = new THREE.Color().setHSL((hue + t * 0.01) % 1, 1, 0.62);
      stage.glow.emit({ x, y, vx: rnd(-6, 6), vy: rnd(-6, 6), drag: 3, life: rnd(2.0, 2.6), size: rnd(12, 17), color: [c.r * 2.4, c.g * 2.4, c.b * 2.4, 1], kind: 0 });
      if (i % 3 === 0) stage.glow.emit({ x, y, life: 1.2, size: 7, color: [2.8, 2.8, 2.8, 1], kind: 0 });
      if (Math.random() < 0.08) stage.glow.emit({ x, y, vx: rnd(-60, 60), vy: rnd(-60, 20), drag: 1.5, g: 80, life: 0.8, size: 7, color: [3, 3, 3, 1], kind: 3 });
    }
    lastDraw = { x: p.x, y: p.y, z: 0 }; ui.on('draw', true);
  } else { lastDraw = null; ui.on('draw', false); }
}

// ---------- ambient ----------
function updateAmbient(dt: number) {
  const W = stage.W, H = stage.H;
  if (nightHold > 0) { nightHold -= dt; if (nightHold <= 0) fx.nightT = 0; if (Math.random() < dt * 0.35) fw.launch(W * rnd(0.08, 0.92), H * rnd(0.34, 0.52)); }
  fx.night += (fx.nightT - fx.night) * Math.min(1, dt * 1.2);
  if (fx.pinkT > 0) fx.pinkT = Math.max(0, fx.pinkT - dt * 0.12);
  fx.pink += (Math.min(1, fx.pinkT * 1.6) - fx.pink) * Math.min(1, dt * 3);
  if (roseRain > 0) { roseRain -= dt; if (Math.random() < dt * 14) stage.sprites.emit({ x: rnd(0, W), y: -40, vx: rnd(-30, 30), vy: rnd(60, 160), drag: 0.2, g: 40, life: 7, size: rnd(30, 56), color: [1, 1, 1, 1], kind: 1, atlas: pick(A.ROSE), spin: rnd(-1.5, 1.5) }); }
  if (petalRain > 0) { petalRain -= dt; if (Math.random() < dt * 22) stage.sprites.emit({ x: rnd(0, W), y: -20, vx: rnd(-50, 50), vy: rnd(40, 110), drag: 0.3, g: 25, life: 8, size: rnd(14, 24), color: [1, 1, 1, 1], kind: 1, atlas: pick(A.PETAL), spin: rnd(-3, 3) }); }
  if (stage.moon.visT > 0 && fx.night < 0.1 && gest.smile < 0.3 && stage.moon.wave <= 0 && forceSmile <= 0) stage.moon.visT = Math.max(0, stage.moon.visT - dt * 0.15);
  if (fx.night > 0.5) stage.moon.visT = 1;
  stage.moon.smileT = Math.max(stage.moon.smileT - dt * 0.2, gest.smile);
}

// ---------- lighting look: rim light, heat haze, light shafts, lens streak, bokeh ----------
let fireflyT = 0;
function updateLook(dt: number) {
  const W = stage.W, H = stage.H, lerpK = Math.min(1, dt * 5);
  const charging = ch.k > 0.02 && ch.vis > 0.3;
  // rim light colour + strength follow whatever is happening
  let rim = fx.night * 0.35, rc: [number, number, number] = [0.55, 0.7, 1.0];
  if (fx.pink > 0.05) { rim = Math.max(rim, fx.pink * 0.9); rc = [1.0, 0.35, 0.65]; }
  if (charging) { rim = Math.max(rim, 0.35 + ch.k * 0.9); rc = ch.k > 0.7 ? [1.0, 0.78, 0.35] : [0.35, 0.85, 1.0]; }
  if (ch.beam > 0) { rim = Math.max(rim, ch.beam * 1.0); rc = [0.6, 0.9, 1.0]; }
  stage.rim += (rim - stage.rim) * lerpK; stage.rimCol.lerp(new THREE.Color(...rc), lerpK);
  // heat haze around the ball
  if (charging) stage.haze.set(ch.x / W, 1 - ch.y / H, (ch.r * 3.2) / H, ch.k); else stage.haze.w *= 0.9;
  // light source for shafts + streak
  let rays = 0, streak = 0;
  if (ch.beam > 0) { stage.lightPos.set(ch.bx / W, 1 - ch.by / H); rays = ch.beam * 0.7; streak = ch.beam * 0.6; }
  else if (charging) { stage.lightPos.set(ch.x / W, 1 - ch.y / H); rays = 0.25 + ch.k * 0.6; streak = 0.3 + ch.k * 0.9; }
  else if (stage.moon.vis > 0.2) { stage.lightPos.set(stage.moon.x / W, 1 - stage.moon.y / H); rays = 0.12 * stage.moon.vis; }
  stage.rays += (rays - stage.rays) * lerpK; stage.streak += (streak - stage.streak) * lerpK;
  // floating bokeh fireflies once the sky is out (depth + romance)
  if (stage.bgOff > 0.5 || fx.night > 0.3) {
    fireflyT += dt;
    if (fireflyT > 0.18) { fireflyT = 0;
      const warm = Math.random() < 0.6, near = Math.random() < 0.25;
      stage.glow.emit({ x: rnd(0, W), y: rnd(H * 0.2, H * 1.05), vx: rnd(-12, 12), vy: rnd(-26, -6), drag: 0, life: rnd(6, 10), size: near ? rnd(46, 80) : rnd(10, 22), color: [...hex(warm ? pick(['#ffd9a0', '#ffc27a']) : pick(['#ffb3d9', '#b3d1ff']), near ? 0.55 : 1.4), near ? 0.22 : 0.8], kind: 3 });
    }
  }
}

// ---------- debug skeleton ----------
const dbg = $('dbg') as HTMLCanvasElement, dg = dbg.getContext('2d')!;
let showDbg = false;
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
function drawDebug() {
  const W = stage.W, H = stage.H, d = Math.min(devicePixelRatio || 1, 2);
  if (dbg.width !== W * d) { dbg.width = W * d; dbg.height = H * d; }
  dg.setTransform(d, 0, 0, d, 0, 0); dg.clearRect(0, 0, W, H); if (!showDbg) return;
  dg.lineWidth = 2;
  for (const h of tracker.freshHands()) { dg.strokeStyle = 'rgba(95,225,255,.9)'; for (const [a, b] of BONES) { dg.beginPath(); dg.moveTo(h.pts[a].x, h.pts[a].y); dg.lineTo(h.pts[b].x, h.pts[b].y); dg.stroke(); } dg.fillStyle = '#fff'; for (const p of h.pts) { dg.beginPath(); dg.arc(p.x, p.y, 3, 0, 7); dg.fill(); } }
  const f = tracker.freshFace(); if (f) { dg.fillStyle = 'rgba(255,111,174,.7)'; for (let i = 0; i < f.pts.length; i += 3) { const p = f.pts[i]; dg.fillRect(p.x - 1, p.y - 1, 2, 2); } }
  dg.font = '600 12px Inter'; dg.fillStyle = '#fff'; dg.fillText(`smile ${gest.smile.toFixed(2)}  raw ${gest.smileRaw.toFixed(3)}  charge ${ch.k.toFixed(2)}`, 20, H - 24);
}

// ---------- input ----------
const keys = new Set<string>();
addEventListener('keydown', e => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  keys.add(e.code); const m = mouse.down || demo ? mouse : { x: stage.W / 2, y: stage.H / 2 };
  if (e.code === 'KeyH') document.body.classList.toggle('clean');
  else if (e.code === 'KeyD') showDbg = !showDbg;
  else if (e.code === 'KeyB') toggleBg();
  else if (e.code === 'KeyF') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); }
  else if (e.code === 'KeyR') reset();
  else if (!started) return;
  else if (e.code === 'Space') { e.preventDefault(); if (ch.k < 1) { ch.k = 1; ch.vis = 1; ch.x = m.x || stage.W / 2; ch.y = m.y || stage.H / 2; ch.r = 60; ch.full = performance.now() - 1500; } }
  else if (e.code === 'KeyC') onEvent({ type: 'clap', x: m.x, y: m.y, k: 1, audio: false });
  else if (e.code === 'KeyS') onEvent({ type: 'snap', x: m.x, y: m.y, audio: false });
  else if (e.code === 'KeyW') onEvent({ type: 'wave', x: m.x, y: m.y });
  else if (e.code === 'KeyM') { forceSmile = 3; onEvent({ type: 'smile', x: m.x, y: m.y }); }
  else if (e.code === 'KeyJ') onEvent({ type: 'heart', x: m.x, y: m.y, r: 90 });
  else if (e.code === 'KeyI') onEvent({ type: 'miss', x: m.x, y: m.y });
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
addEventListener('pointerdown', e => { if ((e.target as HTMLElement).closest('button,input,summary,#intro')) return; mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY; audio.ensure(); });
addEventListener('pointerup', () => { mouse.down = false; });

function reset() { stage.glow.clear(); stage.sprites.clear(); fw.shells = []; fw.fountains = []; Object.assign(fx, { nightT: 0, pinkT: 0 }); nightHold = 0; roseRain = petalRain = 0; ch.k = 0; ch.full = 0; ch.beam = 0; audio.humStop(); }

// ---------- boot ----------
async function start(cam: boolean) {
  audio.ensure(); demo = !cam; started = true;
  MSG1 = ($('m1') as HTMLInputElement).value.trim() || MSG1; MSG2 = ($('m2') as HTMLInputElement).value.trim() || MSG2;
  $('intro').classList.add('hide');
  if (cam) {
    try { await tracker.start(); } catch { demo = true; toast('Camera blocked — mouse & keys mode', '#ffd36b'); }
    await audio.startMic(); gest.micOn = audio.micOn;
  }
  ui.setDemo(demo);
  try { await document.fonts.load('700 80px Fredoka'); } catch {}
}
$('startBtn').onclick = () => start(true);
$('demoBtn').onclick = () => start(false);
$('dbgBtn').onclick = () => { showDbg = !showDbg; };
$('bgBtn').onclick = () => toggleBg();
function toggleBg() { stage.bgOffT = stage.bgOffT > 0.5 ? 0 : 1; tracker.bgRemove = stage.bgOffT > 0.5; $('bgBtn').textContent = stage.bgOffT > 0.5 ? 'Background: removed' : 'Background: room'; }
$('hideBtn').onclick = () => document.body.classList.toggle('clean');
$('recBtn').onclick = () => rec.toggle(stage, ($('rec4k') as HTMLInputElement).checked);

let last = performance.now(), fpsT = 0, fpsN = 0;
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  fw.W = stage.W; fw.H = stage.H;
  if (started) {
    const onset = audio.poll();
    gest.update(tracker.freshHands(), tracker.freshFace(), onset, now, stage.W, stage.H);
    for (const e of gest.events) onEvent(e);
    updateCharge(dt, now); updateFace(dt); updateDraw(dt); updateAmbient(dt); updateLook(dt);
    const pw = $('power'); if (ch.k > 0.02 && ch.vis > 0.3 && ch.beam <= 0) { pw.style.opacity = '1'; pw.style.transform = `translate(${ch.x}px, ${ch.y - ch.r * 2.2 - 30}px) translate(-50%, -50%) scale(${1 + ch.k * 0.25})`; pw.textContent = `POWER ${Math.floor(ch.k * 9001).toLocaleString()}${ch.k >= 1 ? '!!' : ''}`; pw.classList.toggle('max', ch.k >= 1); } else pw.style.opacity = '0';
    ui.meter('charge', ch.k); ui.meter('smile', Math.max(gest.smile, forceSmile > 0 ? 1 : 0)); ui.on('charge', ch.k > 0.02);
  }
  fw.update(dt);
  stage.render(dt, fx);
  drawDebug();
  fpsN++; fpsT += dt; if (fpsT > 0.5) { ui.status(tracker, audio, fpsN / fpsT); fpsN = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// test / automation hook
(window as any).__eb = { tracker, gest, stage, ch, fx, onEvent, blast, start, get started() { return started; } };
