import { dist, type Hand, type Face, type Pt } from '../input/tracker';
import type { Onset } from '../audio/audio';

export type GEvent =
  | { type: 'clap'; x: number; y: number; k: number; audio: boolean }
  | { type: 'snap'; x: number; y: number; audio: boolean }
  | { type: 'wave'; x: number; y: number }
  | { type: 'smile'; x: number; y: number }
  | { type: 'heart'; x: number; y: number; r: number }
  | { type: 'miss'; x: number; y: number }
  | { type: 'twist'; x: number; y: number }
  | { type: 'release'; x: number; y: number };

const ext = (h: Pt[], tip: number, pip: number) => dist(h[0], h[tip]) > dist(h[0], h[pip]) * 1.12;
export const openCount = (h: Pt[]) => [[8, 6], [12, 10], [16, 14], [20, 18]].filter(([t, p]) => ext(h, t, p)).length;
export const palm = (h: Pt[]) => ({ x: (h[0].x + h[5].x + h[9].x + h[13].x + h[17].x) / 5, y: (h[0].y + h[5].y + h[9].y + h[13].y + h[17].y) / 5 });
export const size = (h: Pt[]) => dist(h[0], h[9]);
const indexOnly = (h: Pt[]) => ext(h, 8, 6) && !ext(h, 12, 10) && !ext(h, 16, 14) && !ext(h, 20, 18);
// a fist: every fingertip is tucked close to the palm
const isFist = (h: Pt[]) => { const s = size(h), c = palm(h); return [8, 12, 16, 20].every(t => dist(h[t], c) < s * 0.8) && openCount(h) === 0 && dist(h[4], h[9]) < s * 0.95; };

export class Gestures {
  events: GEvent[] = [];
  smile = 0; smileRaw = 0;
  draw: Pt | null = null;
  heart: { x: number; y: number; r: number } | null = null; private heartSeenT = 0;
  onsets: { t: number; f: number; peak: number; as: string }[] = []; // debug log for tuning
  private lastHandsT = -Infinity; private lastHandPos = { x: 0, y: 0 };
  pair: { x: number; y: number; sep: number; size: number } | null = null;
  fist: { x: number; y: number; size: number } | null = null;
  faceBox: { cx: number; cy: number; w: number; top: Pt[]; cheeks: Pt[]; chin: Pt } | null = null;
  micOn = false;
  private cool: Record<string, number> = {};
  // clap
  private two: { t: number; d: number; x: number; y: number }[] = [];
  private lastNear = { t: -Infinity, x: 0, y: 0 }; private clapLatch = false; // -Infinity: nothing has happened yet, even at time 0
  // snap
  private pinchT = [-Infinity, -Infinity]; private pinchOpenT = [-Infinity, -Infinity];
  // wave
  private waveHist: { t: number; x: number }[] = []; private waveSize = 100; private waveSeenT = 0; lastWaveT = 0;
  // smile
  private smileHist: number[] = []; private smiling = false;
  // heart / miss
  private heartT = 0; private missStart = 0; private missFrom: Pt | null = null;
  // fist twist
  private fistStart = 0; private fistMiss = 0; private fistSide = 0; private fistSeenT = 0; private fistOpenT = 0; private lastFist: { x: number; y: number; size: number } | null = null;
  // drawing
  private drawPose = 0; private drawLast: Pt | null = null; private drawLostT = 0;

  private ready(name: string, now: number, cd: number) { if ((this.cool[name] ?? 0) > now) return false; this.cool[name] = now + cd; return true; }

