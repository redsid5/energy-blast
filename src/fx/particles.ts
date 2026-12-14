import * as THREE from 'three';

// Stateless GPU particles: each particle stores its spawn state once, and the vertex
// shader computes its position for any time t in closed form (drag + gravity, or
// homing toward a target). The CPU never touches a particle after it's emitted.

export type Emit = {
  x: number; y: number; vx?: number; vy?: number; drag?: number; g?: number;
  life: number; size: number; color: [number, number, number, number?];
  kind?: number; // 0 glow, 1 sprite, 2 homing glow (text), 3 twinkle glow
  spin?: number; atlas?: number; tx?: number; ty?: number; delay?: number;
};

const vert = /* glsl */ `
attribute vec3 aP0;   // x, y, kind
attribute vec3 aV;    // vx, vy, drag
attribute vec4 aT;    // birth, life, size, gravity
attribute vec4 aC;    // rgba (rgb may be > 1 for bloom)
attribute vec4 aX;    // spin, atlas, tx, ty
uniform float uTime; uniform float uDPR;
varying vec4 vC; varying float vKind; varying float vRot; varying float vAtlas; varying float vFade;
void main(){
  float t = uTime - aT.x;
  if (t < 0.0 || t > aT.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float u = t / aT.y;
  vec2 p;
  float kind = aP0.z;
  if (kind > 1.5 && kind < 2.5) {
    float e = 1.0 - exp(-4.2 * t);
    p = mix(aP0.xy, aX.zw, e) + vec2(sin(uTime*2.0 + aX.x*7.0), cos(uTime*2.3 + aX.x*5.0)) * 0.8 * e;
  } else {
    float k = aV.z;
    float f = k > 0.001 ? (1.0 - exp(-k * t)) / k : t;
    p = aP0.xy + aV.xy * f + vec2(0.0, 0.5 * aT.w * t * t);
  }
  float fade = 1.0 - smoothstep(0.65, 1.0, u);
  if (kind > 1.5 && kind < 2.5) fade = 1.0 - smoothstep(0.85, 1.0, u);
  float tw = 1.0;
  if (kind > 2.5) tw = 0.55 + 0.45 * abs(sin(uTime * 7.0 + aX.x * 40.0));
  if (kind > 1.5 && kind < 2.5 && t > 1.2) tw = 0.75 + 0.25 * abs(sin(uTime * 4.0 + aX.x * 30.0));
  vC = aC; vC.a *= fade * tw; vKind = kind; vRot = aX.x * t + (kind > 0.5 && kind < 1.5 ? 0.35 * sin(uTime * 3.0 + aX.x * 11.0) : 0.0); vAtlas = aX.y; vFade = fade;
  float pop = clamp(t / 0.28, 0.0, 1.0); pop = 1.0 + 2.70158 * pow(pop - 1.0, 3.0) + 1.70158 * pow(pop - 1.0, 2.0); // ease-out-back
  float size = aT.z * (kind > 0.5 && kind < 1.5 ? pop * (0.92 + 0.08 * sin(uTime * 6.0 + aX.x * 9.0)) : (0.55 + 0.45 * (1.0 - u)));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, -p.y, 0.0, 1.0);
  gl_PointSize = size * uDPR;
}`;

const frag = /* glsl */ `
uniform sampler2D uAtlas;
varying vec4 vC; varying float vKind; varying float vRot; varying float vAtlas; varying float vFade;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  if (vKind > 0.5 && vKind < 1.5) {
    float c = cos(vRot), s = sin(vRot);
    vec2 r = vec2(c*q.x - s*q.y, s*q.x + c*q.y) + 0.5;
    if (r.x < 0.0 || r.y < 0.0 || r.x > 1.0 || r.y > 1.0) discard;
    float col = mod(vAtlas, 4.0), row = floor(vAtlas / 4.0);
    vec4 tex = texture2D(uAtlas, vec2((col + r.x) / 4.0, 1.0 - (row + r.y) / 4.0));
    if (tex.a < 0.02) discard;
    gl_FragColor = vec4(tex.rgb * vC.rgb, tex.a * vC.a);
  } else {
    float d = dot(q, q);
    float a = 0.35 * exp(-d * 30.0) + exp(-d * 140.0);
    gl_FragColor = vec4(vC.rgb * a * vC.a, 1.0);
  }
}`;

