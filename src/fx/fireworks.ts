import { Particles, hex } from './particles';
import { A } from './atlas';
import type { Audio } from '../audio/audio';

const PAL = [
  ['#ff4f9a', '#ffd1e6', '#ffffff'], ['#5fe1ff', '#ffffff', '#3d7bff'], ['#ffd36b', '#ff8a1a', '#fff3c4'],
  ['#c6ff3d', '#ffffff', '#2ed47a'], ['#c9a8ff', '#ff7ac0', '#ffffff'], ['#ff3b3b', '#ffd36b', '#ffffff'],
];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

type Shell = { sx: number; sy?: number; tx: number; ty: number; t: number; dur: number; pal: string[]; kind: string; text?: string; textCol?: string[] };
type Fountain = { x: number; y: number; t: number; dur: number; col: string[] };

export class Fireworks {
  shells: Shell[] = []; fountains: Fountain[] = [];
  private textCache = new Map<string, number[][]>();
  W = 1; H = 1; textStep = 4;
  constructor(private glow: Particles, private sprites: Particles, private audio: Audio, private onBoom: (x: number, y: number, k: number) => void) {}

  launch(x: number, y: number, opt: { pal?: string[]; kind?: string; text?: string; textCol?: string[]; dur?: number } = {}) {
    this.shells.push({ sx: x + rnd(-40, 40), tx: x, ty: y, t: 0, dur: opt.dur ?? rnd(0.9, 1.3), pal: opt.pal ?? pick(PAL), kind: opt.kind ?? pick(['peony', 'peony', 'willow', 'willow', 'crackle']), text: opt.text, textCol: opt.textCol });
    this.audio.whistle();
  }
  // launch from a point (e.g. your hand) instead of the bottom edge
  launchFrom(x0: number, y0: number, tx: number, ty: number) {
    this.shells.push({ sx: x0, sy: y0, tx, ty, t: 0, dur: 0.75, pal: pick(PAL), kind: pick(['peony', 'willow', 'crackle']) }); this.audio.whistle();
  }
  volley(n: number, spacing = 0.3, y0 = 0.1, y1 = 0.34) { for (let i = 0; i < n; i++) setTimeout(() => this.launch(this.W * rnd(0.1, 0.9), this.H * rnd(y0, y1)), i * spacing * 1000); }
  fountain(x: number, dur: number, col = ['#ffd36b', '#fff3c4', '#ffb13b']) { this.fountains.push({ x, y: this.H + 4, t: 0, dur, col }); }

