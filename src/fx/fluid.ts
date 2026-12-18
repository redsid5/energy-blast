import * as THREE from 'three';

// Real-time incompressible fluid on the GPU ("Stable Fluids", Jos Stam 1999), in the
// structure popularised by Pavel Dobryakov's WebGL fluid demo: semi-Lagrangian advection,
// vorticity confinement, a Jacobi pressure solve and a projection step, all as
// fragment-shader passes over ping-ponged half-float render targets.
//
// Velocity lives on a coarse grid (cheap, and fluid motion is smooth anyway); the dye
// that you actually see lives on a finer grid so edges stay crisp. Dye is HDR, so the
// stage's bloom pass makes it glow like liquid light.

const vert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Neighbour lookups shared by the differential operators.
const nb = /* glsl */ `
uniform vec2 uTexel; varying vec2 vUv;
vec2 L(){ return vUv - vec2(uTexel.x, 0.0); } vec2 R(){ return vUv + vec2(uTexel.x, 0.0); }
vec2 T(){ return vUv + vec2(0.0, uTexel.y); } vec2 B(){ return vUv - vec2(0.0, uTexel.y); }`;

const SHADERS = {
  // every splat queued this frame is applied in one pass (32 fingertips cost the same as one)
  splat: /* glsl */ `
    uniform sampler2D uTarget; uniform float uAspect; uniform int uCount; uniform vec4 uPts[32]; uniform vec3 uCols[32]; varying vec2 vUv;
    void main(){
      vec3 acc = texture2D(uTarget, vUv).xyz;
      for (int i = 0; i < 32; i++) {
        if (i >= uCount) break;
        vec2 p = vUv - uPts[i].xy; p.x *= uAspect;
        acc += exp(-dot(p, p) / uPts[i].z) * uCols[i];
      }
      gl_FragColor = vec4(acc, 1.0);
    }`,
  advect: /* glsl */ `
    uniform sampler2D uVelocity, uSource; uniform vec2 uVelTexel; uniform float uDt, uDissipation; varying vec2 vUv;
    void main(){
      vec2 coord = vUv - uDt * texture2D(uVelocity, vUv).xy * uVelTexel;
      gl_FragColor = texture2D(uSource, coord) / (1.0 + uDissipation * uDt);
    }`,
  curl: /* glsl */ `
    uniform sampler2D uVelocity; ${nb}
    void main(){
      float c = texture2D(uVelocity, R()).y - texture2D(uVelocity, L()).y - texture2D(uVelocity, T()).x + texture2D(uVelocity, B()).x;
      gl_FragColor = vec4(0.5 * c, 0.0, 0.0, 1.0);
    }`,
  vorticity: /* glsl */ `
    uniform sampler2D uVelocity, uCurl; uniform float uStrength, uDt; ${nb}
    void main(){
      float l = texture2D(uCurl, L()).x, r = texture2D(uCurl, R()).x, t = texture2D(uCurl, T()).x, b = texture2D(uCurl, B()).x, c = texture2D(uCurl, vUv).x;
      vec2 f = 0.5 * vec2(abs(t) - abs(b), abs(r) - abs(l));
      f = f / (length(f) + 1e-4) * uStrength * c; f.y = -f.y;
      vec2 v = texture2D(uVelocity, vUv).xy + f * uDt;
      gl_FragColor = vec4(clamp(v, -1000.0, 1000.0), 0.0, 1.0);
    }`,
  divergence: /* glsl */ `
    uniform sampler2D uVelocity; ${nb}
    void main(){
      // walls reflect: a sample outside the grid mirrors the centre velocity
      vec2 c = texture2D(uVelocity, vUv).xy;
      float l = texture2D(uVelocity, L()).x, r = texture2D(uVelocity, R()).x, t = texture2D(uVelocity, T()).y, b = texture2D(uVelocity, B()).y;
      if (L().x < 0.0) l = -c.x; if (R().x > 1.0) r = -c.x; if (T().y > 1.0) t = -c.y; if (B().y < 0.0) b = -c.y;
      gl_FragColor = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
    }`,
  scale: /* glsl */ `
    uniform sampler2D uTex; uniform float uValue; varying vec2 vUv;
    void main(){ gl_FragColor = uValue * texture2D(uTex, vUv); }`,
  pressure: /* glsl */ `
    uniform sampler2D uPressure, uDivergence; ${nb}
    void main(){
      float l = texture2D(uPressure, L()).x, r = texture2D(uPressure, R()).x, t = texture2D(uPressure, T()).x, b = texture2D(uPressure, B()).x;
      gl_FragColor = vec4((l + r + b + t - texture2D(uDivergence, vUv).x) * 0.25, 0.0, 0.0, 1.0);
    }`,
  gradient: /* glsl */ `
    uniform sampler2D uPressure, uVelocity; ${nb}
    void main(){
      float l = texture2D(uPressure, L()).x, r = texture2D(uPressure, R()).x, t = texture2D(uPressure, T()).x, b = texture2D(uPressure, B()).x;
      gl_FragColor = vec4(texture2D(uVelocity, vUv).xy - vec2(r - l, t - b), 0.0, 1.0);
    }`,
};