  update(hands: Hand[], face: Face | null, onset: Onset | null, now: number, W: number, H: number) {
    this.events = [];
    const hs = hands.map(h => h.pts);
    this.updateFace(face, now);

    // ---------- two hands: pair (for circles), heart, clap tracking ----------
    this.pair = null;
    if (this.heart && now - this.heartSeenT > 300) this.heart = null; // survives brief tracking dropouts
    if (hs.length) { this.lastHandsT = now; const c = palm(hs[0]); this.lastHandPos = { x: c.x, y: c.y }; }
    if (hs.length >= 2) {
      const a = palm(hs[0]), b = palm(hs[1]), sz = (size(hs[0]) + size(hs[1])) / 2, sep = dist(a, b);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.two.push({ t: now, d: sep / sz, x: mid.x, y: mid.y }); while (this.two.length && now - this.two[0].t > 600) this.two.shift();
      if (sep / sz < 2.6) this.lastNear = { t: now, x: mid.x, y: mid.y };
      if (openCount(hs[0]) >= 3 && openCount(hs[1]) >= 3 && sep > sz * 1.25 && sep < sz * 4.6) this.pair = { x: mid.x, y: mid.y, sep, size: sz };
      const i8 = dist(hs[0][8], hs[1][8]), t4 = dist(hs[0][4], hs[1][4]);
      const hy = (hs[0][8].y + hs[1][8].y) / 2, ty = (hs[0][4].y + hs[1][4].y) / 2;
      // heart hands: index tips meet on top, thumbs meet below, with a gap between the palms
      if (i8 < sz * 0.9 && t4 < sz * 0.9 && ty - hy > sz * 0.3 && sep > sz * 0.75) {
        if (!this.heartT) this.heartT = now;
        if (now - this.heartT > 200) { this.heart = { x: (hs[0][8].x + hs[1][8].x + hs[0][4].x + hs[1][4].x) / 4, y: (hy + ty) / 2, r: Math.max(sz * 1.2, (ty - hy) * 1.1) }; this.heartSeenT = now; }
      } else this.heartT = 0;
      // visual clap: palms rushed together
      const maxD = Math.max(...this.two.map(s => s.d)), cur = sep / sz;
      if (cur > 1.6) this.clapLatch = false;
      if (!this.clapLatch && cur < 1.45 && maxD > 1.8 && this.ready('clap', now, 250)) { this.events.push({ type: 'clap', x: mid.x, y: mid.y, k: 1, audio: false }); this.two = []; this.clapLatch = true; }
    } else {
      // MediaPipe often loses a hand at the instant palms touch: if they were closing fast just before, that was a clap
      const r = this.two;
      if (r.length >= 2) {
        const last = r[r.length - 1], maxD = Math.max(...r.map(s => s.d));
        if (!this.clapLatch && now - last.t < 260 && last.d < 2.3 && maxD - last.d > 0.45 && this.ready('clap', now, 250)) { this.events.push({ type: 'clap', x: last.x, y: last.y, k: 1, audio: false }); this.two = []; this.clapLatch = true; }
      }
      // keep the history through short tracking dropouts; it expires on its own after 600 ms
      while (this.two.length && now - this.two[0].t > 600) this.two.shift();
      if (!this.two.length) this.clapLatch = false;
    }

    // ---------- snap pose per hand (thumb meets middle finger) ----------
    hs.forEach((h, i) => {
      const d = dist(h[4], h[12]) / size(h);
      if (d < 0.5) this.pinchT[i] = now;
      else if (d > 0.8 && now - this.pinchT[i] < 220) this.pinchOpenT[i] = now;
    });

    // ---------- sound: decide clap vs snap from hands + the sound itself ----------
    if (onset) {
      const nearRecently = now - this.lastNear.t < 600;
      const snapHand = hs.findIndex((_, i) => now - this.pinchT[i] < 900);
      const bright = onset.centroid > 3500;
      let as = '';
      if (snapHand >= 0 && !nearRecently) { if (this.ready('snap', now, 400)) { const h = hs[snapHand]; this.events.push({ type: 'snap', x: h[12].x, y: h[12].y, audio: true }); as = 'snap(pose)'; } }
      else if (nearRecently) { if (this.ready('clap', now, 300)) { this.events.push({ type: 'clap', x: this.lastNear.x, y: this.lastNear.y, k: Math.min(1.5, onset.peak * 2.5), audio: true }); as = 'clap(near)'; } }
      else if (hs.length === 1) {
        const h = hs[0], c = palm(h);
        if (bright) { if (this.ready('snap', now, 400)) { this.events.push({ type: 'snap', x: h[12].x, y: h[12].y, audio: true }); as = 'snap(1h)'; } }
        else if (this.ready('clap', now, 300)) { this.events.push({ type: 'clap', x: c.x, y: c.y, k: Math.min(1.5, onset.peak * 2.5), audio: true }); as = 'clap(1h)'; }
      } else if (hs.length === 0 && onset.peak > 0.1) {
        // hands out of view or blurred: trust the sound alone (it's already checked to be a sharp hit)
        const recent = now - this.lastHandsT < 1500, x = recent ? this.lastHandPos.x : W / 2, y = recent ? this.lastHandPos.y : H * 0.6;
        if (bright) { if (this.ready('snap', now, 400)) { this.events.push({ type: 'snap', x, y, audio: true }); as = 'snap(sound)'; } }
        else if (this.ready('clap', now, 300)) { this.events.push({ type: 'clap', x, y, k: Math.min(1.5, onset.peak * 2.5), audio: true }); as = 'clap(sound)'; }
      }
      this.onsets.push({ t: now, f: Math.round(onset.centroid), peak: +onset.peak.toFixed(3), as: as || 'ignored' }); if (this.onsets.length > 30) this.onsets.shift();
    }
    if (!this.micOn) hs.forEach((h, i) => { if (now - this.pinchOpenT[i] < 30 && this.ready('snap', now, 600)) this.events.push({ type: 'snap', x: h[12].x, y: h[12].y, audio: false }); });

    // ---------- fist + wrist twist (palm side / back side) = charge ----------
    this.fist = null;
    // a fist only counts once it has been held steadily (a blurry frame mid-wave can look like one)
    const fh0 = hs.length === 1 || !this.pair ? hs.find(h => isFist(h)) : undefined;
    if (fh0) { if (!this.fistStart) this.fistStart = now; this.fistMiss = 0; }
    else if (hs.length) this.fistStart = 0; // a visible open hand breaks it at once
    else { if (!this.fistMiss) this.fistMiss = now; if (now - this.fistMiss > 120) this.fistStart = 0; } // brief dropouts are tolerated
    const fh = fh0 && this.fistStart && now - this.fistStart > 160 ? fh0 : undefined;
    if (fh) {
      const c = palm(fh), s = size(fh);
      this.fist = { x: c.x, y: c.y, size: s }; this.lastFist = this.fist; this.fistSeenT = now;
      // when the forearm rotates, the index knuckle and pinky knuckle swap sides
      const dx = (fh[5].x - fh[17].x) / s;
      const side = dx > 0.28 ? 1 : dx < -0.28 ? -1 : 0;
      if (side !== 0 && side !== this.fistSide) {
        if (this.fistSide !== 0 && this.ready('twist', now, 120)) this.events.push({ type: 'twist', x: c.x, y: c.y });
        this.fistSide = side;
      }
      this.fistOpenT = 0;
    } else if (this.lastFist && now - this.fistSeenT < 700) {
      // fist just opened into a flat hand = release
      const open = hs.find(h => openCount(h) >= 3);
      if (open && !this.fistOpenT) { this.fistOpenT = now; const c = palm(open); this.events.push({ type: 'release', x: c.x, y: c.y }); }
    } else { this.fistSide = 0; this.lastFist = null; }

    // ---------- wave: fingertips swing side to side (the wrist barely moves when you wave) ----------
    const open = hs.filter(h => openCount(h) >= 3);
    if (open.length >= 1 && !this.pair && !this.heart) {
      const h = open[0], x = (h[8].x + h[12].x + h[16].x) / 3;
      this.waveHist.push({ t: now, x }); this.waveSize = size(h); this.waveSeenT = now;
    }
    while (this.waveHist.length && now - this.waveHist[0].t > 1500) this.waveHist.shift();
    if (now - this.waveSeenT > 450) this.waveHist = []; // hand gone, not just a blurry frame
    if (this.waveHist.length > 4) {
      let rev = 0, dir = 0, ext0 = this.waveHist[0].x; const amp = this.waveSize * 0.22;
      for (const s of this.waveHist) { const d = s.x - ext0; if (dir >= 0 && d < -amp) { if (dir > 0) rev++; dir = -1; ext0 = s.x; } else if (dir <= 0 && d > amp) { if (dir < 0) rev++; dir = 1; ext0 = s.x; } else if ((dir > 0 && s.x > ext0) || (dir < 0 && s.x < ext0)) ext0 = s.x; }
      const h = open[0] ?? hs[0];
      if (rev >= 2 && h && this.ready('wave', now, 2000)) { const p = palm(h); this.events.push({ type: 'wave', x: p.x, y: p.y }); this.waveHist = []; this.lastWaveT = now; }
    }

    // ---------- one finger: "miss you" sign at the chin, otherwise draw ----------
    const pointer = hs.length === 1 && indexOnly(hs[0]) ? hs[0] : null;
    const chin = this.faceBox?.chin;
    let atChin = false;
    if (pointer) {
      const tip = pointer[8], s = size(pointer);
      atChin = !!chin && dist(tip, chin) < s * 0.95;
      if (atChin) { if (!this.missStart) { this.missStart = now; this.missFrom = { ...tip }; } }
      else if (this.missStart && this.missFrom) {
        if (now - this.missStart > 120 && dist(tip, this.missFrom) > s * 0.7 && this.ready('miss', now, 4000)) { this.events.push({ type: 'miss', x: tip.x, y: tip.y }); this.missStart = 0; }
        else if (now - this.missStart > 1800) this.missStart = 0;
      }
    } else if (this.missStart && now - this.missStart > 1800) this.missStart = 0;

    // drawing with hysteresis: needs the pose for a few frames to start, survives short dropouts
    if (pointer && !atChin && !this.missStart) {
      this.drawPose = Math.min(this.drawPose + 1, 10); this.drawLostT = 0;
      const tip = pointer[8];
      if (this.drawPose >= 3) {
        // light extra smoothing on top of the tracker's filter
        this.drawLast = this.drawLast ? { x: this.drawLast.x + (tip.x - this.drawLast.x) * 0.55, y: this.drawLast.y + (tip.y - this.drawLast.y) * 0.55, z: 0 } : { ...tip };
        this.draw = this.drawLast;
      }
    } else {
      if (!this.drawLostT) this.drawLostT = now;
      if (now - this.drawLostT > 160) { this.drawPose = 0; this.drawLast = null; this.draw = null; }
    }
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
    if (this.smile > 0.6) { if (!this.smiling) { this.smiling = true; if (this.ready('smile', now, 3000)) this.events.push({ type: 'smile', x: this.faceBox.cx, y: p[10].y }); } }
    else if (this.smile < 0.3) this.smiling = false;
  }
}
