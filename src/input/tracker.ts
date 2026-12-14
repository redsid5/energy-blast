// Camera + MediaPipe tracking (hands, face mesh, selfie segmentation).
// Landmarks are converted to mirrored screen pixels and smoothed with a One Euro filter.

export type Pt = { x: number; y: number; z: number };
export type Hand = { pts: Pt[]; label: string };
export type Face = { pts: Pt[] };

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/';
const VER = { hands: '0.4.1675469240', face_mesh: '0.4.1633559619', selfie_segmentation: '0.1.1675465747' };

function loadScript(src: string) {
  return new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.crossOrigin = 'anonymous';
    s.onload = () => res(); s.onerror = () => rej(new Error('failed ' + src));
    document.head.appendChild(s);
  });
}

// One Euro filter (Casiez et al.) — low lag when moving fast, low jitter when still.
class OneEuro {
  private x = NaN; private dx = 0; private t = 0;
  constructor(private minCut = 1.4, private beta = 0.012, private dCut = 1.0) {}
  private a(cut: number, dt: number) { const r = 2 * Math.PI * cut * dt; return r / (r + 1); }
  f(v: number, t: number) {
    if (isNaN(this.x)) { this.x = v; this.t = t; return v; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const d = (v - this.x) / dt;
    this.dx += this.a(this.dCut, dt) * (d - this.dx);
    const cut = this.minCut + this.beta * Math.abs(this.dx);
    this.x += this.a(cut, dt) * (v - this.x);
    return this.x;
  }
  reset() { this.x = NaN; this.dx = 0; }
}

class PtFilter {
  fx = new OneEuro(); fy = new OneEuro(); fz = new OneEuro(1, 0.004);
  f(p: Pt, t: number): Pt { return { x: this.fx.f(p.x, t), y: this.fy.f(p.y, t), z: this.fz.f(p.z, t) }; }
  reset() { this.fx.reset(); this.fy.reset(); this.fz.reset(); }
}

export class Tracker {
  video = document.createElement('video');
  hands: Hand[] = [];
  face: Face | null = null;
  maskCanvas = document.createElement('canvas');
  maskVersion = 0;
  private rawCanvas = document.createElement('canvas');
  private ema = new Float32Array(256 * 144);
  private rawFace: { x: number; y: number }[] | null = null; private rawFaceT = 0;
  private out = new ImageData(256, 144);
  camOn = false;
  ready = { hands: false, face: false, seg: false };
  lastHandsT = 0; lastFaceT = 0;
  private filters: PtFilter[][] = [[], []];
  private faceFilters: PtFilter[] = [];
  private mpHands: any; private mpFace: any; private mpSeg: any;
  private frame = 0; private busy = false;
  simUntil = 0;
  bgRemove = true; // when on, the body mask runs every frame so edges stay tight
  W = 1; H = 1;

  constructor() {
    this.video.playsInline = true; this.video.muted = true;
    this.maskCanvas.width = 256; this.maskCanvas.height = 144;
    this.rawCanvas.width = 256; this.rawCanvas.height = 144;
    for (let h = 0; h < 2; h++) for (let i = 0; i < 21; i++) this.filters[h].push(new PtFilter());
  }

  get vw() { return this.video.videoWidth || 1280; }
  get vh() { return this.video.videoHeight || 720; }
  cover() {
    const s = Math.max(this.W / this.vw, this.H / this.vh);
    const w = this.vw * s, h = this.vh * s;
    return { w, h, x: (this.W - w) / 2, y: (this.H - h) / 2 };
  }
  // normalized (unmirrored) -> mirrored screen px
  toScreen(lx: number, ly: number, lz: number): Pt {
    const c = this.cover();
    return { x: this.W - (c.x + lx * c.w), y: c.y + ly * c.h, z: lz * c.w };
  }