  update(dt: number) {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i]; s.t += dt;
      const k = Math.min(1, s.t / s.dur), e = 1 - Math.pow(1 - k, 2.3);
      const y0 = s.sy ?? this.H + 10, x = s.sx + (s.tx - s.sx) * e + Math.sin(s.t * 18) * 1.5, y = y0 + (s.ty - y0) * e;
      for (let j = 0; j < 2; j++) this.glow.emit({ x: x + rnd(-1, 1), y: y + rnd(-1, 1), vx: rnd(-15, 15), vy: rnd(20, 70), drag: 2, g: 60, life: rnd(0.35, 0.6), size: rnd(6, 10), color: [...hex('#ffcf8a', 1.6), 1], kind: 3 });
      if (k >= 1) { this.shells.splice(i, 1); this.explode(s); }
    }
    for (let i = this.fountains.length - 1; i >= 0; i--) {
      const f = this.fountains[i]; f.t += dt; if (f.t > f.dur) { this.fountains.splice(i, 1); continue; }
      const n = Math.round(dt * 420);
      for (let j = 0; j < n; j++) {
        const a = -Math.PI / 2 + rnd(-0.22, 0.22), sp = rnd(0.55, 1) * this.H * 1.05;
        this.glow.emit({ x: f.x + rnd(-4, 4), y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 0.4, g: this.H * 1.3, life: rnd(0.7, 1.3), size: rnd(7, 13), color: [...hex(pick(f.col), 2.2), 1], kind: 3 });
      }
      if (Math.random() < dt * 8) this.audio.crackle(1);
    }
  }

  private explode(s: Shell) {
    const { tx: x, ty: y } = s;
    this.audio.boom(!!s.text); this.onBoom(x, y, s.text ? 1 : 0.35);
    if (s.text) { this.writeText(s.text, x, y, s.textCol ?? ['#ffffff', '#ffd1e6', '#ffd36b', '#ff7ac0']); return; }
    const big = this.W > 900 ? 1 : 0.75;
    const n = Math.round(220 * big);
    const sp = Math.min(this.W, this.H) * 0.42;
    if (s.kind === 'ring') {
      const tilt = rnd(0.35, 0.8), rot = rnd(0, Math.PI);
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; let vx = Math.cos(a) * sp, vy = Math.sin(a) * sp * tilt; const c = Math.cos(rot), sn = Math.sin(rot); [vx, vy] = [vx * c - vy * sn, vx * sn + vy * c]; this.glow.emit({ x, y, vx, vy, drag: 1.6, g: 40, life: rnd(1.3, 1.7), size: rnd(10, 14), color: [...hex(s.pal[i % 3], 2.4), 1] }); }
    } else if (s.kind === 'willow') {
      for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = Math.sqrt(Math.random()) * sp * 0.9; this.glow.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.5, g: 70, life: rnd(2.4, 3.2), size: rnd(8, 12), color: [...hex(pick(['#ffd36b', '#fff1c0']), 2.0), 1], kind: 3 }); }
      this.audio.crackle(16);
    } else {
      for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = Math.pow(Math.random(), 0.4) * sp; this.glow.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.8, g: 90, life: rnd(1.2, 1.8), size: rnd(9, 14), color: [...hex(s.pal[i % 3], 2.6), 1], kind: s.kind === 'crackle' ? 3 : 0 }); }
      if (s.kind === 'crackle') this.audio.crackle(20);
    }
    // a few blossoms ride the burst
    for (let i = 0; i < 4; i++) { const a = rnd(0, Math.PI * 2), v = rnd(80, 200); this.sprites.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.4, g: 90, life: 2.8, size: rnd(16, 26), color: [1, 1, 1, 1], kind: 1, atlas: pick([...A.PETAL, ...A.ROSE]), spin: rnd(-3, 3) }); }
  }

  sample(text: string) {
    const key = text + '|' + this.W;
    if (this.textCache.has(key)) return this.textCache.get(key)!;
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    const fs = Math.min(Math.max(this.W - 640, this.W * 0.6) / (text.length * 0.5), this.H * 0.14, 140);
    c.width = Math.ceil(this.W); c.height = Math.ceil(fs * 1.5);
    g.font = `700 ${fs}px Fredoka, 'Arial Rounded MT Bold', Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    g.fillText(text, c.width / 2, c.height / 2);
    const d = g.getImageData(0, 0, c.width, c.height).data, step = Math.max(3, Math.round(fs / 18)), pts: number[][] = [];
    this.textStep = step;
    for (let y = 0; y < c.height; y += step) for (let x = 0; x < c.width; x += step) if (d[(y * c.width + x) * 4 + 3] > 130) pts.push([x + rnd(-0.8, 0.8), y - c.height / 2 + rnd(-0.8, 0.8)]);
    this.textCache.set(key, pts); return pts;
  }

  writeText(text: string, x: number, y: number, cols: string[]) {
    const pts = this.sample(text);
    for (const [px, py] of pts) {
      const col = hex(pick(cols), 1.5);
      this.glow.emit({ x, y, tx: px, ty: y + py, life: 14, size: this.textStep * rnd(2.2, 2.8), color: [...col, 1], kind: 2, spin: Math.random(), delay: rnd(0, 0.15) });
    }
    for (let i = 0; i < 260; i++) { const a = rnd(0, Math.PI * 2), v = Math.pow(Math.random(), 0.5) * this.W * 0.35; this.glow.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, drag: 2, g: 60, life: rnd(1, 1.6), size: rnd(8, 12), color: [...hex(pick(cols), 2.5), 1], kind: 3 }); }
    this.audio.crackle(24);
  }
}
