import * as THREE from 'three';

// A bouquet of lilies drawn as glowing points joined by thin lines of light.
// Geometry is built in 3D every frame (petals open, sway and slowly turn), then
// projected into screen space around the hand that holds it.

type V3 = [number, number, number];
const MAXP = 2600, MAXL = 2600;

const ptVert = /* glsl */ `
attribute vec3 aCol; attribute float aSize; attribute float aAlpha;
uniform float uDPR; varying vec3 vCol; varying float vA;
void main(){ vCol = aCol; vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uDPR; }`;
const ptFrag = /* glsl */ `
varying vec3 vCol; varying float vA;
void main(){ vec2 q = gl_PointCoord - 0.5; float d = dot(q, q); float a = 0.3 * exp(-d * 26.0) + exp(-d * 150.0); gl_FragColor = vec4(vCol * a * vA, 1.0); }`;

export class Lily {
  group = new THREE.Group();
  private pPos = new Float32Array(MAXP * 3); private pCol = new Float32Array(MAXP * 3); private pSize = new Float32Array(MAXP); private pA = new Float32Array(MAXP);
  private lPos = new Float32Array(MAXL * 2 * 3); private lCol = new Float32Array(MAXL * 2 * 3);
  private pGeo = new THREE.BufferGeometry(); private lGeo = new THREE.BufferGeometry();
  private pMat: THREE.ShaderMaterial; private np = 0; private nl = 0;
  vis = 0; open = 0; t = 0; private wasDrawn = false;
  // where to draw: grip point (screen px), bouquet "up" direction, scale (px per unit)
  gx = 0; gy = 0; ux = 0; uy = -1; scale = 100;
  tips: { x: number; y: number }[] = [];