export class Particles {
  points: THREE.Points;
  private n: number; private i = 0;
  private P0: Float32Array; private V: Float32Array; private Tm: Float32Array; private C: Float32Array; private X: Float32Array;
  private geo: THREE.BufferGeometry;
  private dirtyLo = Infinity; private dirtyHi = -1; private wrapLo = -1; private full = false;
  mat: THREE.ShaderMaterial;
  time = 0;

  constructor(n: number, additive: boolean, atlas: THREE.Texture | null) {
    this.n = n;
    this.P0 = new Float32Array(n * 3); this.V = new Float32Array(n * 3); this.Tm = new Float32Array(n * 4); this.C = new Float32Array(n * 4); this.X = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) this.Tm[i * 4] = -1e9;
    this.geo = new THREE.BufferGeometry();
    const mk = (a: Float32Array, s: number) => { const b = new THREE.BufferAttribute(a, s); b.setUsage(THREE.DynamicDrawUsage); return b; };
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.geo.setAttribute('aP0', mk(this.P0, 3)); this.geo.setAttribute('aV', mk(this.V, 3)); this.geo.setAttribute('aT', mk(this.Tm, 4)); this.geo.setAttribute('aC', mk(this.C, 4)); this.geo.setAttribute('aX', mk(this.X, 4));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthTest: false, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uTime: { value: 0 }, uDPR: { value: 1 }, uAtlas: { value: atlas } },
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
  }

  emit(e: Emit) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    // ring wrapped mid-frame: remember the tail range so only the touched parts get uploaded
    if (i === 0 && this.dirtyHi >= 0) { this.wrapLo = this.dirtyLo; this.dirtyLo = Infinity; this.dirtyHi = -1; }
    const k = e.kind ?? 0;
    this.P0.set([e.x, e.y, k], i * 3);
    this.V.set([e.vx ?? 0, e.vy ?? 0, e.drag ?? 0], i * 3);
    this.Tm.set([this.time + (e.delay ?? 0), e.life, e.size, e.g ?? 0], i * 4);
    const c = e.color; this.C.set([c[0], c[1], c[2], c[3] ?? 1], i * 4);
    this.X.set([e.spin ?? Math.random(), e.atlas ?? 0, e.tx ?? e.x, e.ty ?? e.y], i * 4);
    if (i < this.dirtyLo) this.dirtyLo = i; if (i > this.dirtyHi) this.dirtyHi = i;
  }

  update(time: number, dpr: number) {
    this.time = time; this.mat.uniforms.uTime.value = time; this.mat.uniforms.uDPR.value = dpr;
    if (this.dirtyHi < 0 && this.wrapLo < 0 && !this.full) return;
    const ranges: [number, number][] = [];
    if (this.full) ranges.push([0, this.n - 1]);
    else { if (this.wrapLo >= 0) ranges.push([this.wrapLo, this.n - 1]); if (this.dirtyHi >= 0) ranges.push([this.dirtyLo, this.dirtyHi]); }
    for (const [name, s] of [['aP0', 3], ['aV', 3], ['aT', 4], ['aC', 4], ['aX', 4]] as const) {
      const a = this.geo.getAttribute(name) as THREE.BufferAttribute;
      a.clearUpdateRanges(); for (const [lo, hi] of ranges) a.addUpdateRange(lo * s, (hi - lo + 1) * s); a.needsUpdate = true;
    }
    this.dirtyLo = Infinity; this.dirtyHi = -1; this.wrapLo = -1; this.full = false;
  }
  clear() { for (let i = 0; i < this.n; i++) this.Tm[i * 4] = -1e9; this.full = true; }
}

// colours as HDR rgb triplets (values > 1 bloom)
export const hex = (h: string, k = 1): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255 * k, ((n >> 8) & 255) / 255 * k, (n & 255) / 255 * k];
};
