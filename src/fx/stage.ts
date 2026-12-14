import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Particles } from './particles';
import { makeAtlas } from './atlas';
import type { Tracker } from '../input/tracker';

const NOISE = /* glsl */ `
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*n2(p); p*=2.03; a*=0.5; } return v; }`;

// ---------- full-screen video compositor ----------
const videoFrag = /* glsl */ `
uniform sampler2D uVideo; uniform sampler2D uMask; uniform float uHasVideo; uniform float uHasMask;
uniform vec4 uCover; // scaleX, scaleY, offX, offY in uv space
uniform float uTime, uAura, uNight, uPink, uWarm, uBgOff, uRim; uniform vec3 uAuraCol, uRimCol; uniform vec2 uRes;
varying vec2 vUv;
${NOISE}
vec2 vuv(vec2 uv){ vec2 s = vec2(1.0 - uv.x, 1.0 - uv.y); vec2 v = (s - uCover.zw) / uCover.xy; return vec2(v.x, 1.0 - v.y); }
float mask(vec2 uv){ vec2 v = vuv(uv); if (v.x<0.0||v.y<0.0||v.x>1.0||v.y>1.0) return 0.0; return texture2D(uMask, v).a; }
// soft, feathered person mask (9-tap gaussian on the temporally smoothed mask)
float personMask(vec2 uv){
  vec2 px = vec2(2.0) / uRes; float m = mask(uv) * 0.25;
  m += (mask(uv + vec2(px.x, 0.0)) + mask(uv - vec2(px.x, 0.0)) + mask(uv + vec2(0.0, px.y)) + mask(uv - vec2(0.0, px.y))) * 0.125;
  m += (mask(uv + px) + mask(uv - px) + mask(uv + vec2(px.x, -px.y)) + mask(uv + vec2(-px.x, px.y))) * 0.0625;
  return smoothstep(0.26, 0.64, m);
}
// how far inside the body a pixel is (for rim light)
float innerEdge(vec2 uv, float pm){
  float w = 0.0; vec2 asp = vec2(uRes.y / uRes.x, 1.0) * 0.016;
  for (int i = 0; i < 8; i++) { float a = float(i) * 0.785; w += mask(uv + vec2(cos(a), sin(a)) * asp); }
  return pm * clamp(1.0 - (w / 8.0) * 1.12, 0.0, 1.0);
}
// replacement background: cinematic night sky with aurora, milky way, shooting stars and misty mountains
vec3 sky(vec2 uv){
  float t = uTime, asp = uRes.x / uRes.y; vec2 p = vec2(uv.x * asp, uv.y);
  vec3 c = mix(vec3(0.10, 0.035, 0.11), vec3(0.018, 0.02, 0.07), smoothstep(0.1, 0.45, uv.y));
  c = mix(c, vec3(0.003, 0.004, 0.016), smoothstep(0.45, 1.0, uv.y));
  // milky way
  float band = exp(-pow((uv.y - 0.66 - 0.22 * (uv.x - 0.5)) * 4.5, 2.0));
  float neb = fbm(p * 2.6 + vec2(t * 0.004, 0.0)), neb2 = fbm(p * 6.5 - vec2(t * 0.006, t * 0.002));
  c += band * (vec3(0.11, 0.07, 0.17) * neb + vec3(0.04, 0.08, 0.15) * neb2 * neb * 1.4);
  c -= band * 0.05 * smoothstep(0.55, 0.75, fbm(p * 9.0 + 3.0));   // dust lanes
  // aurora curtains
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float y0 = 0.56 + fi * 0.075 + 0.05 * sin(p.x * 1.6 + t * 0.12 + fi * 2.1) + 0.05 * fbm(vec2(p.x * 1.8 + t * 0.04, fi * 3.0));
    float d = uv.y - y0;
    float curtain = smoothstep(-0.012, 0.004, d) * exp(-max(d, 0.0) * (11.0 + fi * 3.0));
    float rays = 0.35 + 0.65 * fbm(vec2(p.x * 22.0 + t * 0.25 + fi * 7.0, uv.y * 1.5 - t * 0.05));
    vec3 ac = mix(vec3(0.15, 1.0, 0.65), vec3(0.85, 0.3, 1.0), fi * 0.5);
    c += ac * curtain * rays * (0.13 + 0.06 * sin(t * 0.35 + fi * 1.7)) * smoothstep(0.25, 0.5, uv.y);
  }
  // stars, two layers, twinkling
  for (int L = 0; L < 2; L++) {
    float sc = L == 0 ? 2.5 : 1.4; vec2 g = uv * uRes / (sc * 2.2); vec2 cell = floor(g);
    float r = h(cell + float(L) * 17.0);
    float th = L == 0 ? 0.975 : 0.992;
    if (r > th) { vec2 o = vec2(h(cell + 3.1), h(cell + 7.7)) - 0.5; float d = length(fract(g) - 0.5 - o * 0.6);
      float tw = 0.6 + 0.4 * sin(t * (1.0 + r * 5.0) + r * 60.0);
      vec3 sc3 = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.85, 0.7), h(cell + 1.3));
      c += sc3 * smoothstep(0.32, 0.0, d) * tw * (r - th) / (1.0 - th) * (L == 0 ? 1.0 : 1.8) * smoothstep(0.22, 0.55, uv.y); }
  }
  // shooting star every ~6s
  float ph = fract(t / 6.0), cyc = floor(t / 6.0);
  if (ph < 0.14) {
    vec2 a0 = vec2((0.25 + 0.65 * h(vec2(cyc, 1.0))) * asp, 0.78 + 0.16 * h(vec2(cyc, 2.0)));
    vec2 dir = normalize(vec2(-1.0, -0.42)); vec2 head = a0 + dir * (ph / 0.14) * 0.55, tail = head - dir * 0.2;
    vec2 pa = p - tail, ba = head - tail; float hh = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    c += vec3(0.85, 0.92, 1.0) * exp(-length(pa - ba * hh) * 700.0) * hh * hh * (1.0 - ph / 0.14) * 2.0;
  }
  // misty mountains with warm village lights
  float r1 = 0.2 + 0.075 * fbm(vec2(p.x * 1.3, 3.0)) + 0.02 * n2(vec2(p.x * 9.0, 1.0));
  float r2 = 0.12 + 0.05 * fbm(vec2(p.x * 2.6 + 10.0, 7.0));
  c += vec3(0.32, 0.1, 0.26) * exp(-max(uv.y - r1, 0.0) * 16.0) * 0.22;           // horizon glow
  if (uv.y < r1) {
    c = mix(c, vec3(0.016, 0.014, 0.04), 0.9) + vec3(0.06, 0.03, 0.08) * smoothstep(r1 - 0.06, r1, uv.y) * 0.5;
    vec2 lg = vec2(p.x * 60.0, uv.y * 110.0); vec2 lc = floor(lg);
    if (h(lc) > 0.985 && uv.y < r1 - 0.01 && uv.y > r2) c += vec3(1.0, 0.7, 0.35) * smoothstep(0.35, 0.0, length(fract(lg) - 0.5)) * (0.6 + 0.4 * sin(t * 2.0 + h(lc) * 30.0)) * 0.8;
  }
  float mist = fbm(vec2(p.x * 2.0 - t * 0.02, uv.y * 6.0));
  c += vec3(0.07, 0.05, 0.1) * mist * smoothstep(r1 + 0.04, r2, uv.y) * 0.6;
  if (uv.y < r2) c = mix(c, vec3(0.006, 0.005, 0.014), 0.94);
  return c;
}
void main(){
  vec2 uv = vUv;
  vec3 col;
  float m = 0.0;
  if (uHasVideo > 0.5) {
    vec2 vt = vuv(uv), tp = vec2(1.0) / uRes * 0.9;
    col = texture2D(uVideo, vt).rgb;
    vec3 bl = (texture2D(uVideo, vt + vec2(tp.x, 0.0)).rgb + texture2D(uVideo, vt - vec2(tp.x, 0.0)).rgb + texture2D(uVideo, vt + vec2(0.0, tp.y)).rgb + texture2D(uVideo, vt - vec2(0.0, tp.y)).rgb) * 0.25;
    col = max(col + (col - bl) * 0.45, 0.0); // unsharp mask for a crisper image
    // gentle grade: lift contrast, cool shadows, warm highlights
    col = mix(col, smoothstep(0.02, 1.0, col), 0.35);
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col += vec3(-0.012, 0.0, 0.025) * (1.0 - l) + vec3(0.03, 0.012, -0.01) * l;
    col = min(col, vec3(0.92)); // camera pixels never act as light sources (only effects bloom)
  } else {
    float v = 1.0 - length((uv - vec2(0.5, 0.42)) * vec2(1.0, 1.25));
    col = mix(vec3(0.01, 0.015, 0.04), vec3(0.08, 0.11, 0.26), clamp(v, 0.0, 1.0));
    col += 0.03 * fbm(uv * 3.0 + uTime * 0.02);
    col = col * col * 1.6; // authored in sRGB-ish space -> linear
  }
  if (uHasMask > 0.5) {
    m = mask(uv);
    // blurred mask -> glow just outside the body
    float b = 0.0, tot = 0.0;
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 0.3927, r = 0.012 + 0.018 * fract(float(i) * 0.618);
      vec2 o = vec2(cos(a), sin(a) * uRes.x / uRes.y) * r * (1.0 + 0.6 * uAura);
      b += mask(uv + o + vec2(0.0, -0.01 * uAura)); tot += 1.0;
    }
    b /= tot;
    float edge = clamp(b * 1.8 - m * 1.25, 0.0, 1.0);
    // rising flames
    float fl = fbm(vec2(uv.x * 9.0, uv.y * 4.5 - uTime * 2.6)) * fbm(vec2(uv.x * 4.0 + 3.0, uv.y * 3.0 - uTime * 1.7));
    float aura = edge * (0.55 + 1.4 * fl) * uAura;
    col += uAuraCol * aura * 2.2 + vec3(1.0) * aura * aura * 0.6;
    // night: darken the room behind the person, keep the person readable
    col *= mix(1.0, mix(0.32, 0.8, m), uNight);
    // background removal: keep only the person, replace the room with the sky
    if (uHasVideo > 0.5) {
      float pm = personMask(uv);
      // rim light: colored light wrapping the edges of the body, matched to what's happening
      float rim = innerEdge(uv, pm);
      col += uRimCol * rim * uRim * 0.75;
      if (uBgOff > 0.0) {
        // match the person to the night scene a little, then composite over the sky
        col = mix(col, col * vec3(0.9, 0.92, 1.04), uBgOff * 0.5);
        col = mix(col, sky(uv) + uAuraCol * aura * 1.6, uBgOff * (1.0 - pm));
      }
    }
  } else {
    col *= mix(1.0, 0.45, uNight);
  }
  // night sky tint toward the top
  col = mix(col, col * vec3(0.55, 0.65, 1.1), uNight * smoothstep(0.35, 1.0, uv.y) * (1.0 - m * 0.7));
  // pink soft-light grade
  vec3 pinkC = vec3(1.0, 0.36, 0.66);
  vec3 sl = mix(2.0 * col * pinkC + col * col * (1.0 - 2.0 * pinkC), sqrt(col) * (2.0 * pinkC - 1.0) + 2.0 * col * (1.0 - pinkC), step(0.5, pinkC));
  col = mix(col, sl, uPink * 0.75);
  col += vec3(0.08, 0.0, 0.04) * uPink * (1.0 - m);
  col = mix(col, col * vec3(1.08, 1.0, 0.86) + vec3(0.02, 0.01, 0.0), uWarm * 0.6);
  gl_FragColor = vec4(col, 1.0);
}`;