  constructor() {
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.pGeo.setAttribute('aCol', new THREE.BufferAttribute(this.pCol, 3));
    this.pGeo.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1));
    this.pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.pA, 1));
    this.pMat = new THREE.ShaderMaterial({ vertexShader: ptVert, fragmentShader: ptFrag, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uDPR: { value: 1 } } });
    const pts = new THREE.Points(this.pGeo, this.pMat); pts.frustumCulled = false;
    this.lGeo.setAttribute('position', new THREE.BufferAttribute(this.lPos, 3));
    this.lGeo.setAttribute('color', new THREE.BufferAttribute(this.lCol, 3));
    const lines = new THREE.LineSegments(this.lGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
    lines.frustumCulled = false;
    this.group.add(lines, pts); this.group.renderOrder = 11;
  }

  // ---------- projection: local bouquet space (y = up the stems) -> screen ----------
  private yaw = 0;
  private proj(p: V3): [number, number, number] {
    // slow turn around the stem axis gives a real 3D feel
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const x = p[0] * c + p[2] * s, z = -p[0] * s + p[2] * c, y = p[1];
    // tilt toward the camera so the flowers face you
    const tc = Math.cos(0.5), ts = Math.sin(0.5);
    const y2 = y * tc - z * ts, z2 = y * ts + z * tc;
    const persp = 1 + z2 * 0.18;
    const rx = -this.uy, ry = this.ux; // right vector (perpendicular to up)
    const X = this.gx + (x * rx + y2 * this.ux) * this.scale * persp;
    const Y = this.gy + (x * ry + y2 * this.uy) * this.scale * persp;
    return [X, Y, z2];
  }
  private pt(p: V3, col: V3, size: number, a: number) {
    if (this.np >= MAXP) return; const [X, Y, z] = this.proj(p); const i = this.np++;
    const depth = 0.75 + 0.25 * Math.max(-1, Math.min(1, z));
    this.pPos.set([X, -Y, 0], i * 3); this.pCol.set(col, i * 3); this.pSize[i] = size * depth; this.pA[i] = a * this.vis * depth;
  }
  private line(a: V3, b: V3, col: V3, k: number) {
    if (this.nl >= MAXL) return; const A = this.proj(a), B = this.proj(b), i = this.nl++;
    const v = k * this.vis;
    this.lPos.set([A[0], -A[1], 0, B[0], -B[1], 0], i * 6); this.lCol.set([col[0] * v, col[1] * v, col[2] * v, col[0] * v, col[1] * v, col[2] * v], i * 6);
  }
  private poly(ps: V3[], col: V3, k: number, ptSize: number, ptA: number, ptCol?: V3) {
    for (let i = 0; i < ps.length; i++) { if (i) this.line(ps[i - 1], ps[i], col, k); this.pt(ps[i], ptCol ?? col, ptSize, ptA); }
  }

  // ---------- one lily: 6 recurved petals, freckles, stamens, pistil ----------
  private flower(base: V3, axis: V3, rot: number, size: number, open: number, petalCol: V3, coreCol: V3) {
    // local frame around the flower axis
    const ay = norm(axis), ref: V3 = Math.abs(ay[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const ax = norm(cross(ref, ay)), az = cross(ay, ax);
    const W = (u: number, v: number, w: number): V3 => [base[0] + ax[0] * u + ay[0] * v + az[0] * w, base[1] + ax[1] * u + ay[1] * v + az[1] * w, base[2] + ax[2] * u + ay[2] * v + az[2] * w];
    const L = size, spread = 0.12 + 0.88 * open, curl = 0.2 + 0.9 * open;
    const N = 16;
    for (let i = 0; i < 6; i++) {
      const a = rot + i * Math.PI / 3 + (i % 2 ? 0.06 : 0), dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
      const len = L * (i % 2 ? 0.94 : 1);
      const mid: V3[] = [], left: V3[] = [], right: V3[] = [];
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        // goes up and out, then the tip curls back (lily recurve)
        const r = len * spread * (t * 0.95), up = len * (0.9 * t - curl * 0.75 * t * t * t);
        const w = len * 0.2 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.75) * (1 - 0.25 * t);
        const cup = w * 0.25;
        const m: V3 = W(dx * r, up, dz * r);
        mid.push(m); left.push(W(dx * r + sx * w, up + cup, dz * r + sz * w)); right.push(W(dx * r - sx * w, up + cup, dz * r - sz * w));
      }
      const edge = [...left, ...right.slice().reverse()];
      const tipGlow: V3 = [petalCol[0] * 1.15, petalCol[1] * 1.15, petalCol[2] * 1.15];
      this.poly(edge, petalCol, 0.55, 5.5, 0.9, tipGlow);
      this.poly(mid, [petalCol[0] * 0.6, petalCol[1] * 0.45, petalCol[2] * 0.55], 0.35, 3.5, 0.55);
      // a couple of cross ribs so the petal reads as a surface
      for (const k of [4, 8, 12]) this.line(left[k], right[k], petalCol, 0.18);
      // freckles near the throat
      for (let f = 0; f < 3; f++) { const t = 0.18 + f * 0.09, k = Math.round(t * N); const m = mid[k], l = left[k]; this.pt([m[0] * 0.6 + l[0] * 0.4, m[1] * 0.6 + l[1] * 0.4, m[2] * 0.6 + l[2] * 0.4], [1.3, 0.3, 0.55], 4, 0.9); }
      if (i === 0) this.tips.push({ x: this.proj(mid[N])[0], y: this.proj(mid[N])[1] });
    }
    // stamens with anthers, and the pistil
    for (let i = 0; i < 6; i++) {
      const a = rot + 0.5 + i * Math.PI / 3, dx = Math.cos(a), dz = Math.sin(a);
      const pts: V3[] = []; for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push(W(dx * L * 0.32 * t * open, L * 0.62 * t, dz * L * 0.32 * t * open)); }
      this.poly(pts, [0.55, 0.9, 0.55], 0.4, 2.5, 0.5);
      this.pt(pts[5], coreCol, 9, 1);
    }
    const pis: V3[] = []; for (let k = 0; k <= 5; k++) pis.push(W(0, L * 0.7 * k / 5, 0)); this.poly(pis, [0.6, 1.0, 0.7], 0.45, 2.5, 0.5);
    this.pt(pis[5], [0.9, 1.6, 0.9], 8, 1);
  }

  private bud(base: V3, axis: V3, size: number) {
    const ay = norm(axis), ref: V3 = [1, 0, 0], ax = norm(cross(ref, ay)), az = cross(ay, ax);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094, dx = Math.cos(a), dz = Math.sin(a), pts: V3[] = [];
      for (let k = 0; k <= 10; k++) { const t = k / 10, r = size * 0.18 * Math.sin(Math.PI * t), up = size * t;
        pts.push([base[0] + ax[0] * dx * r + ay[0] * up + az[0] * dz * r, base[1] + ax[1] * dx * r + ay[1] * up + az[1] * dz * r, base[2] + ax[2] * dx * r + ay[2] * up + az[2] * dz * r]); }
      this.poly(pts, [1.2, 0.75, 0.95], 0.5, 4, 0.8);
    }
  }

  private stem(from: V3, to: V3, bend: number, col: V3): V3[] {
    const pts: V3[] = [], mid: V3 = [(from[0] + to[0]) / 2 + bend, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
    for (let k = 0; k <= 14; k++) { const t = k / 14, u = 1 - t; pts.push([u * u * from[0] + 2 * u * t * mid[0] + t * t * to[0], u * u * from[1] + 2 * u * t * mid[1] + t * t * to[1], u * u * from[2] + 2 * u * t * mid[2] + t * t * to[2]]); }
    for (let k = 1; k < pts.length; k++) this.line(pts[k - 1], pts[k], col, 0.45);
    for (let k = 0; k < pts.length; k += 2) this.pt(pts[k], col, 3, 0.45);
    return pts;
  }
  private leaf(from: V3, dir: V3, len: number, side: number) {
    const L: V3[] = [], R: V3[] = [];
    for (let k = 0; k <= 12; k++) { const t = k / 12, w = len * 0.12 * Math.sin(Math.PI * t), droop = -len * 0.25 * t * t;
      const c: V3 = [from[0] + dir[0] * len * t, from[1] + dir[1] * len * t + droop, from[2] + dir[2] * len * t];
      L.push([c[0] - side * w * 0.3, c[1] + w, c[2] + w * 0.4]); R.push([c[0] + side * w * 0.3, c[1] - w, c[2] - w * 0.4]); }
    this.poly([...L, ...R.reverse()], [0.25, 0.95, 0.55], 0.4, 3, 0.55);
  }

  update(dt: number, dpr: number) {
    this.t += dt; this.np = 0; this.nl = 0; this.tips = [];
    if (this.vis > 0.01) {
      this.yaw = Math.sin(this.t * 0.35) * 0.55;
      const sway = Math.sin(this.t * 1.3) * 0.06, o = this.open;
      const stemCol: V3 = [0.35, 1.1, 0.6];
      // stems gather at the grip (0,0,0) and poke out below the hand
      this.stem([0, -0.55, 0], [0, 0, 0], 0, stemCol);
      const heads: { tip: V3; axis: V3; rot: number; size: number; delay: number; col: V3 }[] = [
        { tip: [0.05 + sway, 1.75, 0.05], axis: [0.05, 1, 0.25], rot: 0.2, size: 0.62, delay: 0, col: [1.55, 1.25, 1.45] },
        { tip: [-0.62 + sway, 1.35, 0.15], axis: [-0.55, 0.9, 0.3], rot: 1.1, size: 0.5, delay: 0.25, col: [1.6, 0.85, 1.2] },
        { tip: [0.66 + sway, 1.3, -0.05], axis: [0.6, 0.85, 0.25], rot: 2.0, size: 0.5, delay: 0.4, col: [1.45, 1.1, 1.6] },
      ];
      for (const h of heads) {
        this.stem([0, 0, 0], h.tip, h.tip[0] * -0.2, stemCol);
        const oo = Math.max(0, Math.min(1, (o - h.delay) / (1 - h.delay)));
        this.flower(h.tip, h.axis, h.rot + this.t * 0.05, h.size, ease(oo), h.col, [1.9, 1.25, 0.35]);
      }
      const bt: V3 = [-0.2 + sway, 1.95, -0.25]; this.stem([0, 0, 0], bt, 0.1, stemCol); this.bud(bt, [-0.15, 1, -0.1], 0.38);
      this.leaf([0, 0.35, 0], norm([0.8, 0.55, 0.2]), 0.85, 1); this.leaf([0, 0.25, 0], norm([-0.8, 0.5, 0.15]), 0.75, -1);
    }
    // upload only what was drawn (and nothing at all while hidden)
    if (this.np || this.nl || this.wasDrawn) for (const g of [this.pGeo, this.lGeo]) for (const k of Object.keys(g.attributes)) { const a = g.getAttribute(k) as THREE.BufferAttribute; const n = (g === this.pGeo ? this.np : this.nl * 2) * a.itemSize; a.clearUpdateRanges(); if (n) a.addUpdateRange(0, n); a.needsUpdate = n > 0; }
    this.wasDrawn = this.np > 0 || this.nl > 0;
    this.pGeo.setDrawRange(0, this.np); this.lGeo.setDrawRange(0, this.nl * 2);
    this.pMat.uniforms.uDPR.value = dpr;
  }
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
