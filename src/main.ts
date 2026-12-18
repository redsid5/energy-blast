import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import './style.css';
import * as THREE from 'three';
import { Tracker, dist, type Pt } from './input/tracker';
import { Audio } from './audio/audio';
import { Gestures, type GEvent, openCount, palm, size as handSize } from './gestures/engine';
import { Stage } from './fx/stage';
import { Fireworks } from './fx/fireworks';
import { hex } from './fx/particles';
import { A } from './fx/atlas';
import { heartXY } from './fx/heart';
import { UI } from './ui/ui';
import { Recorder } from './ui/recorder';

const $ = (id: string) => document.getElementById(id)!;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const qs = new URLSearchParams(location.search);
let MSG1 = qs.get('msg') || 'I like you, idiot';
let MSG2 = qs.get('reply') || 'Love you too';
{ const forWho = (qs.get('for') || '').trim().slice(0, 40); const el = document.getElementById('forName')!; el.textContent = `made for ${forWho || 'my crush'}`; el.hidden = false; if (forWho) document.title = `Energy Blast · for ${forWho}`; }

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
// ---------- the director: one moment at a time ----------
// Big moments (the blast, "I miss you", the heart finale, the rose, the lily) own the screen
// while they play. Small reactions (clap, snap, wave, smile) only play when the stage is free,
// and never closer together than SMALL_GAP, so every effect is seen on its own.
const moment = { name: '', until: 0 };
const SMALL_GAP = 900;
let lastSmall = -Infinity;
function stageBusy() { return performance.now() < moment.until || finaleT > 0 || rose.on || lily.on || hm.active || ch.beam > 0; }
function claim(name: string, secs: number) { moment.name = name; moment.until = performance.now() + secs * 1000; }
function smallAllowed() {
  const now = performance.now();
  if (stageBusy() || ch.k > 0.15 || now - lastSmall < SMALL_GAP) return false;
  lastSmall = now; return true;
}

function onEvent(e: GEvent) {
  const W = stage.W, H = stage.H;
  if ((e.type === 'clap' || e.type === 'snap' || e.type === 'wave' || e.type === 'smile') && !smallAllowed()) return;
  if (e.type === 'miss' && stageBusy()) return;
  if (e.type === 'twist' && (finaleT > 0 || rose.on || lily.on || hm.active || performance.now() < moment.until)) return;
  switch (e.type) {
    case 'clap': {
      const now = performance.now(); claps = claps.filter(t => now - t < 1800); claps.push(now);
      stage.shockwave(e.x, e.y, 0.7 + e.k * 0.5); stage.shake = 10 + e.k * 6; stage.ca = 0.6; audio.clap();
      sparks(e.x, e.y, 90, ['#ffd36b', '#fff3c4', '#ffffff', '#ff9a3c'], Math.min(W, H) * 0.4, 1.1, 200, 2.3, 3);
      stage.glow.emit({ x: e.x, y: e.y, life: 0.3, size: 220, color: [1.8, 1.5, 1.1, 1] });
      fluidBurst(e.x, e.y, 900 + e.k * 600, [0.1, 0.13, 0.08]);
      ui.hit('clap', claps.length > 1 ? `×${claps.length}` : '');
      if (claps.length >= 3) { toast('CLAP ×3 · SKY SHOTS!', '#ffd36b'); claim('volley', 3); fw.volley(3, 0.3); claps = []; } else toast(claps.length === 2 ? 'CLAP ×2' : 'CLAP', '#ffd36b');
      break;
    }
    case 'snap': {
      fx.pinkT = 1; nightHold = Math.max(nightHold, 0); audio.snap(); stage.shockwave(e.x, e.y, 0.6);
      sparks(e.x, e.y, 90, ['#ff6fae', '#ffd1e6', '#ffffff'], 320, 1.1, 100, 2.2, 3);
      sprites(e.x, e.y, 10, A.ROSE, 420, { life: 3.2, g: 200, size: [30, 54] });
      sprites(e.x, e.y, 16, A.PETAL, 340, { life: 3.6, g: 110, size: [16, 24] });
      roseRain = 2.5; petalRain = 0; ui.hit('snap'); toast('SNAP', '#ff8ac2');
      fluidBurst(e.x, e.y, 700, [0.92, 0.95, 0.88]);
      break;
    }
    case 'wave': {
      audio.sparkle(); ui.hit('wave');
      // wave = sky rockets launched from your hand
      for (let i = 0; i < 2; i++) setTimeout(() => fw.launchFrom(e.x + rnd(-40, 40), e.y, stage.W * rnd(0.15, 0.85), stage.H * rnd(0.1, 0.3)), i * 220);
      for (let i = 0; i < 60; i++) { const c = new THREE.Color().setHSL(i / 60, 1, 0.6); stage.glow.emit({ x: e.x + rnd(-60, 60), y: e.y + rnd(-60, 60), vx: rnd(-90, 90), vy: rnd(-160, -40), drag: 1.5, g: 40, life: rnd(1, 1.8), size: rnd(8, 12), color: [c.r * 2.4, c.g * 2.4, c.b * 2.4, 1], kind: 3 }); }
      toast('HI!', '#9ff3ff');
      break;
    }
    case 'smile': {
      audio.chime(); ui.hit('smile');
      const f = gest.faceBox; if (f) for (const p of f.top) sparks(p.x, p.y - f.w * 0.1, 14, ['#ffd36b', '#ffffff', '#ffb3cf'], 160, 1.2, -40, 2.2, 3);
      sprites(e.x, e.y - 40, 16, A.PETAL, 260, { life: 3, g: 120, size: [14, 24], up: 120 });
      break;
    }
    case 'heart': {
      audio.chime(); ui.hit('heart'); toast('♥', '#ff6fae'); fx.pinkT = Math.max(fx.pinkT, 0.5);
      const R = Math.max(90, e.r * 1.2);
      for (let i = 0; i < 360; i++) {
        const t = (i / 360) * Math.PI * 2, hx = 16 * Math.pow(Math.sin(t), 3), hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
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
      if (ch.k >= 0.85 && ch.beam <= 0) { ch.x = e.x; ch.y = e.y; blast(); }
      break;
    }
    case 'miss': {
      claim('miss', 7); ui.hit('miss'); toast('I miss you', '#ffd1e6'); audio.chime(); fx.pinkT = Math.max(fx.pinkT, 0.7);
      fx.nightT = 1; nightHold = 20;
      fw.launch(W / 2, H * 0.42, { text: MSG2, textCol: ['#ff4f9a', '#ffd1e6', '#ffffff', '#ff8ac2'], dur: 1.15, pal: ['#ff4f9a', '#ffd1e6', '#fff'] });
      setTimeout(() => { for (let i = 0; i < 16; i++) stage.sprites.emit({ x: rnd(0, W), y: H + 20, vx: rnd(-20, 20), vy: rnd(-260, -140), drag: 0.3, g: -10, life: rnd(4, 6), size: rnd(24, 44), color: [1, 1, 1, 1], kind: 1, atlas: A.HEART, spin: rnd(-1, 1) }); fw.volley(2, 0.45, 0.08, 0.22); }, 1300);
      break;
    }
  }
}

function blast() {
  const W = stage.W, H = stage.H, x = ch.x, y = ch.y;
  claim('blast', 8.5);
  ch.k = 0; ch.full = 0; ch.beam = 1; ch.hinted = false; ch.twists = 0; ch.bx = x; ch.by = y; audio.humStop(); audio.beam(); audio.boom(true);
  stage.flash = 0.3; stage.ca = 1.0; stage.shake = 22; stage.shockwave(x, y, 1.6); setTimeout(() => stage.shockwave(x, y, 1.0), 180);
  toast('HAAAA!', '#9ff3ff'); ui.hit('charge');
  fluidBurst(x, y, 2400, [0.52, 0.55, 0.6, 0.5]);
  sparks(x, y, 220, ['#ffffff', '#9ff3ff', '#5fe1ff', '#3d7bff'], Math.max(W, H) * 0.55, 1.4, 60, 1.8, 0);
  // flower spiral: golden-angle (phyllotaxis) bloom expanding from the blast
  for (let i = 0; i < 120; i++) {
    const a = i * 2.39996, r = Math.sqrt(i / 120), sp = Math.max(W, H) * 0.62 * r + 60;
    stage.sprites.emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 1.6, g: 30, life: 4.2 + r, size: 26 + 26 * (1 - r), color: [1, 1, 1, 1], kind: 1, atlas: A.FLOWER[i % A.FLOWER.length], spin: (i % 2 ? 1 : -1) * 0.8, delay: r * 0.35 });
  }
  fx.nightT = 1; nightHold = 12;
  // then, one after another: two rockets, the message, one closing volley
  [0.25, 0.75].forEach((f, i) => setTimeout(() => fw.launch(W * f, H * rnd(0.14, 0.28)), 1200 + i * 700));
  setTimeout(() => fw.launch(W / 2, H * 0.2, { text: MSG1, dur: 1.25 }), 3000);
  setTimeout(() => fw.volley(3, 0.6, 0.34, 0.5), 6000);
}

