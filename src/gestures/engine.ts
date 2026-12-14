import { dist, type Hand, type Face, type Pt } from '../input/tracker';
import type { Onset } from '../audio/audio';

export type GEvent =
  | { type: 'clap'; x: number; y: number; k: number; audio: boolean }
  | { type: 'snap'; x: number; y: number; audio: boolean }
  | { type: 'wave'; x: number; y: number }
  | { type: 'smile'; x: number; y: number }
  | { type: 'heart'; x: number; y: number; r: number }
  | { type: 'miss'; x: number; y: number };

const ext = (h: Pt[], tip: number, pip: number) => dist(h[0], h[tip]) > dist(h[0], h[pip]) * 1.12;
export const openCount = (h: Pt[]) => [[8, 6], [12, 10], [16, 14], [20, 18]].filter(([t, p]) => ext(h, t, p)).length;
export const palm = (h: Pt[]) => ({ x: (h[0].x + h[5].x + h[9].x + h[13].x + h[17].x) / 5, y: (h[0].y + h[5].y + h[9].y + h[13].y + h[17].y) / 5 });
export const size = (h: Pt[]) => dist(h[0], h[9]);
const indexOnly = (h: Pt[]) => ext(h, 8, 6) && !ext(h, 12, 10) && !ext(h, 16, 14) && !ext(h, 20, 18);

export class Gestures {
  events: GEvent[] = [];
  smile = 0;            // 0..1, live
  smileRaw = 0;
  draw: Pt | null = null;
  pair: { x: number; y: number; sep: number; size: number } | null = null;
  faceBox: { cx: number; cy: number; w: number; top: Pt[]; cheeks: Pt[]; chin: Pt } | null = null;
  private cool: Record<string, number> = {};
  private prevSep = 0; private prevSepT = 0; private sepHist: { t: number; d: number }[] = [];
  private pinchT = [0, 0]; private pinchOpenT = [0, 0];
  private waveHist: { t: number; x: number }[] = [];
  private smileHist: number[] = []; private smileOnT = 0; private smiling = false;
  private heartT = 0;
  private missStart = 0; private missFrom: Pt | null = null;
  micOn = false;

  private ready(name: string, now: number, cd: number) { if ((this.cool[name] ?? 0) > now) return false; this.cool[name] = now + cd; return true; }