// What you see: the dye, lit like a glossy liquid (normal from the dye's own brightness).
const displayFrag = /* glsl */ `
uniform sampler2D uDye; uniform vec2 uTexel; uniform float uGain; varying vec2 vUv;
void main(){
  vec3 c = texture2D(uDye, vUv).rgb;
  float l = length(texture2D(uDye, vUv - vec2(uTexel.x, 0.0)).rgb), r = length(texture2D(uDye, vUv + vec2(uTexel.x, 0.0)).rgb);
  float t = length(texture2D(uDye, vUv + vec2(0.0, uTexel.y)).rgb), b = length(texture2D(uDye, vUv - vec2(0.0, uTexel.y)).rgb);
  vec3 n = normalize(vec3(l - r, b - t, 0.35));
  float diffuse = clamp(dot(n, normalize(vec3(-0.4, 0.6, 1.0))) + 0.55, 0.4, 1.25);
  float spec = pow(max(dot(n, normalize(vec3(-0.25, 0.45, 1.0))), 0.0), 24.0) * min(length(c), 1.0);
  gl_FragColor = vec4((c * diffuse + vec3(spec) * 0.6) * uGain, 1.0);
}`;

type Target = THREE.WebGLRenderTarget;
const set = (m: THREE.ShaderMaterial, v: Record<string, unknown>) => { for (const k in v) m.uniforms[k].value = v[k]; };
class PingPong {
  read: Target; write: Target;
  constructor(w: number, h: number, filter: THREE.MagnificationTextureFilter) { this.read = makeTarget(w, h, filter); this.write = makeTarget(w, h, filter); }
  swap() { const t = this.read; this.read = this.write; this.write = t; }
  dispose() { this.read.dispose(); this.write.dispose(); }
}
function makeTarget(w: number, h: number, filter: THREE.MagnificationTextureFilter) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: filter, magFilter: filter,
    wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, depthBuffer: false, stencilBuffer: false,
  });
}

const MAX_SPLATS = 32;

export const FLUID = {
  simRes: 128,          // velocity grid (short side)
  dyeRes: 768,          // visible dye grid (short side)
  pressureIters: 20,
  curl: 26,             // vorticity confinement: keeps the swirls alive
  velDissipation: 0.25, // per second
  dyeDissipation: 1.15, // per second: trails fade within a couple of seconds, so the screen stays clean
  radius: 0.0022,       // splat size in uv² (aspect-corrected)
};

export class Fluid {
  /** False when the GPU can't render to float textures; the effect then stays off. */
  readonly supported: boolean;
  enabled = true;
  /** Fades the visible layer in and out when toggled, so it never pops. */
  vis = 1;
  readonly mesh: THREE.Mesh;

  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private mats: Record<keyof typeof SHADERS, THREE.ShaderMaterial>;
  private displayMat: THREE.ShaderMaterial;
  private vel!: PingPong; private dye!: PingPong; private pressure!: PingPong;
  private div!: Target; private curlT!: Target;
  private simTexel = new THREE.Vector2(); private dyeTexel = new THREE.Vector2();
  private aspect = 1; private active = 0;
  private queued = 0; private fade = 0;
  private pts = Array.from({ length: MAX_SPLATS }, () => new THREE.Vector4());
  private vels = Array.from({ length: MAX_SPLATS }, () => new THREE.Vector3());
  private cols = Array.from({ length: MAX_SPLATS }, () => new THREE.Vector3());