  async start() {
    const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 60 } }, audio: false });
    this.video.srcObject = st; await this.video.play(); this.camOn = true;
    const lite = navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
    try {
      await loadScript(`${CDN}hands@${VER.hands}/hands.js`);
      const w = window as any;
      this.mpHands = new w.Hands({ locateFile: (f: string) => `${CDN}hands@${VER.hands}/${f}` });
      this.mpHands.setOptions({ maxNumHands: 2, modelComplexity: lite ? 0 : 1, minDetectionConfidence: 0.6, minTrackingConfidence: 0.55 });
      this.mpHands.onResults((r: any) => this.onHands(r));
    } catch (e) { console.warn(e); }
    try {
      await loadScript(`${CDN}face_mesh@${VER.face_mesh}/face_mesh.js`);
      const w = window as any;
      this.mpFace = new w.FaceMesh({ locateFile: (f: string) => `${CDN}face_mesh@${VER.face_mesh}/${f}` });
      this.mpFace.setOptions({ maxNumFaces: 1, refineLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
      this.mpFace.onResults((r: any) => this.onFace(r));
    } catch (e) { console.warn(e); }
    try {
      await loadScript(`${CDN}selfie_segmentation@${VER.selfie_segmentation}/selfie_segmentation.js`);
      const w = window as any;
      this.mpSeg = new w.SelfieSegmentation({ locateFile: (f: string) => `${CDN}selfie_segmentation@${VER.selfie_segmentation}/${f}` });
      this.mpSeg.setOptions({ modelSelection: lite ? 1 : 0 }); // general model = cleaner edges on desktops
      this.mpSeg.onResults((r: any) => this.onSeg(r));
    } catch (e) { console.warn(e); }
    this.pump();
  }

  private async pump() {
    if (this.video.readyState >= 2 && !this.busy) {
      this.busy = true; this.frame++;
      try {
        if (this.mpHands) await this.mpHands.send({ image: this.video });
        // hands every frame (gestures need it); body mask and face alternate so tracking stays fast
        if (this.mpSeg && this.frame % 2 === 1) await this.mpSeg.send({ image: this.video });
        else if (this.mpFace && this.frame % 4 === 0) await this.mpFace.send({ image: this.video });
      } catch (e) { console.warn(e); }
      this.busy = false;
    }
    requestAnimationFrame(() => this.pump());
  }

  private onHands(r: any) {
    this.ready.hands = true;
    if (performance.now() < this.simUntil) return;
    const t = performance.now() / 1000;
    const lms: any[] = r.multiHandLandmarks || [];
    const hd: any[] = r.multiHandedness || [];
    // keep slot order stable by matching to previous wrist positions
    const raw = lms.map((l, i) => ({ pts: l.map((p: any) => this.toScreen(p.x, p.y, p.z)), label: hd[i]?.label || '' }));
    if (raw.length === 2 && this.hands.length === 2) {
      const d0 = dist(raw[0].pts[0], this.hands[0].pts[0]) + dist(raw[1].pts[0], this.hands[1].pts[0]);
      const d1 = dist(raw[1].pts[0], this.hands[0].pts[0]) + dist(raw[0].pts[0], this.hands[1].pts[0]);
      if (d1 < d0) raw.reverse();
    }
    if (raw.length < this.hands.length) for (let h = raw.length; h < 2; h++) this.filters[h].forEach(f => f.reset());
    this.hands = raw.map((h, hi) => ({ label: h.label, pts: h.pts.map((p: Pt, i: number) => this.filters[hi][i].f(p, t)) }));
    this.lastHandsT = performance.now();
  }

  private onFace(r: any) {
    this.ready.face = true;
    if (performance.now() < this.simUntil) return;
    const t = performance.now() / 1000;
    const f = r.multiFaceLandmarks?.[0];
    if (!f) { this.face = null; this.faceFilters.forEach(x => x.reset()); return; }
    if (!this.faceFilters.length) for (let i = 0; i < f.length; i++) this.faceFilters.push(new PtFilter());
    this.rawFace = f.map((p: any) => ({ x: p.x, y: p.y })); this.rawFaceT = performance.now();
    this.face = { pts: f.map((p: any, i: number) => this.faceFilters[i].f(this.toScreen(p.x, p.y, p.z), t)) };
    this.lastFaceT = performance.now();
  }

  private onSeg(r: any) {
    this.ready.seg = true;
    // Temporal smoothing kills edge flicker: each pixel eases toward the new mask,
    // quickly where it changed a lot (you moved) and slowly where it's just noise.
    const g = this.rawCanvas.getContext('2d', { willReadFrequently: true })!;
    g.clearRect(0, 0, 256, 144);
    g.drawImage(r.segmentationMask, 0, 0, 256, 144);
    const src = g.getImageData(0, 0, 256, 144).data, e = this.ema, o = this.out.data;
    for (let i = 0; i < e.length; i++) {
      const v = src[i * 4 + 3] / 255, d = v - e[i];
      e[i] += d * (Math.abs(d) > 0.45 ? 0.8 : 0.32);
      o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = 255; o[i * 4 + 3] = e[i] * 255;
    }
    const mg = this.maskCanvas.getContext('2d')!;
    mg.putImageData(this.out, 0, 0);
    // never cut the face out: fill the face outline (a little enlarged for hair/ears) into the mask
    if (this.rawFace && performance.now() - this.rawFaceT < 600) {
      const f = this.rawFace; let cx = 0, cy = 0; for (const i of FACE_OVAL) { cx += f[i].x; cy += f[i].y; } cx /= FACE_OVAL.length; cy /= FACE_OVAL.length;
      mg.fillStyle = '#fff'; mg.beginPath();
      FACE_OVAL.forEach((i, k) => { const x = (cx + (f[i].x - cx) * 1.18) * 256, y = (cy + (f[i].y - cy) * 1.22 - 0.012) * 144; k ? mg.lineTo(x, y) : mg.moveTo(x, y); });
      mg.closePath(); mg.fill();
    }
    this.maskVersion++;
  }

  freshHands() { return performance.now() - this.lastHandsT < 350 ? this.hands : []; }
  freshFace() { return performance.now() - this.lastFaceT < 500 ? this.face : null; }

  // test / demo hook: inject landmarks directly in screen px
  sim(hands: Hand[], face?: Face | null) {
    this.simUntil = performance.now() + 800;
    this.hands = hands; this.lastHandsT = performance.now();
    if (face !== undefined) { this.face = face; if (face) this.lastFaceT = performance.now(); }
  }
}

const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

export const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