  update(hands: Hand[], face: Face | null, onset: Onset | null, now: number, W: number, H: number) {
    this.events = [];
    const hs = hands.map(h => h.pts);
    this.updateFace(face, now);

    // ---------- two-hand states ----------
    this.pair = null;
    let sep = Infinity, mid = { x: W / 2, y: H / 2 }, sz = 0;
    if (hs.length >= 2) {
      const a = palm(hs[0]), b = palm(hs[1]); sep = dist(a, b); sz = (size(hs[0]) + size(hs[1])) / 2; mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.sepHist.push({ t: now, d: sep / sz }); while (this.sepHist.length && now - this.sepHist[0].t > 350) this.sepHist.shift();
      if (openCount(hs[0]) >= 3 && openCount(hs[1]) >= 3 && sep > sz * 1.25 && sep < sz * 4.6) this.pair = { x: mid.x, y: mid.y, sep, size: sz };
      // heart hands: index tips together on top, thumb tips together below
      const i8 = dist(hs[0][8], hs[1][8]), t4 = dist(hs[0][4], hs[1][4]);
      const hy = (hs[0][8].y + hs[1][8].y) / 2, ty = (hs[0][4].y + hs[1][4].y) / 2;
      if (i8 < sz * 0.7 && t4 < sz * 0.75 && ty - hy > sz * 0.35) {
        if (!this.heartT) this.heartT = now;
        if (now - this.heartT > 250 && this.ready('heart', now, 2500)) this.events.push({ type: 'heart', x: (hs[0][8].x + hs[1][8].x + hs[0][4].x + hs[1][4].x) / 4, y: (hy + ty) / 2, r: sz * 1.4 });
      } else this.heartT = 0;
    } else this.sepHist = [];

    // ---------- clap (vision) ----------
    const closing = this.sepHist.length > 1 && this.sepHist[0].d > 2.0 && this.sepHist[this.sepHist.length - 1].d < 1.05;
    let visualClap = closing;

    // ---------- snap pose per hand (thumb meets middle finger) ----------
    hs.forEach((h, i) => {
      const d = dist(h[4], h[12]) / size(h);
      if (d < 0.38) this.pinchT[i] = now;
      else if (d > 0.8 && now - this.pinchT[i] < 220) this.pinchOpenT[i] = now;
    });

    // ---------- audio onset fusion ----------
    if (onset) {
      const nearClap = hs.length >= 2 && sep < sz * 2.0;
      const snapHand = hs.findIndex((_, i) => now - this.pinchT[i] < 600);
      if (nearClap && this.ready('clap', now, 380)) { this.events.push({ type: 'clap', x: mid.x, y: mid.y, k: Math.min(1.5, onset.peak * 2.5), audio: true }); visualClap = false; }
      else if (snapHand >= 0 && this.ready('snap', now, 500)) { const h = hs[snapHand]; this.events.push({ type: 'snap', x: h[12].x, y: h[12].y, audio: true }); }
      else if (hs.length < 2 && onset.centroid > 2600 && this.ready('snap', now, 500)) { const h = hs[0]; this.events.push({ type: 'snap', x: h ? h[12].x : W / 2, y: h ? h[12].y : H * 0.5, audio: true }); }
      else if (onset.centroid <= 2600 && hs.length < 2 && this.ready('clap', now, 380)) this.events.push({ type: 'clap', x: W / 2, y: H * 0.55, k: 0.8, audio: true });
    }
    if (visualClap && (!this.micOn || hs.length >= 2) && this.ready('clap', now, 450)) { this.events.push({ type: 'clap', x: mid.x, y: mid.y, k: 1, audio: false }); this.sepHist = []; }
    if (!this.micOn) hs.forEach((h, i) => { if (now - this.pinchOpenT[i] < 30 && this.ready('snap', now, 600)) this.events.push({ type: 'snap', x: h[12].x, y: h[12].y, audio: false }); });

    // ---------- wave: one open hand swinging side to side ----------
    const open = hs.filter(h => openCount(h) >= 4);
    if (open.length === 1 && hs.length === 1) {
      const h = open[0], p = palm(h);
      this.waveHist.push({ t: now, x: p.x }); while (this.waveHist.length && now - this.waveHist[0].t > 1400) this.waveHist.shift();
      let rev = 0, dir = 0, ext0 = this.waveHist[0]?.x ?? p.x;
      const amp = size(h) * 0.4;
      for (const s of this.waveHist) { const d = s.x - ext0; if (dir >= 0 && d < -amp) { if (dir > 0) rev++; dir = -1; ext0 = s.x; } else if (dir <= 0 && d > amp) { if (dir < 0) rev++; dir = 1; ext0 = s.x; } else if ((dir > 0 && s.x > ext0) || (dir < 0 && s.x < ext0)) ext0 = s.x; }
      if (rev >= 3 && this.ready('wave', now, 2500)) { this.events.push({ type: 'wave', x: p.x, y: p.y }); this.waveHist = []; }
    } else this.waveHist = [];

    // ---------- one finger: draw with light, or the ASL "miss" sign at the chin ----------
    this.draw = null;
    const pointer = hs.length === 1 && indexOnly(hs[0]) ? hs[0] : null;
    if (pointer) {
      const tip = pointer[8], s = size(pointer), chin = this.faceBox?.chin;
      const atChin = chin ? dist(tip, chin) < s * 0.95 : tip.y < H * 0.45 && Math.abs(tip.x - W / 2) < W * 0.2;
      if (atChin) { if (!this.missStart) { this.missStart = now; this.missFrom = { ...tip }; } }
      else if (this.missStart && this.missFrom) {
        const held = now - this.missStart;
        if (held > 120 && now - this.missStart < 1800 && dist(tip, this.missFrom) > s * 0.7 && this.ready('miss', now, 4000)) { this.events.push({ type: 'miss', x: tip.x, y: tip.y }); this.missStart = 0; }
        else if (now - this.missStart > 1800) this.missStart = 0;
      }
      if (!atChin && !this.missStart) this.draw = tip;
    } else if (this.missStart && now - this.missStart > 1800) this.missStart = 0;
  }

  private updateFace(face: Face | null, now: number) {
    if (!face) { this.faceBox = null; this.smile += (0 - this.smile) * 0.1; this.smiling = false; return; }
    const p = face.pts, fw = dist(p[234], p[454]);
    const mouthW = dist(p[61], p[291]) / fw;
    const lift = (((p[13].y + p[14].y) / 2) - ((p[61].y + p[291].y) / 2)) / fw;
    const raw = mouthW + lift * 0.9;
    this.smileHist.push(raw); if (this.smileHist.length > 240) this.smileHist.shift();
    // baseline = your neutral face (low percentile of recent frames), so it adapts to anyone
    const sorted = [...this.smileHist].sort((a, b) => a - b); const base = sorted[Math.floor(sorted.length * 0.15)] ?? raw;
    this.smileRaw = raw;
    const target = this.smileHist.length < 20 ? 0 : Math.max(0, Math.min(1, (raw - base - 0.022) / 0.045));
    this.smile += (target - this.smile) * 0.25;
    const top = [21, 54, 103, 67, 109, 10, 338, 297, 332, 284, 251].map(i => p[i]);
    this.faceBox = { cx: (p[234].x + p[454].x) / 2, cy: (p[10].y + p[152].y) / 2, w: fw, top, cheeks: [p[50], p[280]], chin: p[152] };
    if (this.smile > 0.6) { if (!this.smiling) { this.smiling = true; this.smileOnT = now; if (this.ready('smile', now, 3000)) this.events.push({ type: 'smile', x: this.faceBox.cx, y: p[10].y }); } }
    else if (this.smile < 0.3) this.smiling = false;
  }
}