// ---------- post passes ----------
const ShockShader = {
  uniforms: { tDiffuse: { value: null }, uWaves: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uTime: { value: 0 }, uAspect: { value: 1 }, uHaze: { value: new THREE.Vector4(0, 0, 0, 0) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
  uniform sampler2D tDiffuse; uniform vec4 uWaves[4]; uniform vec4 uHaze; uniform float uTime, uAspect; varying vec2 vUv;
  void main(){
    vec2 uv = vUv; vec2 off = vec2(0.0); float glow = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 w = uWaves[i]; float age = uTime - w.z; if (age < 0.0 || age > 1.4 || w.w <= 0.0) continue;
      vec2 d = (uv - w.xy) * vec2(uAspect, 1.0); float r = length(d); float R = age * 0.75;
      float ring = exp(-pow((r - R) * 22.0, 2.0)) * (1.0 - age / 1.4);
      off += normalize(d + 1e-5) * ring * w.w * 0.045 / vec2(uAspect, 1.0);
      glow += ring * w.w;
    }
    // heat haze around the energy ball
    if (uHaze.w > 0.001) {
      float hr = length((uv - uHaze.xy) * vec2(uAspect, 1.0));
      float hz = smoothstep(uHaze.z, uHaze.z * 0.25, hr) * uHaze.w;
      off += vec2(sin(uv.y * 120.0 + uTime * 14.0), cos(uv.x * 110.0 - uTime * 11.0)) * 0.0035 * hz;
    }
    vec4 c = texture2D(tDiffuse, uv - off);
    c.rgb += vec3(0.55, 0.8, 1.0) * glow * 0.25;
    gl_FragColor = c;
  }`,
};
const LightShader = {
  uniforms: { tDiffuse: { value: null }, uLight: { value: new THREE.Vector2(0.5, 0.5) }, uRays: { value: 0 }, uStreak: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
  uniform sampler2D tDiffuse; uniform vec2 uLight; uniform float uRays, uStreak, uAspect; varying vec2 vUv;
  void main(){
    vec4 base = texture2D(tDiffuse, vUv); vec3 add = vec3(0.0);
    if (uRays > 0.001) {
      // volumetric light shafts: march toward the light, collecting only the bright parts
      vec2 d = (vUv - uLight) * (0.95 / 36.0); vec2 p = vUv; float decay = 1.0; vec3 acc = vec3(0.0);
      for (int i = 0; i < 36; i++) { p -= d; acc += max(texture2D(tDiffuse, p).rgb - 1.35, 0.0) * decay; decay *= 0.955; }
      add += acc * (uRays / 36.0) * 2.4;
    }
    if (uStreak > 0.001) {
      // anamorphic lens streak: a wide horizontal smear of the hottest highlights
      vec3 acc = vec3(0.0);
      for (int i = -14; i <= 14; i++) { float o = float(i) / 14.0; acc += max(texture2D(tDiffuse, vUv + vec2(o * 0.22, 0.0)).rgb - 1.6, 0.0) * exp(-abs(o) * 2.6); }
      float l = dot(acc, vec3(0.33));
      add += vec3(0.3, 0.62, 1.0) * l * (uStreak / 14.0) * 1.6;
    }
    gl_FragColor = vec4(base.rgb + add, base.a);
  }`,
};
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uCA: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(1, 1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
  uniform sampler2D tDiffuse; uniform float uCA, uTime, uFlash; uniform vec3 uFlashCol; varying vec2 vUv;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main(){
    vec2 d = vUv - 0.5; float k = uCA * 0.012;
    vec3 c = vec3(texture2D(tDiffuse, vUv - d * k).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + d * k).b);
    // soft highlight roll-off instead of hard clipping (keeps detail in bright light)
    vec3 kn = vec3(0.72); c = mix(c, kn + (1.0 - kn) * (1.0 - exp(-(c - kn) / (1.0 - kn))), step(kn, c));
    // filmic split-tone: cool shadows, warm highlights
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c += vec3(-0.008, 0.002, 0.018) * (1.0 - smoothstep(0.0, 0.35, lum)) + vec3(0.015, 0.006, -0.01) * smoothstep(0.45, 1.0, lum);
    c *= 1.0 - 0.38 * smoothstep(0.35, 0.85, length(d * vec2(1.0, 0.8)));
    c += (h(vUv * 1000.0 + uTime) - 0.5) * 0.014;
    c = mix(c, uFlashCol, clamp(uFlash, 0.0, 1.0));
    gl_FragColor = vec4(c, 1.0);
  }`,
};

// ---------- energy ball ----------
const ballFrag = /* glsl */ `
uniform float uTime, uCharge, uVis; varying vec2 vUv;
${NOISE}
void main(){
  vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
  float swirl = fbm(vec2(a * 1.6 + uTime * 2.5 - r * 4.0, r * 5.0 - uTime * 3.0));
  float plasma = fbm(p * 3.5 + vec2(uTime * 1.3, -uTime * 1.1) + swirl);
  float core = smoothstep(0.34, 0.0, r);
  float body = smoothstep(0.62, 0.18, r) * (0.55 + 0.9 * plasma);
  float halo = exp(-r * 5.2) * 0.5;
  float rays = pow(max(0.0, fbm(vec2(a * 6.0, uTime * 4.0))), 3.0) * smoothstep(1.0, 0.3, r) * 1.6;
  vec3 blue = vec3(0.15, 0.45, 1.0), cyan = vec3(0.45, 0.95, 1.0), gold = vec3(1.0, 0.82, 0.35);
  vec3 tint = mix(cyan, gold, smoothstep(0.7, 1.0, uCharge));
  vec3 col = blue * halo * 1.1 + tint * body * 2.0 + vec3(1.0) * core * 3.2 + tint * rays * 0.8;
  float alpha = clamp(halo + body + core, 0.0, 1.0);
  gl_FragColor = vec4(col * uVis, 1.0) * alpha;
}`;
const beamFrag = /* glsl */ `
uniform float uTime, uK; varying vec2 vUv;
${NOISE}
void main(){
  float x = abs(vUv.x - 0.5) * 2.0;
  float n = fbm(vec2(vUv.x * 6.0, vUv.y * 3.0 - uTime * 9.0));
  float core = smoothstep(0.35, 0.0, x), body = smoothstep(1.0, 0.1, x) * (0.5 + 0.8 * n);
  vec3 col = vec3(0.3, 0.75, 1.0) * body * 2.0 + vec3(1.0) * core * 3.0;
  gl_FragColor = vec4(col * uK, 1.0);
}`;

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(0, 1, 0, -1, -10, 10);
  composer: EffectComposer;
  glow: Particles; sprites: Particles; atlas: THREE.Texture;
  vMat: THREE.ShaderMaterial; videoTex: THREE.VideoTexture | null = null; maskTex: THREE.CanvasTexture;
  shock: ShaderPass; light: ShaderPass; final: ShaderPass; bloom: UnrealBloomPass;
  rim = 0; rimCol = new THREE.Color(0.4, 0.8, 1); haze = new THREE.Vector4(0, 0, 0, 0);
  lightPos = new THREE.Vector2(0.5, 0.5); rays = 0; streak = 0; quality = 1; recScale = 0;
  ball: THREE.Mesh; ballMat: THREE.ShaderMaterial;
  beam: THREE.Mesh; beamMat: THREE.ShaderMaterial;
  bolts: THREE.LineSegments; boltPos: Float32Array;
  face: FaceSprites;
  moon: Moon;
  W = 1; H = 1; dpr = 1;
  private waveI = 0;
  time = 0;
  flash = 0; ca = 0;
  shake = 0;

  constructor(canvas: HTMLCanvasElement, private tracker: Tracker) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setClearColor(0x000000, 1);
    this.atlas = makeAtlas();
    this.maskTex = new THREE.CanvasTexture(tracker.maskCanvas);

    // video plane (clip-space quad)
    this.vMat = new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: videoFrag, depthTest: false, depthWrite: false,
      uniforms: {
        uVideo: { value: null }, uMask: { value: this.maskTex }, uHasVideo: { value: 0 }, uHasMask: { value: 0 }, uCover: { value: new THREE.Vector4(1, 1, 0, 0) },
        uTime: { value: 0 }, uAura: { value: 0 }, uAuraCol: { value: new THREE.Color(0.35, 0.85, 1.0) }, uNight: { value: 0 }, uPink: { value: 0 }, uWarm: { value: 0 }, uBgOff: { value: 0 }, uRim: { value: 0 }, uRimCol: { value: new THREE.Color(0.4, 0.8, 1) }, uRes: { value: new THREE.Vector2(1, 1) },
      },
    });
    const vq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.vMat); vq.frustumCulled = false; vq.renderOrder = -10; this.scene.add(vq);

    this.ballMat = new THREE.ShaderMaterial({ vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`, fragmentShader: ballFrag, transparent: true, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uCharge: { value: 0 }, uVis: { value: 0 } } });
    this.ball = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.ballMat); this.ball.renderOrder = 5; this.ball.visible = false; this.scene.add(this.ball);
    this.beamMat = new THREE.ShaderMaterial({ vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`, fragmentShader: beamFrag, transparent: true, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uK: { value: 0 } } });
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.beamMat); this.beam.renderOrder = 6; this.beam.visible = false; this.scene.add(this.beam);

    this.boltPos = new Float32Array(64 * 2 * 3);
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(this.boltPos, 3)); bg.setDrawRange(0, 0);
    this.bolts = new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ color: new THREE.Color(2.2, 3.2, 4.0), transparent: true, blending: THREE.AdditiveBlending, depthTest: false }));
    this.bolts.frustumCulled = false; this.bolts.renderOrder = 7; this.scene.add(this.bolts);

    this.sprites = new Particles(9000, false, this.atlas); this.sprites.points.renderOrder = 8; this.scene.add(this.sprites.points);
    this.glow = new Particles(60000, true, null); this.glow.points.renderOrder = 9; this.scene.add(this.glow.points);
    this.face = new FaceSprites(this.atlas); this.face.points.renderOrder = 10; this.scene.add(this.face.points);
    this.moon = new Moon(); this.moon.mesh.renderOrder = 4; this.scene.add(this.moon.mesh);

    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.cam));
    this.shock = new ShaderPass(ShockShader); this.composer.addPass(this.shock);
    this.light = new ShaderPass(LightShader); this.composer.addPass(this.light);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.35, 1.0); this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FinalShader); this.composer.addPass(this.final);
    this.composer.addPass(new OutputPass());
    addEventListener('resize', () => this.resize()); this.resize();
  }

  resize() {
    this.W = innerWidth; this.H = innerHeight; this.dpr = this.recScale > 0 ? this.recScale : Math.min(devicePixelRatio || 1, 2) * this.quality;
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(this.W, this.H, false);
    this.composer.setPixelRatio(this.dpr); this.composer.setSize(this.W, this.H);
    this.bloom.resolution.set(this.W * this.dpr / 2, this.H * this.dpr / 2);
    Object.assign(this.cam, { left: 0, right: this.W, top: 0, bottom: -this.H }); this.cam.updateProjectionMatrix();
    this.tracker.W = this.W; this.tracker.H = this.H;
    this.vMat.uniforms.uRes.value.set(this.W, this.H);
    this.shock.uniforms.uAspect.value = this.W / this.H; this.light.uniforms.uAspect.value = this.W / this.H;
    this.moon.place(this.W, this.H);
  }

  // render the canvas at a fixed width (e.g. 3840 for 4K) while recording
  setRecordWidth(w: number) { this.recScale = w > 0 ? w / innerWidth : 0; this.resize(); }

  shockwave(x: number, y: number, strength = 1) {
    this.shock.uniforms.uWaves.value[this.waveI].set(x / this.W, 1 - y / this.H, this.time, strength);
    this.waveI = (this.waveI + 1) % 4;
  }

  setBall(x: number, y: number, r: number, vis: number, charge: number) {
    this.ball.visible = vis > 0.01;
    this.ball.position.set(x, -y, 0); this.ball.scale.set(r * 4.4, r * 4.4, 1);
    this.ballMat.uniforms.uVis.value = vis; this.ballMat.uniforms.uCharge.value = charge;
  }
  setBolts(segs: number[][]) {
    let n = 0;
    for (const s of segs) { if (n >= 64) break; this.boltPos.set([s[0], -s[1], 0, s[2], -s[3], 0], n * 6); n++; }
    const g = this.bolts.geometry; (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true; g.setDrawRange(0, n * 2);
  }
  setBeam(x: number, y: number, w: number, k: number) {
    this.beam.visible = k > 0.01; this.beam.position.set(x, -y / 2, 0); this.beam.scale.set(w, y + 40, 1); this.beamMat.uniforms.uK.value = k * 0.8;
  }

  bgOff = 0; bgOffT = 1;
  render(dt: number, fx: { aura: number; auraCol: THREE.Color; night: number; pink: number; warm: number }) {
    this.time += dt;
    const tr = this.tracker, u = this.vMat.uniforms;
    if (tr.camOn && !this.videoTex) { this.videoTex = new THREE.VideoTexture(tr.video); this.videoTex.colorSpace = THREE.SRGBColorSpace; u.uVideo.value = this.videoTex; u.uHasVideo.value = 1; }
    if (tr.ready.seg) { u.uHasMask.value = 1; if (tr.maskVersion !== this.maskTex.userData.v) { this.maskTex.userData.v = tr.maskVersion; this.maskTex.needsUpdate = true; } }
    const c = tr.cover();
    u.uCover.value.set(c.w / this.W, c.h / this.H, c.x / this.W, c.y / this.H);
    u.uTime.value = this.time; u.uAura.value = fx.aura; u.uAuraCol.value.copy(fx.auraCol); u.uNight.value = fx.night; u.uPink.value = fx.pink; u.uWarm.value = fx.warm;
    this.bgOff += ((tr.ready.seg && tr.camOn ? this.bgOffT : 0) - this.bgOff) * Math.min(1, dt * 4); u.uBgOff.value = this.bgOff;
    this.ballMat.uniforms.uTime.value = this.time; this.beamMat.uniforms.uTime.value = this.time;
    this.glow.update(this.time, this.dpr); this.sprites.update(this.time, this.dpr);
    this.face.update(this.dpr);
    this.moon.update(dt);
    this.shock.uniforms.uTime.value = this.time; this.shock.uniforms.uHaze.value.copy(this.haze);
    this.light.uniforms.uLight.value.copy(this.lightPos); this.light.uniforms.uRays.value = this.rays; this.light.uniforms.uStreak.value = this.streak;
    u.uRim.value = this.rim; u.uRimCol.value.copy(this.rimCol);
    this.flash = Math.max(0, this.flash - dt * 1.8); this.ca = Math.max(0, this.ca - dt * 1.5);
    this.final.uniforms.uFlash.value = this.flash; this.final.uniforms.uCA.value = this.ca; this.final.uniforms.uTime.value = this.time;
    if (this.shake > 0) { this.cam.position.set((Math.random() - .5) * this.shake, (Math.random() - .5) * this.shake, 0); this.shake = Math.max(0, this.shake - dt * 40); } else this.cam.position.set(0, 0, 0);
    this.composer.render(dt);
  }
}

// ---------- sprites that follow the face every frame (flower crown, blush) ----------
const dynVert = /* glsl */ `
attribute vec4 aD; // size, atlas, alpha, rot
uniform float uDPR; varying vec3 vD;
void main(){ vD = aD.yzw; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, -position.y, 0.0, 1.0); gl_PointSize = aD.x * uDPR; }`;
const dynFrag = /* glsl */ `
uniform sampler2D uAtlas; varying vec3 vD;
void main(){
  vec2 q = gl_PointCoord - 0.5; float c = cos(vD.z), s = sin(vD.z);
  vec2 r = vec2(c*q.x - s*q.y, s*q.x + c*q.y) + 0.5;
  if (vD.x < -0.5) { float d = dot(q,q); gl_FragColor = vec4(1.0, 0.35, 0.55, exp(-d*14.0) * 0.5 * vD.y); return; }
  if (r.x<0.0||r.y<0.0||r.x>1.0||r.y>1.0) discard;
  float col = mod(vD.x, 4.0), row = floor(vD.x / 4.0);
  vec4 t = texture2D(uAtlas, vec2((col + r.x) / 4.0, 1.0 - (row + r.y) / 4.0));
  gl_FragColor = vec4(t.rgb, t.a * vD.y);
}`;
export class FaceSprites {
  N = 24; points: THREE.Points; pos: Float32Array; d: Float32Array; count = 0;
  constructor(atlas: THREE.Texture) {
    this.pos = new Float32Array(this.N * 3); this.d = new Float32Array(this.N * 4);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aD', new THREE.BufferAttribute(this.d, 4));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: dynVert, fragmentShader: dynFrag, transparent: true, depthTest: false, uniforms: { uAtlas: { value: atlas }, uDPR: { value: 1 } } }));
    this.points.frustumCulled = false;
  }
  begin() { this.count = 0; }
  add(x: number, y: number, size: number, atlas: number, alpha: number, rot = 0) {
    if (this.count >= this.N) return; const i = this.count++;
    this.pos.set([x, y, 0], i * 3); this.d.set([size, atlas, alpha, rot], i * 4);
  }
  update(dpr: number) {
    const g = this.points.geometry; g.setDrawRange(0, this.count);
    (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true; (g.getAttribute('aD') as THREE.BufferAttribute).needsUpdate = true;
    (this.points.material as THREE.ShaderMaterial).uniforms.uDPR.value = dpr;
  }
}

// ---------- the moon: mirrors your smile and waves back ----------
export class Moon {
  c = document.createElement('canvas'); g = this.c.getContext('2d')!; tex: THREE.CanvasTexture; mesh: THREE.Mesh;
  smile = 0; smileT = 0; wave = 0; vis = 0; visT = 0.0; x = 0; y = 0; size = 150; private t = 0; private craters: number[][] = [];
  constructor() {
    this.c.width = this.c.height = 256;
    for (let i = 0; i < 14; i++) this.craters.push([Math.random() * 180 + 38, Math.random() * 180 + 38, 6 + Math.random() * 18]);
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, toneMapped: false, color: new THREE.Color(0.62, 0.6, 0.56) }));
  }
  place(W: number, H: number) { this.size = Math.max(110, Math.min(190, W * 0.11)); this.x = W - this.size * 0.85 - 30; this.y = this.size * 0.8 + 60; this.mesh.position.set(this.x, -this.y, 0); this.mesh.scale.set(this.size * 1.6, this.size * 1.6, 1); }
  update(dt: number) {
    this.t += dt; this.smile += (this.smileT - this.smile) * Math.min(1, dt * 6); this.vis += (this.visT - this.vis) * Math.min(1, dt * 2);
    this.wave = Math.max(0, this.wave - dt);
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = this.vis * 0.85; this.mesh.visible = this.vis > 0.01;
    if (!this.mesh.visible) return;
    const g = this.g, s = 256, R = 78, cx = 128, cy = 128;
    g.clearRect(0, 0, s, s);
    const halo = g.createRadialGradient(cx, cy, R * .8, cx, cy, R * 1.6); halo.addColorStop(0, 'rgba(255,236,200,.12)'); halo.addColorStop(1, 'rgba(255,236,200,0)'); g.fillStyle = halo; g.fillRect(0, 0, s, s);
    const body = g.createRadialGradient(cx - 22, cy - 26, 8, cx, cy, R); body.addColorStop(0, '#d9cfae'); body.addColorStop(.7, '#b8aa82'); body.addColorStop(1, '#8f8262');
    g.fillStyle = body; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
    for (const [x, y, r] of this.craters) { const cg = g.createRadialGradient(x - r * .3, y - r * .3, 1, x, y, r); cg.addColorStop(0, 'rgba(190,175,135,.55)'); cg.addColorStop(1, 'rgba(190,175,135,0)'); g.fillStyle = cg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    g.restore();
    // face
    const sm = this.smile, blink = (this.t % 4) < 0.12;
    g.strokeStyle = '#5b4a2e'; g.fillStyle = '#5b4a2e'; g.lineWidth = 5; g.lineCap = 'round';
    for (const ex of [cx - 26, cx + 26]) {
      if (sm > 0.5 || blink) { g.beginPath(); g.arc(ex, cy - 10 + (sm > .5 ? 4 : 0), 9, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
      else { g.beginPath(); g.ellipse(ex, cy - 10, 5.5, 8, 0, 0, Math.PI * 2); g.fill(); }
    }
    g.fillStyle = `rgba(255,120,150,${0.25 + sm * 0.45})`; for (const bx of [cx - 44, cx + 44]) { g.beginPath(); g.ellipse(bx, cy + 12, 12, 7, 0, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); const mw = 18 + sm * 10, curve = 2 + sm * 16; g.moveTo(cx - mw, cy + 18); g.quadraticCurveTo(cx, cy + 18 + curve * 2, cx + mw, cy + 18); g.stroke();
    if (sm > 0.6) { g.fillStyle = '#8a3b3b'; g.beginPath(); g.moveTo(cx - mw + 4, cy + 20); g.quadraticCurveTo(cx, cy + 18 + curve * 1.9, cx + mw - 4, cy + 20); g.closePath(); g.fill(); }
    // waving hand
    if (this.wave > 0) {
      const a = Math.sin(this.t * 14) * 0.5;
      g.save(); g.translate(cx - R - 6, cy + 30); g.rotate(-0.6 + a); g.fillStyle = '#f2e7c4'; g.strokeStyle = '#b8a573'; g.lineWidth = 2;
      g.beginPath(); g.roundRect(-8, -46, 16, 40, 8); g.fill(); g.stroke();
      for (let i = 0; i < 4; i++) { g.beginPath(); g.roundRect(-14 + i * 8, -62, 7, 20, 3.5); g.fill(); g.stroke(); }
      g.restore();
    }
    this.tex.needsUpdate = true;
  }
}