// ---------- charge (two hands facing, moving in circles) ----------
function updateCharge(dt: number, now: number) {
  let c: { x: number; y: number } | null = null, sep = 0;
  const owned = finaleT > 0 || rose.on || lily.on || hm.active || (performance.now() < moment.until && ch.beam <= 0);
  if (owned) { /* another moment is playing */ }
  else if (gest.fist) { c = gest.fist; sep = gest.fist.size * 2.8; }
  else if (gest.pair) { c = gest.pair; sep = gest.pair.sep; }
  else if (mouse.down && (demo || tour.on)) { c = mouse; sep = 220; }
  if (c) {
    if (ch.vis < 0.05) { ch.x = c.x; ch.y = c.y; }
    ch.x += (c.x - ch.x) * 0.45; ch.y += (c.y - ch.y) * 0.45; ch.vis += (1 - ch.vis) * 0.12;
    ch.r += (clamp(sep * 0.3, 26, Math.min(stage.W, stage.H) * 0.15) * (0.45 + ch.k * 0.8) - ch.r) * 0.2;
    ch.hist.push({ x: c.x, y: c.y, t: now }); while (ch.hist.length && now - ch.hist[0].t > 1200) ch.hist.shift();
    let mx = 0, my = 0; for (const h of ch.hist) { mx += h.x; my += h.y; } mx /= ch.hist.length; my /= ch.hist.length;
    const rad = Math.hypot(c.x - mx, c.y - my), a = Math.atan2(c.y - my, c.x - mx);
    let gain = 0; if (ch.ang !== null && rad > Math.min(stage.W, stage.H) * 0.018) { let d = a - ch.ang; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; gain = Math.min(Math.abs(d), 0.6); }
    ch.ang = a;
    if (gest.fist) gain = 0; // a fist only charges by twisting
    if (ch.k < 1) { ch.k = clamp(ch.k + (gain / (Math.PI * 2)) * 0.32, 0, 1); if (ch.k > 0.02) audio.humStart(); }
    if (!ch.hinted && ch.k > 0.04 && ch.k < 0.5) { ch.hinted = true; toast(gest.fist ? 'Twist your fist ⟲⟳' : 'Move your hands in circles ↻', '#9ff3ff'); }
    ch.sepHist.push({ t: now, s: sep }); while (ch.sepHist.length && now - ch.sepHist[0].t > 320) ch.sepHist.shift();
    if (ch.k >= 1) {
      if (!ch.full) { ch.full = now; toast(gest.fist ? 'FULL POWER — OPEN YOUR HAND!' : 'FULL POWER — PUSH!', '#ffd36b'); audio.boom(); stage.shockwave(ch.x, ch.y, 0.5); }
      const s0 = ch.sepHist[0]?.s ?? sep, pushed = sep > s0 * 1.35;
      if (!gest.fist && pushed) blast(); // fist fires on 'release' (opening the hand)
    }
  } else {
    ch.ang = null; ch.hist = []; ch.vis += (0 - ch.vis) * 0.06;
    ch.k = Math.max(0, ch.k - dt * (ch.full ? 0.08 : 0.5)); if (ch.k < 0.85) ch.full = 0;
  }
  if (ch.k < 0.01 && !c) audio.humStop(); else audio.humSet(ch.k);
  // visuals
  stage.setBall(ch.x, ch.y, ch.r, ch.k > 0.01 ? ch.vis * (0.35 + ch.k * 0.65) : 0, ch.k);
  const bolts: number[][] = [];
  if (ch.k > 0.04 && ch.vis > 0.3) {
    const tips: Pt[] = []; for (const h of tracker.view) for (const t of [4, 8, 12, 16, 20]) tips.push(h.pts[t]);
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
  fx.aura = ch.beam * 0.2; // no body aura while charging; a brief one only when it fires
  fx.auraCol.setRGB(...(ch.k > 0.7 ? [1.0, 0.82, 0.35] : [0.35, 0.85, 1.0]) as [number, number, number]);
}

// ---------- continuous face effects ----------
function updateFace(dt: number) {
  const s = Math.max(gest.smile, forceSmile > 0 ? 1 : 0);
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
  const p = gest.draw ?? ((demo || tour.on) && keys.has('KeyP') ? mouse : null);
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
  const W = stage.W;
  if (nightHold > 0) { nightHold -= dt; if (nightHold <= 0) fx.nightT = 0; }
  fx.night += (fx.nightT - fx.night) * Math.min(1, dt * 1.2);
  if (fx.pinkT > 0) fx.pinkT = Math.max(0, fx.pinkT - dt * 0.12);
  fx.pink += (Math.min(1, fx.pinkT * 1.6) - fx.pink) * Math.min(1, dt * 3);
  if (roseRain > 0) { roseRain -= dt; if (Math.random() < dt * 14) stage.sprites.emit({ x: rnd(0, W), y: -40, vx: rnd(-30, 30), vy: rnd(60, 160), drag: 0.2, g: 40, life: 7, size: rnd(30, 56), color: [1, 1, 1, 1], kind: 1, atlas: pick(A.ROSE), spin: rnd(-1.5, 1.5) }); }
  if (petalRain > 0) { petalRain -= dt; if (Math.random() < dt * 22) stage.sprites.emit({ x: rnd(0, W), y: -20, vx: rnd(-50, 50), vy: rnd(40, 110), drag: 0.3, g: 25, life: 8, size: rnd(14, 24), color: [1, 1, 1, 1], kind: 1, atlas: pick(A.PETAL), spin: rnd(-3, 3) }); }
}

// ---------- liquid light: every fingertip stirs a GPU fluid simulation ----------
const TIPS = [8]; // index fingertips: two clean ribbons of light that follow your fingers
const tipPrev: (Pt | null)[][] = [[], []];
let stirredAt = 0, fluidHue = 0.55, mousePrev: { x: number; y: number } | null = null;
const hsl = (h: number, l = 0.55): [number, number, number] => { const c = new THREE.Color().setHSL(((h % 1) + 1) % 1, 1, l); return [c.r, c.g, c.b]; };
// push a screen-space movement (px over dt) into the fluid as velocity + glowing dye
function stir(x: number, y: number, vx: number, vy: number, hue: number, k = 1) {
  const W = stage.W, H = stage.H, grid = 128 / Math.min(W, H); // px/s -> fluid grid cells/s
  const c = hsl(hue), g = 0.13 * k;
  stage.fluid.splat(x / W, 1 - y / H, vx * grid * 1.4, -vy * grid * 1.4, [c[0] * g, c[1] * g, c[2] * g]);
  if (started) stirredAt = performance.now();
}
function updateFluid(dt: number) {
  const fl = stage.fluid; if (!fl.enabled) { tipPrev[0] = []; tipPrev[1] = []; mousePrev = null; return; }
  fluidHue += dt * 0.06;
  tracker.view.forEach((h, hi) => {
    const s = handSize(h.pts), min = s * 1.4; // ignore tracking jitter: only real motion stirs
    TIPS.forEach((t, ti) => {
      const p = h.pts[t], q = tipPrev[hi][ti];
      if (q) { const vx = (p.x - q.x) / dt, vy = (p.y - q.y) / dt, sp = Math.hypot(vx, vy); if (sp > min && sp < s * 60) stir(p.x, p.y, vx, vy, fluidHue + hi * 0.33 + ti * 0.04, 1.6 * Math.min(1.6, sp / (s * 6))); }
      tipPrev[hi][ti] = { x: p.x, y: p.y, z: 0 };
    });
  });
  for (let hi = tracker.view.length; hi < 2; hi++) tipPrev[hi] = [];
  ui.on('fluid', performance.now() - stirredAt < 250);
  if (demo && mouse.down) {
    if (mousePrev) { const vx = (mouse.x - mousePrev.x) / dt, vy = (mouse.y - mousePrev.y) / dt; if (Math.hypot(vx, vy) > 40) stir(mouse.x, mouse.y, vx, vy, fluidHue, 1.4); }
    mousePrev = { x: mouse.x, y: mouse.y };
  } else mousePrev = null;
}
// gesture shockwaves through the liquid
function fluidBurst(x: number, y: number, strength: number, hues: number[]) {
  stage.fluid.burst(x / stage.W, 1 - y / stage.H, strength, hues.map(h => hsl(h).map(v => v * 0.5) as [number, number, number]));
}

// ---------- lily bouquet: show your open hand (forearm in view) and you're holding lilies ----------
const lily = { on: false, hold: 0, lost: 0, demo: false, px: 0, py: 0, speed: 0 };
function updateLily(dt: number) {
  const L = stage.lily, hs = tracker.view.map(h => h.pts);
  // an open palm, fingers up, with the wrist well above the bottom edge (so the forearm is in frame)
  let cand = hs.length === 1 ? hs.find(h => { const s = handSize(h); return openCount(h) >= 4 && h[12].y < h[0].y - s * 0.8 && h[0].y < stage.H - s * 1.1; }) : undefined;
  // only a calm, held-up hand counts (so waving or reaching doesn't summon flowers)
  if (cand) { const p = palm(cand), sp = lily.px ? Math.hypot(p.x - lily.px, p.y - lily.py) / Math.max(dt, 1e-3) : 0; lily.px = p.x; lily.py = p.y; lily.speed += (sp - lily.speed) * 0.2; if (lily.speed > handSize(cand) * 1.6 || performance.now() - gest.lastWaveT < 1500 || gest.heart || hm.active) cand = undefined; } else { lily.px = 0; lily.speed = 0; }
  if (!lily.on) {
    if (cand && !stageBusy() && ch.k < 0.1) { lily.hold += dt; if (lily.hold > 0.7) { lily.on = true; lily.lost = 0; L.open = 0; audio.chime(); ui.hit('lily'); } } else lily.hold = 0;
  }
  // follow whichever hand is nearest the bouquet (it keeps holding even if you close your hand around the stems)
  let h: typeof hs[number] | null = null;
  if (lily.on && hs.length) { let best = 1e9; for (const x of hs) { const p = palm(x), d = Math.hypot(p.x - L.gx, p.y - L.gy); if (d < best) { best = d; h = x; } } if (L.vis < 0.05) h = cand ?? hs[0]; }
  if (lily.on && h) {
    const p = palm(h), s = handSize(h), wx = h[0].x, wy = h[0].y;
    const tx = p.x * 0.75 + wx * 0.25, ty = p.y * 0.75 + wy * 0.25;
    let ux = h[9].x - wx, uy = h[9].y - wy; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
    const k = L.vis < 0.05 ? 1 : 0.35;
    L.gx += (tx - L.gx) * k; L.gy += (ty - L.gy) * k; L.ux += (ux - L.ux) * k; L.uy += (uy - L.uy) * k;
    const nl = Math.hypot(L.ux, L.uy) || 1; L.ux /= nl; L.uy /= nl;
    L.scale += (s * 1.6 - L.scale) * (L.vis < 0.05 ? 1 : 0.2);
    L.vis = Math.min(1, L.vis + dt * 2.5); L.open = Math.min(1, L.open + dt / 1.8); lily.lost = 0;
  } else if (lily.demo) {
    L.gx = mouse.x || stage.W * 0.5; L.gy = mouse.y || stage.H * 0.7; L.ux = 0; L.uy = -1; L.scale = Math.min(stage.W, stage.H) * 0.14;
    L.vis = Math.min(1, L.vis + dt * 2.5); L.open = Math.min(1, L.open + dt / 1.8);
  } else if (lily.on) {
    lily.lost += dt; L.vis = Math.max(0, L.vis - dt * 1.5); if (lily.lost > 1.2) { lily.on = false; lily.hold = 0; }
  } else L.vis = Math.max(0, L.vis - dt * 1.5);
  ui.on('lily', L.vis > 0.3);
  // a few sparkles drift off the petal tips
  if (L.vis > 0.5 && L.tips.length && Math.random() < dt * 10) { const t = pick(L.tips); stage.glow.emit({ x: t.x, y: t.y, vx: rnd(-20, 20), vy: rnd(-40, -10), drag: 1, life: rnd(1, 1.8), size: rnd(6, 10), color: [...hex(pick(['#ffd1e6', '#ffffff', '#ffe9a8']), 1.8), 1], kind: 3 }); }
}


// ---------- language of love: hold an OK sign 👌 and a rose made of "I love you" in 60+ languages forms in your fingers ----------
const rose = { on: false, hold: 0, lost: 0, demo: false };
// thumb and index tips touch, the other three fingers stay up
const okSign = (h: Pt[]) => { const s = handSize(h); return dist(h[4], h[8]) < s * 0.38 && openCount(h) >= 3 && dist(h[12], h[0]) > s * 1.25; };
function updateRose(dt: number) {
  const R = stage.rose, hs = tracker.view.map(h => h.pts), W = stage.W, H = stage.H;
  const cand = hs.find(okSign);
  const blocked = gest.heart || hm.active || finaleT > 0 || lily.on || ch.k > 0.1 || ch.beam > 0 || performance.now() < moment.until;
  if (!rose.on) {
    if ((cand && !blocked) || rose.demo) {
      rose.hold += dt;
      if (rose.hold > 0.55 || rose.demo) {
        rose.on = true; rose.lost = 0; R.vis = 1; R.bloom(W, H); audio.chime(); setTimeout(() => audio.sparkle(), 900);
        ui.hit('rose'); toast(`“I love you” in 60+ languages`, '#ff9ccb'); fx.pinkT = Math.max(fx.pinkT, 0.5);
      }
    } else rose.hold = 0;
  }
  if (!rose.on) return;
  // hold the stem where thumb meets index; the rose points the way your fingers point
  const h = cand ?? null;
  if (h) {
    const s = handSize(h), gx = (h[4].x + h[8].x) / 2, gy = (h[4].y + h[8].y) / 2;
    let ux = h[9].x - h[0].x, uy = h[9].y - h[0].y; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
    const k = R.build < 0.05 ? 1 : 0.3;
    R.gx += (gx - R.gx) * k; R.gy += (gy - R.gy) * k; R.ux += (ux - R.ux) * k; R.uy += (uy - R.uy) * k;
    const nl = Math.hypot(R.ux, R.uy) || 1; R.ux /= nl; R.uy /= nl;
    R.scale += (s * 2.6 - R.scale) * (R.build < 0.05 ? 1 : 0.2);
    rose.lost = 0;
  } else if (rose.demo) {
    R.gx = mouse.x || W * 0.5; R.gy = mouse.y || H * 0.72; R.ux = 0; R.uy = -1; R.scale = Math.min(W, H) * 0.3;
  } else {
    rose.lost += dt;
    if (rose.lost > 0.6) { rose.on = false; rose.hold = 0; R.release(); audio.sparkle(); }
  }
  if (rose.on) R.open = Math.min(1, R.open + dt / 2.6);
  ui.on('rose', rose.on);
  // a few sparkles lift off the outer petals
  if (rose.on && R.build > 1.5 && R.tips.length && Math.random() < dt * 8) { const t = pick(R.tips); stage.glow.emit({ x: t.x, y: t.y, vx: rnd(-20, 20), vy: rnd(-50, -15), drag: 1, life: rnd(1, 1.8), size: rnd(6, 10), color: [...hex(pick(['#ffb3d1', '#ffffff', '#ff6fae']), 1.8), 1], kind: 3 }); }
}


// ---------- heart moment: hold heart hands -> it beats, fills with stars, then the finale ----------
const hm = { active: false, hold: 0, beats: 0, nextBeat: 0, lost: 0 };
function updateHeart(dt: number) {
  const H = stage.heart, W = stage.W;
  const g = gest.heart ?? (started && keys.has('KeyK') ? { x: mouse.x || W / 2, y: mouse.y || stage.H * 0.5, r: 120 } : null);
  if (finaleT > 0) { H.vis = Math.max(0, H.vis - dt * 1.6); return; }
  if (g && (hm.active || !(performance.now() < moment.until || rose.on || lily.on || ch.beam > 0 || ch.k > 0.15))) {
    if (!hm.active) { hm.active = true; hm.hold = 0; hm.beats = 0; hm.nextBeat = 0.35; H.fill = 0; H.x = g.x; H.y = g.y; H.r = g.r; ui.hit('heart'); }
    hm.lost = 0; hm.hold += dt;
    H.x += (g.x - H.x) * 0.3; H.y += (g.y - H.y) * 0.3; H.r += (g.r - H.r) * 0.15;
    H.vis = Math.min(1, H.vis + dt * 3); H.fill = Math.min(1, hm.hold / 3.0);
    fx.pinkT = Math.max(fx.pinkT, 0.3 + 0.12 * hm.beats);
    if (hm.hold >= hm.nextBeat) {
      hm.beats++; hm.nextBeat += 0.85; H.beat = 1; audio.heartbeat(0.55 + hm.beats * 0.15); stage.shockwave(H.x, H.y, 0.18 + hm.beats * 0.05);
      // a soft ring of light breathes out from the heart on every beat
      for (let i = 0; i < 70; i++) { const [hx, hy] = heartXY((i / 70) * Math.PI * 2); stage.glow.emit({ x: H.x + hx * H.r, y: H.y + hy * H.r, vx: hx * 70, vy: hy * 70, drag: 1.2, life: 1.1, size: rnd(7, 10), color: [...hex(pick(['#ff6fae', '#ffd1e6', '#ffffff']), 1.6), 1], kind: 0 }); }
      if (hm.beats === 2) { fx.nightT = 1; nightHold = Math.max(nightHold, 8); }
      ui.hit('heart', '♥'.repeat(hm.beats));
      if (hm.beats >= 4) finale(H.x, H.y, H.r);
    }
  } else if (hm.active) {
    hm.lost += dt;
    if (hm.lost > 0.35) { hm.active = false; if (hm.beats >= 1) onEvent({ type: 'heart', x: H.x, y: H.y, r: H.r }); }
  }
  if (!hm.active) H.vis = Math.max(0, H.vis - dt * 2);
}

// ---------- the finale: slow motion heart burst, lanterns, a heart in the sky, then the message ----------
let finaleT = 0; const FIN = 18; let finDone: Record<string, boolean> = {};
function finale(x: number, y: number, r: number) {
  const W = stage.W, H = stage.H;
  hm.active = false; finaleT = FIN; finDone = {}; ui.hit('heart', 'finale');
  stage.heart.beat = 1; audio.heartbeat(1.3); setTimeout(() => audio.lullaby(), 400);
  stage.flash = 0.35; stage.shockwave(x, y, 0.9); stage.ca = 0.5;
  fx.nightT = 1; nightHold = FIN + 6; fx.pinkT = 1.4;
  // the heart bursts outward, keeping its shape, in slow motion
  for (let i = 0; i < 200; i++) {
    const t = (i / 200) * Math.PI * 2, [hx, hy] = heartXY(t), sp = rnd(0.9, 1.15) * Math.max(W, H) * 0.42;
    stage.glow.emit({ x: x + hx * r, y: y + hy * r, vx: hx * sp, vy: hy * sp, drag: 1.4, g: 30, life: rnd(2.2, 3), size: rnd(8, 13), color: [...hex(pick(['#ff4f9a', '#ff8ac2', '#ffd1e6', '#ffffff']), 2.2), 1], kind: 0 });
    if (i % 2 === 0) stage.sprites.emit({ x: x + hx * r, y: y + hy * r, vx: hx * sp * 0.7, vy: hy * sp * 0.7, drag: 1.2, g: 60, life: rnd(4, 5.5), size: rnd(18, 34), color: [1, 1, 1, 1], kind: 1, atlas: pick([...A.PETAL, ...A.PETAL, ...A.ROSE]), spin: rnd(-2, 2) });
  }
  for (let i = 0; i < 24; i++) stage.sprites.emit({ x, y, vx: rnd(-160, 160), vy: rnd(-260, -80), drag: 0.8, g: -20, life: rnd(3, 4.5), size: rnd(26, 44), color: [1, 1, 1, 1], kind: 1, atlas: A.HEART, spin: rnd(-1, 1) });
}
function lantern(W: number, H: number) {
  const x = rnd(W * 0.04, W * 0.96), vx = rnd(-8, 8), vy = -rnd(38, 70), life = rnd(11, 15), near = Math.random() < 0.3, k = near ? 1.5 : 1;
  const base = { x, y: H + 30, vx, vy, drag: 0, g: -1.5, life };
  stage.glow.emit({ ...base, size: 64 * k, color: [0.6, 0.27, 0.07, 1], kind: 0 }); // warm halo
  stage.glow.emit({ ...base, size: 18 * k, color: [2.6, 1.4, 0.45, 1], kind: 0 }); // flame core
}
function updateFinale(dt: number) {
  if (finaleT <= 0) { stage.timeScale += (1 - stage.timeScale) * Math.min(1, dt * 2); return; }
  const W = stage.W, H = stage.H, e = FIN - finaleT; finaleT -= dt;
  const once = (k: string, at: number, f: () => void) => { if (e >= at && !finDone[k]) { finDone[k] = true; f(); } };
  // slow motion for the burst, then gently back to normal speed
  const target = e < 3 ? 0.3 : 1; stage.timeScale += (target - stage.timeScale) * Math.min(1, dt * (e < 3 ? 6 : 0.9));
  if (e > 1 && e < 11 && Math.random() < dt * 5) lantern(W, H);
  once('petals', 1.2, () => { petalRain = 12; });
  once('skyheart', 3.4, () => {
    const cx = W / 2, cy = H * 0.24, R = Math.min(W, H) * 0.13; audio.chime();
    for (let i = 0; i < 320; i++) { const [hx, hy] = heartXY((i / 320) * Math.PI * 2); stage.glow.emit({ x: cx + rnd(-W * 0.3, W * 0.3), y: H + 20, tx: cx + hx * R, ty: cy + hy * R, life: 5.2, size: rnd(10, 14), color: [...hex(pick(['#ff4f9a', '#ff8ac2', '#ffd1e6']), 2.3), 1], kind: 2, spin: Math.random(), delay: rnd(0, 0.5) }); }
  });
  once('text', 7.4, () => fw.launch(W / 2, H * 0.22, { text: MSG1, dur: 1.3, textCol: ['#ffffff', '#ffd1e6', '#ff8ac2', '#ffe9a8'], pal: ['#ff8ac2', '#ffd1e6', '#fff'] }));
  once('willows', 11.5, () => { [0.1, 0.9, 0.2, 0.8].forEach((f, i) => setTimeout(() => fw.launch(W * f, H * rnd(0.2, 0.34), { kind: 'willow' }), i * 500)); });
  once('hearts', 13, () => { for (let i = 0; i < 26; i++) stage.sprites.emit({ x: rnd(0, W), y: H + 20, vx: rnd(-20, 20), vy: rnd(-200, -110), drag: 0.25, g: -8, life: rnd(5, 7), size: rnd(22, 40), color: [1, 1, 1, 1], kind: 1, atlas: A.HEART, spin: rnd(-1, 1) }); });
}

// ---------- lighting look: rim light, heat haze, light shafts, lens streak, bokeh ----------
let fireflyT = 0;
function updateLook(dt: number) {
  const W = stage.W, H = stage.H, lerpK = Math.min(1, dt * 5);
  const charging = ch.k > 0.02 && ch.vis > 0.3;
  // rim light colour + strength follow whatever is happening
  let rim = fx.night * 0.12, rc: [number, number, number] = [0.55, 0.7, 1.0];
  if (fx.pink > 0.05) { rim = Math.max(rim, fx.pink * 0.35); rc = [1.0, 0.35, 0.65]; }
  if (ch.beam > 0) { rim = Math.max(rim, ch.beam * 0.4); rc = [0.6, 0.9, 1.0]; }
  stage.rim += (rim - stage.rim) * lerpK; stage.rimCol.lerp(new THREE.Color(...rc), lerpK);
  // heat haze around the ball
  if (charging) stage.haze.set(ch.x / W, 1 - ch.y / H, (ch.r * 1.4) / H, ch.k * 0.6); else stage.haze.w *= 0.9;
  // light source for shafts + streak
  let rays = 0, streak = 0;
  if (ch.beam > 0) { stage.lightPos.set(ch.bx / W, 1 - ch.by / H); rays = ch.beam * 0.4; streak = ch.beam * 0.3; }
  else if (charging) { stage.lightPos.set(ch.x / W, 1 - ch.y / H); rays = ch.k * 0.15; streak = ch.k * 0.35; }
  stage.rays += (rays - stage.rays) * lerpK; stage.streak += (streak - stage.streak) * lerpK;
  // floating bokeh fireflies once the sky is out (depth + romance)
  if (stage.bgOff > 0.5 || fx.night > 0.3) {
    fireflyT += dt;
    if (fireflyT > 1.6) { fireflyT = 0;
      const warm = Math.random() < 0.6, near = Math.random() < 0.25;
      stage.glow.emit({ x: rnd(0, W), y: rnd(H * 0.2, H * 1.05), vx: rnd(-12, 12), vy: rnd(-26, -6), drag: 0, life: rnd(6, 10), size: near ? rnd(30, 50) : rnd(8, 14), color: [...hex(warm ? pick(['#ffd9a0', '#ffc27a']) : pick(['#ffb3d9', '#b3d1ff']), near ? 0.45 : 1.1), near ? 0.15 : 0.55], kind: 3 });
    }
  }
}


// ---------- guided tour: press one button, sit back, and watch every feature play on its own ----------
// Each step drives the same code paths a real hand would (pointer, keys, gesture events),
// waits until the stage is free, and narrates itself in a caption. Nothing is faked or pre-rendered.
type Step = { title: string; line: string; dur: number; enter?: () => void; tick?: (t: number, dt: number) => void; exit?: () => void };
const C = () => ({ x: stage.W / 2, y: stage.H * 0.44, R: Math.min(stage.W, stage.H) });
const at = (x: number, y: number) => { mouse.x = x; mouse.y = y; };
const STEPS: Step[] = [
  { title: 'Liquid light', line: 'Your fingertips stir a real fluid simulation running on the graphics card.', dur: 6,
    tick: (t, dt) => { const { x, y, R } = C(), a = t * 2.1, px = x + Math.sin(a) * R * 0.42, py = y + Math.sin(a * 2) * R * 0.16;
      const vx = Math.cos(a) * R * 0.42 * 2.1, vy = Math.cos(a * 2) * R * 0.16 * 4.2; stir(px, py, vx, vy, fluidHue + t * 0.05, 1.6); fluidHue += dt * 0.05; } },
  { title: 'Draw with light', line: 'Point one finger and paint the air. (Here it draws a heart.)', dur: 5.5,
    enter: () => keys.add('KeyP'), exit: () => keys.delete('KeyP'),
    tick: t => { const { x, y, R } = C(), u = Math.min(1, t / 4.2) * Math.PI * 2, [hx, hy] = heartXY(u); at(x + hx * R * 0.2, y - R * 0.05 + hy * R * 0.2); if (t > 4.3) keys.delete('KeyP'); } },
  { title: 'Clap', line: 'Clap your hands: a shockwave and a burst of sparks.', dur: 3.2, enter: () => { const { x, y } = C(); onEvent({ type: 'clap', x, y, k: 1, audio: false }); } },
  { title: 'Clap ×3', line: 'Three claps in a row launch sky shots.', dur: 5,
    tick: (t) => { const { x, y } = C(); for (const k of [0, 1, 2]) if (t >= k * 1.0 && !tour.fired.has(k)) { tour.fired.add(k); onEvent({ type: 'clap', x: x + (k - 1) * 60, y, k: 1, audio: false }); } } },
  { title: 'Snap', line: 'Snap your fingers: a pink wave and falling roses.', dur: 4, enter: () => { const { x, y } = C(); onEvent({ type: 'snap', x, y: y - 40, audio: false }); } },
  { title: 'Wave', line: 'Wave hello and rockets launch from your hand.', dur: 4, enter: () => { const { x, y } = C(); onEvent({ type: 'wave', x: x + 120, y: y + 60 }); } },
  { title: 'Energy charge', line: 'Make a fist and twist: power builds… then open your hand to fire.', dur: 15.5,
    enter: () => { mouse.down = true; },
    tick: t => { const { x, y, R } = C(); if (ch.beam <= 0 && t < 5.2) { const a = t * 7; at(x + Math.cos(a) * R * 0.08, y + Math.sin(a) * R * 0.08); }
      if (t >= 5.2 && mouse.down) { mouse.down = false; if (ch.beam <= 0) { ch.k = 1; ch.x = x; ch.y = y; blast(); } } },
    exit: () => { mouse.down = false; } },
  { title: 'Lily bouquet', line: 'Hold your open hand still and you are holding lilies.', dur: 6.5,
    enter: () => { const { x, y } = C(); at(x, y + 30); lily.demo = true; stage.lily.open = 0; audio.chime(); ui.hit('lily'); }, exit: () => { lily.demo = false; } },
  { title: 'Language of love', line: 'An OK sign grows a rose made of “I love you” in 60+ languages.', dur: 8,
    enter: () => { const { x, y } = C(); at(x, y + 50); rose.demo = true; },
    exit: () => { rose.demo = false; if (rose.on) { rose.on = false; stage.rose.release(); } } },
  { title: '“I miss you”', line: 'Sign it (index finger from your chin) and the sky answers.', dur: 10, enter: () => { const { x, y } = C(); onEvent({ type: 'miss', x, y }); } },
  { title: 'Heart hands', line: 'Hold a heart with both hands: it beats, fills with stars… then the finale.', dur: 17,
    enter: () => { const { x, y } = C(); at(x, y); keys.add('KeyK'); },
    tick: () => { if (finaleT > 0) keys.delete('KeyK'); }, exit: () => keys.delete('KeyK') },
];
const tour = { on: false, i: -1, t: 0, waiting: false, fired: new Set<number>() };
function showCaption(i: number) {
  const s = STEPS[i]; $('tourNum').textContent = `${String(i + 1).padStart(2, '0')} / ${STEPS.length}`;
  $('tourTitle').textContent = s.title; $('tourLine').textContent = s.line;
  const card = $('tourCard'); card.classList.remove('swap'); void card.offsetWidth; card.classList.add('swap');
}
function startTour() {
  if (tour.on) return;
  reset(); tour.on = true; tour.i = -1; tour.t = 0; tour.waiting = false;
  document.body.classList.add('touring', 'clean'); $('tourBarBtn').textContent = 'Stop tour';
  nextStep();
}
function nextStep() {
  STEPS[tour.i]?.exit?.();
  tour.i++; tour.t = 0; tour.fired.clear();
  if (tour.i >= STEPS.length) { endTour(); return; }
  tour.waiting = true; // starts as soon as the stage is free
}
function updateTour(dt: number) {
  if (!tour.on) return;
  const s = STEPS[tour.i];
  if (tour.waiting) {
    if (stageBusy() && tour.t < 6) { tour.t += dt; return; }
    tour.waiting = false; tour.t = 0; showCaption(tour.i); s.enter?.();
  }
  tour.t += dt; s.tick?.(tour.t, dt);
  ($('tourBar') as HTMLElement).style.width = `${Math.min(100, ((tour.i + Math.min(1, tour.t / s.dur)) / STEPS.length) * 100)}%`;
  if (tour.t >= s.dur) nextStep();
}
function endTour() {
  tour.on = false; $('tourNum').textContent = ''; $('tourTitle').textContent = 'Your turn.';
  $('tourLine').textContent = 'Press Start camera and do it all with your own hands.';
  ($('tourBar') as HTMLElement).style.width = '100%';
  setTimeout(() => { if (!tour.on) { document.body.classList.remove('touring', 'clean'); $('tourBarBtn').textContent = '▶ Tour'; } }, 4500);
}
function stopTour() {
  if (!tour.on) return;
  STEPS[tour.i]?.exit?.(); tour.on = false; keys.delete('KeyP'); keys.delete('KeyK'); mouse.down = false;
  document.body.classList.remove('touring', 'clean'); $('tourBarBtn').textContent = '▶ Tour';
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
  for (const h of tracker.view) { dg.strokeStyle = 'rgba(95,225,255,.9)'; for (const [a, b] of BONES) { dg.beginPath(); dg.moveTo(h.pts[a].x, h.pts[a].y); dg.lineTo(h.pts[b].x, h.pts[b].y); dg.stroke(); } dg.fillStyle = '#fff'; for (const p of h.pts) { dg.beginPath(); dg.arc(p.x, p.y, 3, 0, 7); dg.fill(); } }
  const f = tracker.freshFace(); if (f) { dg.fillStyle = 'rgba(255,111,174,.7)'; for (let i = 0; i < f.pts.length; i += 3) { const p = f.pts[i]; dg.fillRect(p.x - 1, p.y - 1, 2, 2); } }
  dg.font = '600 12px Inter'; dg.fillStyle = '#fff'; dg.fillText(`smile ${gest.smile.toFixed(2)}  charge ${ch.k.toFixed(2)}  tracking ${tracker.fps.toFixed(0)}fps  hands ${tracker.ms.hands.toFixed(0)}ms  mask ${tracker.ms.seg.toFixed(0)}ms  face ${tracker.ms.face.toFixed(0)}ms  res ${stage.quality.toFixed(2)}`, 20, H - 44);
  const o = gest.onsets[gest.onsets.length - 1]; if (o) dg.fillText(`last sound: ${o.as}  pitch ${o.f}Hz  level ${o.peak}  ${((performance.now() - o.t) / 1000).toFixed(1)}s ago`, 20, H - 24);
}

// ---------- input ----------
const keys = new Set<string>();
addEventListener('keydown', e => {
  if (tour.on && e.code === 'Escape') { stopTour(); return; }
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  keys.add(e.code); const m = mouse.down || demo ? mouse : { x: stage.W / 2, y: stage.H / 2 };
  if (e.code === 'KeyH') document.body.classList.toggle('clean');
  else if (e.code === 'KeyD') showDbg = !showDbg;
  else if (e.code === 'KeyB') toggleBg();
  else if (e.code === 'KeyF') { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => toast('Fullscreen not allowed here', '#ffd36b')); }
  else if (e.code === 'KeyR') reset();
  else if (e.code === 'KeyG') toggleFluid();
  else if (!started) return;
  else if (e.code === 'Space') { e.preventDefault(); if (ch.beam <= 0) { ch.k = 1; ch.vis = 1; ch.x = m.x || stage.W / 2; ch.y = m.y || stage.H / 2; ch.r = 50; blast(); } }
  else if (e.code === 'KeyC') onEvent({ type: 'clap', x: m.x, y: m.y, k: 1, audio: false });
  else if (e.code === 'KeyS') onEvent({ type: 'snap', x: m.x, y: m.y, audio: false });
  else if (e.code === 'KeyW') onEvent({ type: 'wave', x: m.x, y: m.y });
  else if (e.code === 'KeyM') { forceSmile = 3; onEvent({ type: 'smile', x: m.x, y: m.y }); }
  else if (e.code === 'KeyJ') onEvent({ type: 'heart', x: m.x, y: m.y, r: 90 });
  else if (e.code === 'KeyN') finale(m.x || stage.W / 2, m.y || stage.H / 2, 120);
  else if (e.code === 'KeyI') onEvent({ type: 'miss', x: m.x, y: m.y });
  else if (e.code === 'KeyO') { rose.demo = !rose.demo; if (!rose.demo && rose.on) { rose.on = false; stage.rose.release(); } }
  else if (e.code === 'KeyL') { lily.demo = !lily.demo; if (lily.demo) { stage.lily.open = 0; audio.chime(); } }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
addEventListener('pointerdown', e => { if ((e.target as HTMLElement).closest('button,input,summary,#intro')) return; mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY; audio.ensure(); });
addEventListener('pointerup', () => { mouse.down = false; if (demo && ch.k >= 1 && ch.beam <= 0) blast(); });

function reset() { stage.glow.clear(); stage.sprites.clear(); fw.shells = []; fw.fountains = []; Object.assign(fx, { nightT: 0, pinkT: 0 }); nightHold = 0; roseRain = petalRain = 0; stage.fluid.clear(); ch.k = 0; ch.full = 0; ch.beam = 0; audio.humStop(); }

// ---------- boot ----------
async function start(cam: boolean) {
  audio.ensure(); demo = !cam; started = true;
  MSG1 = ($('m1') as HTMLInputElement).value.trim() || MSG1; MSG2 = ($('m2') as HTMLInputElement).value.trim() || MSG2;
  const intro = $('intro'); intro.classList.add('leaving'); document.body.classList.remove('intro'); stage.fluid.fadeOut(1.4); setTimeout(() => intro.classList.add('hide'), 750);
  if (cam) {
    try { await tracker.start(); } catch { demo = true; toast('Camera blocked — mouse & keys mode', '#ffd36b'); }
    if (tracker.camOn && tracker.failed.includes('hands')) { demo = true; toast('Hand tracking could not load — check your connection', '#ffd36b'); }
    await audio.startMic(); gest.micOn = audio.micOn;
  }
  ui.setDemo(demo);
  try { await document.fonts.load('700 80px Fredoka'); } catch {}
}
$('startBtn').onclick = () => start(true);
$('demoBtn').onclick = () => start(false);
$('tourBtn').onclick = async () => { if (!started) await start(false); startTour(); };
$('tourBarBtn').onclick = () => (tour.on ? stopTour() : startTour());
$('tourStop').onclick = () => stopTour();
$('dbgBtn').onclick = () => { showDbg = !showDbg; };
$('bgBtn').onclick = () => toggleBg();
function toggleBg() { stage.bgOffT = stage.bgOffT > 0.5 ? 0 : 1; tracker.bgRemove = stage.bgOffT > 0.5; $('bgBtn').textContent = stage.bgOffT > 0.5 ? 'Background: removed' : 'Background: room'; }
$('hideBtn').onclick = () => document.body.classList.toggle('clean');
$('fluidBtn').onclick = () => toggleFluid();
function toggleFluid() {
  if (!stage.fluid.supported) { toast('Liquid light needs WebGL 2 float textures', '#ffd36b'); return; }
  stage.fluid.enabled = !stage.fluid.enabled; syncFluidBtn(); ui.hit('fluid', stage.fluid.enabled ? 'on' : 'off');
}
function syncFluidBtn() { $('fluidBtn').textContent = !stage.fluid.supported ? 'Liquid light: n/a' : `Liquid light: ${stage.fluid.enabled ? 'on' : 'off'}`; }
syncFluidBtn();
$('recBtn').onclick = () => { const err = rec.toggle(stage, ($('rec4k') as HTMLInputElement).checked); if (err) toast(err, '#ffd36b'); };
tracker.onCameraLost = () => { demo = true; ui.setDemo(true); toast('Camera disconnected — mouse & keys mode', '#ffd36b'); };
stage.onContextLost = () => { $('toast').textContent = ''; toast('Graphics reset — reloading…', '#ffd36b'); };

let last = performance.now(), fpsT = 0, fpsN = 0;
// adaptive resolution: if the machine can't hold ~45 fps, render a little smaller (it's barely visible, the lag is)
let aT = 0, aN = 0, slowS = 0, fastS = 0;
function adapt(dt: number) {
  if (stage.recScale > 0) return;
  aT += dt; aN++; if (aT < 1) return;
  const f = aN / aT; aT = 0; aN = 0;
  if (f < 44) { slowS++; fastS = 0; } else if (f > 57) { fastS++; slowS = 0; } else { slowS = 0; fastS = 0; }
  if (slowS >= 2 && stage.quality > 0.5) { stage.quality = Math.max(0.5, stage.quality - 0.15); stage.resize(); slowS = 0; }
  else if (fastS >= 6 && stage.quality < 1) { stage.quality = Math.min(1, stage.quality + 0.1); stage.resize(); fastS = 0; }
}
// The opening page floats over the live fluid: it breathes on its own and follows your cursor or finger.
let introT = 0, introPrev: { x: number; y: number } | null = null;
function updateIntroFluid(dt: number) {
  if (!stage.fluid.enabled) return;
  introT += dt; const W = stage.W, H = stage.H, cx = W * 0.5, cy = H * 0.5;
  for (let i = 0; i < 2; i++) {
    const a = introT * 0.55 + i * Math.PI, r = Math.min(W, H) * (0.28 + 0.06 * Math.sin(introT * 0.7 + i));
    const x = cx + Math.cos(a) * r * 1.4, y = cy + Math.sin(a * 1.3) * r * 0.7;
    const vx = -Math.sin(a) * r * 1.2, vy = Math.cos(a * 1.3) * r * 0.9;
    stir(x, y, vx, vy, introT * 0.05 + i * 0.45 + 0.5, 0.2);
  }
  if (mouse.x || mouse.y) {
    if (introPrev) { const vx = (mouse.x - introPrev.x) / dt, vy = (mouse.y - introPrev.y) / dt; if (Math.hypot(vx, vy) > 30) stir(mouse.x, mouse.y, vx, vy, introT * 0.08, 1.1); }
    introPrev = { x: mouse.x, y: mouse.y };
  }
}

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  fw.W = stage.W; fw.H = stage.H;
  if (!started) updateIntroFluid(dt);
  if (started) {
    const onset = audio.poll();
    tracker.smooth(dt);
    gest.update(tracker.freshHands(), tracker.freshFace(), onset, now, stage.W, stage.H);
    for (const e of gest.events) onEvent(e);
    updateCharge(dt, now); updateFace(dt); updateDraw(dt); updateAmbient(dt); updateLook(dt); updateFluid(dt); updateLily(dt); updateRose(dt); updateHeart(dt); updateFinale(dt); updateTour(dt);
    const pw = $('power'); if (ch.k > 0.02 && ch.vis > 0.3 && ch.beam <= 0) { pw.style.opacity = '1'; pw.style.transform = `translate(${ch.x}px, ${ch.y - ch.r * 2.2 - 30}px) translate(-50%, -50%) scale(${1 + ch.k * 0.25})`; pw.textContent = `POWER ${Math.floor(ch.k * 9001).toLocaleString()}${ch.k >= 1 ? '!!' : ''}`; pw.classList.toggle('max', ch.k >= 1); } else pw.style.opacity = '0';
    ui.meter('charge', ch.k); ui.meter('smile', Math.max(gest.smile, forceSmile > 0 ? 1 : 0)); ui.on('charge', ch.k > 0.02);
  }
  fw.update(dt * stage.timeScale);
  stage.render(dt, fx);
  adapt(dt);
  drawDebug();
  fpsN++; fpsT += dt; if (fpsT > 0.5) { ui.status(tracker, audio, fpsN / fpsT); fpsN = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// test / automation hook
(window as any).__eb = { tour, fluid: stage.fluid, tracker, gest, stage, ch, fx, onEvent, blast, start, finale, hm, audio, finT: () => finaleT, get started() { return started; } };
