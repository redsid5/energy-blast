import * as THREE from 'three';

// The heart you make with your hands: glowing outlines of light that beat with a
// heartbeat, slowly filling with a constellation of tiny stars as you hold it.

const MAXP = 1400, MAXL = 1400;
const ptVert = /* glsl */ `
attribute vec3 aCol; attribute float aSize; attribute float aAlpha;
uniform float uDPR; varying vec3 vCol; varying float vA;
void main(){ vCol = aCol; vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uDPR; }`;
const ptFrag = /* glsl */ `
varying vec3 vCol; varying float vA;
void main(){ vec2 q = gl_PointCoord - 0.5; float d = dot(q, q); float a = 0.3 * exp(-d * 24.0) + exp(-d * 150.0); gl_FragColor = vec4(vCol * a * vA, 1.0); }`;

// classic heart curve, normalised to about [-1, 1], y down (screen space)
export function heartXY(t: number): [number, number] {
  const x = 16 * Math.pow(Math.sin(t), 3), y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
  return [x / 16, (y + 2.5) / 16];
}
function inside(px: number, py: number) {
  // ray-cast against a sampled outline
  let c = false; const N = 80;
  for (let i = 0, j = N - 1; i < N; j = i++) {
    const [xi, yi] = heartXY((i / N) * Math.PI * 2), [xj, yj] = heartXY((j / N) * Math.PI * 2);
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export class HeartGlow {
  group = new THREE.Group();
  private pPos = new Float32Array(MAXP * 3); private pCol = new Float32Array(MAXP * 3); private pSize = new Float32Array(MAXP); private pA = new Float32Array(MAXP);
  private lPos = new Float32Array(MAXL * 6); private lCol = new Float32Array(MAXL * 6);
  private pGeo = new THREE.BufferGeometry(); private lGeo = new THREE.BufferGeometry();
  private pMat: THREE.ShaderMaterial; private np = 0; private nl = 0; private drawn = false;
  private stars: { x: number; y: number; th: number; tw: number; nb: number }[] = [];
  vis = 0; beat = 0; fill = 0; t = 0;
  x = 0; y = 0; r = 100;

  constructor() {
    const P = this.pGeo, L = this.lGeo;
    P.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3)); P.setAttribute('aCol', new THREE.BufferAttribute(this.pCol, 3));
    P.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1)); P.setAttribute('aAlpha', new THREE.BufferAttribute(this.pA, 1));
    this.pMat = new THREE.ShaderMaterial({ vertexShader: ptVert, fragmentShader: ptFrag, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uDPR: { value: 1 } } });
    const pts = new THREE.Points(P, this.pMat); pts.frustumCulled = false;
    L.setAttribute('position', new THREE.BufferAttribute(this.lPos, 3)); L.setAttribute('color', new THREE.BufferAttribute(this.lCol, 3));
    const lines = new THREE.LineSegments(L, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
    lines.frustumCulled = false;
    this.group.add(lines, pts); this.group.renderOrder = 12;
    // constellation inside the heart: stars appear one by one as you hold the pose
    while (this.stars.length < 110) { const x = Math.random() * 2 - 1, y = Math.random() * 2 - 1.1; if (inside(x, y)) this.stars.push({ x: x * 0.86, y: y * 0.86, th: Math.random(), tw: Math.random() * 6.28, nb: -1 }); }
    this.stars.sort((a, b) => a.th - b.th);
    this.stars.forEach((s, i) => { let best = 1e9; for (let j = 0; j < i; j++) { const d = Math.hypot(s.x - this.stars[j].x, s.y - this.stars[j].y); if (d < best) { best = d; s.nb = j; } } if (best > 0.45) s.nb = -1; });
  }

  private yaw = 0;
  private P(x: number, y: number, k: number): [number, number] {
    const c = Math.cos(this.yaw); const z = x * Math.sin(this.yaw);
    const s = this.r * k * (1 + z * 0.08);
    return [this.x + x * c * s, this.y + y * s];
  }
  private pt(X: number, Y: number, col: number[], size: number, a: number) {
    if (this.np >= MAXP) return; const i = this.np++;
    this.pPos.set([X, -Y, 0], i * 3); this.pCol.set(col, i * 3); this.pSize[i] = size; this.pA[i] = a * this.vis;
  }
  private line(a: [number, number], b: [number, number], col: number[], al: number) {
    if (this.nl >= MAXL) return; const i = this.nl++, k = al * this.vis;
    this.lPos.set([a[0], -a[1], 0, b[0], -b[1], 0], i * 6); this.lCol.set([col[0] * k, col[1] * k, col[2] * k, col[0] * k, col[1] * k, col[2] * k], i * 6);
  }

  update(dt: number, dpr: number) {
    this.t += dt; this.np = 0; this.nl = 0;
    this.beat = Math.max(0, this.beat - dt * 2.2);
    if (this.vis > 0.01) {
      this.yaw = Math.sin(this.t * 0.7) * 0.35;
      const pulse = 1 + 0.13 * Math.pow(this.beat, 1.5), glow = 1 + this.beat * 0.9;
      // three outlines: the outer one is solid, inner ones are softer echoes
      const layers = [{ k: 1.0, a: 1, col: [2.3, 0.55, 1.25], n: 96 }, { k: 0.8, a: 0.5, col: [1.9, 0.8, 1.5], n: 72 }, { k: 0.6, a: 0.28, col: [1.6, 1.0, 1.6], n: 54 }];
      for (const L of layers) {
        const k = L.k * pulse * (0.85 + 0.15 * this.vis); let prev: [number, number] | null = null, first: [number, number] | null = null;
        for (let i = 0; i < L.n; i++) {
          const [hx, hy] = heartXY((i / L.n) * Math.PI * 2), p = this.P(hx, hy, k);
          if (prev) this.line(prev, p, L.col.map(c => c * glow), 0.55 * L.a); else first = p;
          if (i % 2 === 0) this.pt(p[0], p[1], L.col.map(c => c * glow), (L.k === 1 ? 7 : 5) + this.beat * 4, 0.8 * L.a);
          prev = p;
        }
        if (prev && first) this.line(prev, first, L.col.map(c => c * glow), 0.55 * L.a);
      }
      // the constellation filling in
      this.stars.forEach((s, i) => {
        if (s.th > this.fill) return;
        const p = this.P(s.x, s.y, pulse), tw = 0.6 + 0.4 * Math.sin(this.t * 2.2 + s.tw), age = Math.min(1, (this.fill - s.th) * 8);
        this.pt(p[0], p[1], i % 3 ? [2.0, 1.6, 1.9] : [2.2, 0.9, 1.4], (5 + 10 * age * (1 - age) * 4) * (0.85 + this.beat * 0.5), tw * age);
      });
    }
    if (this.np || this.nl || this.drawn) for (const g of [this.pGeo, this.lGeo]) for (const k of Object.keys(g.attributes)) { const a = g.getAttribute(k) as THREE.BufferAttribute; const n = (g === this.pGeo ? this.np : this.nl * 2) * a.itemSize; a.clearUpdateRanges(); if (n) a.addUpdateRange(0, n); a.needsUpdate = n > 0; }
    this.drawn = this.np > 0 || this.nl > 0;
    this.pGeo.setDrawRange(0, this.np); this.lGeo.setDrawRange(0, this.nl * 2);
    this.pMat.uniforms.uDPR.value = dpr;
  }
}