  constructor(private renderer: THREE.WebGLRenderer) {
    const caps = renderer.capabilities, ext = renderer.extensions;
    this.supported = caps.isWebGL2 && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
    // Declare every uniform up front (parsed from the shader) so three.js binds stable objects;
    // per-frame code only ever writes .value.
    const mat = (frag: string) => {
      const uniforms: Record<string, THREE.IUniform> = {};
      for (const [, names] of frag.matchAll(/uniform\s+\w+\s+([^;]+);/g)) for (const n of names.split(',')) uniforms[n.trim().replace(/\[\d+\]$/, '')] = { value: null };
      return new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, depthTest: false, depthWrite: false, uniforms });
    };
    this.mats = Object.fromEntries(Object.entries(SHADERS).map(([k, f]) => [k, mat(f)])) as Record<keyof typeof SHADERS, THREE.ShaderMaterial>;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mats.splat); this.quad.frustumCulled = false; this.scene.add(this.quad);

    this.displayMat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: displayFrag, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uDye: { value: null }, uTexel: { value: this.dyeTexel }, uGain: { value: 1 } },
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.displayMat); this.mesh.frustumCulled = false; this.mesh.visible = false;
    if (!this.supported) this.enabled = false;
  }

  /** (Re)allocate the grids for a viewport. Cheap to call; skipped when the size is unchanged. */
  resize(W: number, H: number) {
    if (!this.supported) return;
    this.aspect = W / H;
    const dims = (res: number) => W > H ? [Math.round(res * this.aspect), res] : [res, Math.round(res / this.aspect)];
    const [sw, sh] = dims(FLUID.simRes), [dw, dh] = dims(FLUID.dyeRes);
    if (this.vel && this.vel.read.width === sw && this.vel.read.height === sh && this.dye.read.width === dw) return;
    for (const t of [this.vel, this.dye, this.pressure]) t?.dispose();
    this.div?.dispose(); this.curlT?.dispose();
    this.vel = new PingPong(sw, sh, THREE.LinearFilter); this.pressure = new PingPong(sw, sh, THREE.NearestFilter);
    this.dye = new PingPong(dw, dh, THREE.LinearFilter);
    this.div = makeTarget(sw, sh, THREE.NearestFilter); this.curlT = makeTarget(sw, sh, THREE.NearestFilter);
    this.simTexel.set(1 / sw, 1 / sh); this.dyeTexel.set(1 / dw, 1 / dh);
    this.displayMat.uniforms.uDye.value = this.dye.read.texture;
  }

  /**
   * Push fluid at a point. x, y in [0,1] uv (y up); dx, dy is the push in grid cells per
   * second; color is HDR dye (values above 1 bloom).
   */
  splat(x: number, y: number, dx: number, dy: number, color: [number, number, number], radius = FLUID.radius) {
    if (!this.supported || !this.enabled || !this.vel) return;
    this.active = 4; // seconds of simulation guaranteed after any input
    if (this.queued >= MAX_SPLATS) this.flush();
    const i = this.queued++;
    this.pts[i].set(x, y, radius, 0); this.vels[i].set(dx, dy, 0); this.cols[i].set(color[0], color[1], color[2]);
  }

  private flush() {
    if (!this.queued) return;
    const m = this.mats.splat;
    for (let i = this.queued; i < MAX_SPLATS; i++) { this.vels[i].set(0, 0, 0); this.cols[i].set(0, 0, 0); }
    set(m, { uTarget: this.vel.read.texture, uAspect: this.aspect, uCount: this.queued, uPts: this.pts, uCols: this.vels });
    this.pass(m, this.vel.write); this.vel.swap();
    set(m, { uTarget: this.dye.read.texture, uCols: this.cols });
    this.pass(m, this.dye.write); this.dye.swap();
    this.queued = 0;
  }

  /** A ring of outward pushes: claps, snaps and the energy blast send shockwaves through the fluid. */
  burst(x: number, y: number, strength: number, colors: [number, number, number][], n = 14) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, c = colors[i % colors.length];
      this.splat(x + Math.cos(a) * 0.01, y + Math.sin(a) * 0.01 * this.aspect, Math.cos(a) * strength, Math.sin(a) * strength, c, FLUID.radius * 1.6);
    }
  }

  step(dt: number) {
    const shown = this.supported && this.enabled;
    this.vis += ((shown ? 1 : 0) - this.vis) * Math.min(1, dt * 4);
    this.mesh.visible = this.supported && this.vis > 0.01;
    this.displayMat.uniforms.uGain.value = this.vis;
    // Idle costs nothing: once everything has faded out, the solver stops running.
    if (!this.supported || !this.vel || this.active <= 0) return;
    this.flush();
    this.active -= dt;
    dt = Math.min(dt, 1 / 30);
    const m = this.mats;

    set(m.curl, { uVelocity: this.vel.read.texture, uTexel: this.simTexel });
    this.pass(m.curl, this.curlT);
    set(m.vorticity, { uVelocity: this.vel.read.texture, uCurl: this.curlT.texture, uStrength: FLUID.curl, uDt: dt, uTexel: this.simTexel });
    this.pass(m.vorticity, this.vel.write); this.vel.swap();

    set(m.divergence, { uVelocity: this.vel.read.texture, uTexel: this.simTexel });
    this.pass(m.divergence, this.div);
    // warm-start the solve from last frame's pressure, slightly relaxed
    set(m.scale, { uTex: this.pressure.read.texture, uValue: 0.8 });
    this.pass(m.scale, this.pressure.write); this.pressure.swap();
    set(m.pressure, { uDivergence: this.div.texture, uTexel: this.simTexel });
    for (let i = 0; i < FLUID.pressureIters; i++) { set(m.pressure, { uPressure: this.pressure.read.texture }); this.pass(m.pressure, this.pressure.write); this.pressure.swap(); }

    set(m.gradient, { uPressure: this.pressure.read.texture, uVelocity: this.vel.read.texture, uTexel: this.simTexel });
    this.pass(m.gradient, this.vel.write); this.vel.swap();

    set(m.advect, { uVelocity: this.vel.read.texture, uSource: this.vel.read.texture, uVelTexel: this.simTexel, uDt: dt, uDissipation: FLUID.velDissipation });
    this.pass(m.advect, this.vel.write); this.vel.swap();
    set(m.advect, { uVelocity: this.vel.read.texture, uSource: this.dye.read.texture, uDissipation: this.fade > 0 ? 5 : FLUID.dyeDissipation });
    this.fade = Math.max(0, this.fade - dt);
    this.pass(m.advect, this.dye.write); this.dye.swap();

    this.displayMat.uniforms.uDye.value = this.dye.read.texture;
  }

  /** Dissolve whatever is on screen over the next moment (used when the intro hands over to the app). */
  fadeOut(secs = 1.2) { this.fade = secs; this.active = Math.max(this.active, secs); }

  /** Wipe all fluid (the R key). */
  clear() {
    if (!this.supported || !this.vel) return;
    this.queued = 0;
    const m = this.mats.scale;
    for (const pp of [this.vel, this.dye, this.pressure]) { set(m, { uTex: pp.read.texture, uValue: 0 }); this.pass(m, pp.write); pp.swap(); }
    this.displayMat.uniforms.uDye.value = this.dye.read.texture;
  }

  private pass(mat: THREE.ShaderMaterial, target: Target) {
    const r = this.renderer, prev = r.getRenderTarget(), auto = r.autoClear;
    this.quad.material = mat;
    r.autoClear = false; r.setRenderTarget(target); r.render(this.scene, this.cam);
    r.setRenderTarget(prev); r.autoClear = auto;
  }
}
