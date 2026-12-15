import * as THREE from 'three';

// "Language of love": a rose whose petals, stem and leaves are made of the words
// "I love you" in dozens of languages. Each phrase is a tiny glowing text quad.
// The rose is built in 3D every frame (petals open and the head slowly turns), then
// projected to screen space around the hand that holds it. When it appears, the words
// fly in from all over the screen and settle into shape; when you let go they drift away.

type V3 = [number, number, number];

export const LOVE: string[] = [
  'I love you', 'Te amo', 'Te quiero', "Je t'aime", 'Ich liebe dich', 'Ti amo', 'Eu te amo', 'Ik hou van jou',
  'Jag älskar dig', 'Jeg elsker deg', 'Jeg elsker dig', 'Minä rakastan sinua', 'Kocham cię', 'Miluji tě',
  'Я тебя люблю', 'Я тебе кохаю', "Σ'αγαπώ", 'Seni seviyorum', 'Szeretlek', 'Te iubesc', 'Is breá liom thú',
  "Rwy'n dy garu di", 'Ég elska þig', 'मैं तुमसे प्यार करता हूँ', 'म तिमीलाई माया गर्छु', 'నేను నిన్ను ప్రేమిస్తున్నాను',
  'நான் உன்னை காதலிக்கிறேன்', 'ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ', 'ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു', 'আমি তোমাকে ভালোবাসি',
  'मी तुझ्यावर प्रेम करतो', 'હું તને પ્રેમ કરું છું', 'ਮੈਂ ਤੈਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ', 'میں تم سے محبت کرتا ہوں', 'أحبك',
  'دوستت دارم', 'אני אוהב אותך', '我爱你', '愛してる', '사랑해', 'Anh yêu em', 'ฉันรักคุณ', 'Aku cinta kamu',
  'Saya cintakan awak', 'Mahal kita', 'Nakupenda', 'Ngiyakuthanda', 'Ek het jou lief', 'Mi amas vin', 'Volim te',
  'Волим те', 'Обичам те', 'Ľúbim ťa', 'Ljubim te', 'Aš tave myliu', 'Es tevi mīlu', 'Ma armastan sind', 'Të dua',
  'Ես քեզ սիրում եմ', 'მიყვარხარ', 'Би чамд хайртай', 'Maite zaitut', "T'estimo", 'Tha gaol agam ort',
  'Mən səni sevirəm', 'Men seni sevaman', 'Мен сені жақсы көремін', 'මම ඔයාට ආදරෙයි', 'Aloha au iā ʻoe',
];

const MAX = 3400;
const S = 2048; // atlas size
const vert = /* glsl */ `
attribute vec2 iOff; attribute float iH; attribute vec4 iUv; attribute float iAsp; attribute vec3 iCol; attribute float iA;
varying vec2 vUv; varying vec3 vCol; varying float vA;
void main(){
  vUv = iUv.xy + uv * iUv.zw; vCol = iCol; vA = iA;
  vec2 p = vec2(iOff.x + position.x * iH * iAsp, iOff.y - position.y * iH);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, -p.y, 0.0, 1.0);
}`;
const frag = /* glsl */ `
uniform sampler2D uTex; varying vec2 vUv; varying vec3 vCol; varying float vA;
void main(){ float a = texture2D(uTex, vUv).a; if (a < 0.02) discard; gl_FragColor = vec4(vCol, a * vA); }`;

// what each word is part of
const enum K { Petal, Stem, Leaf }
type Slot = { k: K; layer: number; petal: number; n: number; u: number; v: number; word: number; h: number; sx: number; sy: number; delay: number; spin: number };

export class LoveRose {
  group = new THREE.Group();
  vis = 0; open = 0; t = 0; build = 0; scatter = 0;
  gx = 0; gy = 0; ux = 0; uy = -1; scale = 100;
  tips: { x: number; y: number }[] = [];
  private off = new Float32Array(MAX * 2); private hh = new Float32Array(MAX); private uvs = new Float32Array(MAX * 4);
  private asp = new Float32Array(MAX); private col = new Float32Array(MAX * 3); private al = new Float32Array(MAX);
  private geo = new THREE.InstancedBufferGeometry(); private mesh: THREE.Mesh;
  private cells: { u0: number; v0: number; w: number; h: number; asp: number }[] = [];
  private slots: Slot[] = []; private yaw = 0; private wasDrawn = false;
  private tmp: { z: number; X: number; Y: number; hgt: number; c: { u0: number; v0: number; w: number; h: number; asp: number }; r: number; g: number; b: number; a: number }[] = [];

  constructor() {
    const tex = this.makeAtlas();
    const base = new THREE.PlaneGeometry(1, 1);
    this.geo.index = base.index; this.geo.setAttribute('position', base.getAttribute('position')); this.geo.setAttribute('uv', base.getAttribute('uv'));
    const add = (name: string, arr: Float32Array, n: number) => { const a = new THREE.InstancedBufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(name, a); };
    add('iOff', this.off, 2); add('iH', this.hh, 1); add('iUv', this.uvs, 4); add('iAsp', this.asp, 1); add('iCol', this.col, 3); add('iA', this.al, 1);
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, transparent: true, depthTest: false, depthWrite: false, blending: THREE.NormalBlending, uniforms: { uTex: { value: tex } } });
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.group.add(this.mesh); this.group.renderOrder = 12;
    this.layout();
  }

  // every phrase rendered once, white, into a texture atlas
  private makeAtlas() {
    const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!;
    const px = 40, rowH = 56, pad = 12;
    g.font = `600 ${px}px Fredoka, "Nirmala UI", "Segoe UI", "Noto Sans", "Noto Sans Devanagari", sans-serif`;
    g.fillStyle = '#fff'; g.textBaseline = 'middle';
    let x = pad, y = pad;
    for (const w of LOVE) {
      const tw = Math.ceil(g.measureText(w).width) + 6;
      if (x + tw > S - pad) { x = pad; y += rowH; }
      g.fillText(w, x + 3, y + rowH / 2);
      this.cells.push({ u0: x / S, v0: 1 - (y + rowH) / S, w: tw / S, h: rowH / S, asp: tw / rowH });
      x += tw + pad;
    }
    const t = new THREE.CanvasTexture(cv); t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; return t;
  }

  // where each word lives on the rose (fixed), and its random entry point
  private layout() {
    const R = Math.random;
    const LAYERS = 7;
    for (let L = 0; L < LAYERS; L++) {
      const n = L < 2 ? 3 : L < 4 ? 5 : 6;
      for (let p = 0; p < n; p++) {
        const U = 8 + Math.min(L, 3), V = 5;
        for (let a = 0; a < U; a++) for (let b = 0; b < V; b++) {
          this.slots.push({ k: K.Petal, layer: L, petal: p, n, u: (a + 0.5 + (R() - 0.5) * 0.6) / U, v: (b / (V - 1)) * 2 - 1 + (R() - 0.5) * 0.25, word: 0, h: 0.8 + R() * 0.5, sx: 0, sy: 0, delay: 0, spin: 0 });
        }
      }
    }
    for (let i = 0; i < 150; i++) this.slots.push({ k: K.Stem, layer: 0, petal: 0, n: 0, u: i / 149, v: (R() - 0.5) * 2, word: 0, h: 0.75 + R() * 0.3, sx: 0, sy: 0, delay: 0, spin: 0 });
    for (let s = 0; s < 2; s++) for (let i = 0; i < 110; i++) this.slots.push({ k: K.Leaf, layer: s, petal: 0, n: 0, u: R(), v: R() * 2 - 1, word: 0, h: 0.7 + R() * 0.3, sx: 0, sy: 0, delay: 0, spin: 0 });
    this.slots.length = Math.min(this.slots.length, MAX);
    for (const s of this.slots) s.word = this.pickWord(s.k);
  }
  private short: number[] = []; private any: number[] = [];
  private pickWord(k: K) {
    if (!this.short.length) this.cells.forEach((c, i) => { this.any.push(i); if (c.asp < 4.2) this.short.push(i); });
    const list = k === K.Petal ? this.short : this.any; return list[Math.floor(Math.random() * list.length)];
  }

  // start (or restart) the bloom: words fly in from random places on screen
  bloom(W: number, H: number) {
    this.build = 0; this.scatter = 0; this.open = 0; this.t = 0;
    for (const s of this.slots) {
      const a = Math.random() * Math.PI * 2, d = Math.max(W, H) * (0.45 + Math.random() * 0.4);
      s.sx = W / 2 + Math.cos(a) * d; s.sy = H / 2 + Math.sin(a) * d;
      // inner petals arrive last so the bud closes on top
      s.delay = (s.k === K.Stem ? 0 : s.k === K.Leaf ? 0.15 : 0.25 + (6 - s.layer) * 0.08) + Math.random() * 0.35;
      s.word = this.pickWord(s.k);
    }
  }
  release() { if (this.scatter === 0 && this.vis > 0.05) { this.scatter = 0.0001; for (let i = 0; i < this.slots.length; i++) { const s = this.slots[i]; s.spin = Math.random(); } } }

  private proj(p: V3): [number, number, number] {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const x = p[0] * c + p[2] * s, z = -p[0] * s + p[2] * c, y = p[1];
    const tc = Math.cos(0.3), ts = Math.sin(0.3); // tilt so you can see into the rose
    const y2 = y * tc - z * ts, z2 = y * ts + z * tc;
    const persp = 1 + z2 * 0.16;
    const rx = -this.uy, ry = this.ux;
    return [this.gx + (x * rx + y2 * this.ux) * this.scale * persp, this.gy + (x * ry + y2 * this.uy) * this.scale * persp, z2];
  }

  // a petal point: a tight spiral bud in the middle, wider cupped petals outside that roll back as it opens
  private petal(s: Slot, o: number): V3 {
    const L = s.layer, f = L / 6; // 0 inner .. 1 outer
    const y0 = 1.0, ang = (s.petal / s.n) * Math.PI * 2 + L * 0.9 + f * 0.3;
    const rIn = 0.03 + f * 0.06, rOut = 0.1 + f * (0.26 + 0.1 * o);
    const hgt = 0.78 - f * 0.16 + (1 - f) * 0.08;
    const u = s.u, v = s.v, e = Math.sin(u * Math.PI * 0.5);
    let r = rIn + (rOut - rIn) * e, y = y0 + hgt * u;
    const roll = f * f * o * u * u * u; r += roll * 0.16; y -= roll * 0.14; // outer petal tips roll outward
    const width = (0.62 + 0.3 * f) * (Math.PI / s.n);
    const a = ang + v * width * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1)), 0.5);
    r -= (1 - f * 0.5) * 0.035 * v * v; // edges bend inward: every petal is a little cup
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  }

  update(dt: number, dpr: number) {
    void dpr;
    this.t += dt; this.tips = [];
    if (this.vis < 0.01 && this.scatter === 0) { this.geo.instanceCount = 0; this.wasDrawn = false; return; }
    this.build = Math.min(3, this.build + dt);
    if (this.scatter > 0) this.scatter += dt;
    this.yaw = this.t * 0.45;
    const o = this.open, n = this.slots.length, sway = Math.sin(this.t * 1.2) * 0.04;
    const ease = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
    const tmp = this.tmp; let m = 0;
    for (let i = 0; i < n; i++) {
      const s = this.slots[i];
      let P: V3, c0: V3, c1: V3, shade = 1;
      if (s.k === K.Petal) {
        P = this.petal(s, o); P[0] += sway * (P[1] / 1.5);
        const f = s.layer / 6, edge = Math.max(s.u, Math.abs(s.v) * 0.8);
        // deep rose at the base and in the heart, baby pink towards the petal edges
        c0 = [0.8, 0.06 + f * 0.14, 0.32 + f * 0.1]; c1 = [1.0, 0.52 + f * 0.12, 0.74];
        shade = Math.pow(edge, 1.6) * (0.55 + 0.45 * f);
        if (s.u > 0.9 && s.layer >= 5) { const q = this.proj(P); this.tips.push({ x: q[0], y: q[1] }); }
      } else if (s.k === K.Stem) {
        const y = -0.55 + s.u * 1.58, bend = 0.05 * Math.sin(s.u * 2.4);
        P = [bend + s.v * 0.02 + sway * (y + 0.55) / 1.5, y, s.v * 0.015];
        c0 = [0.2, 0.62, 0.32]; c1 = [0.45, 0.9, 0.5]; shade = Math.random() * 0.15 + (s.word % 3) / 3;
      } else {
        const side = s.layer ? -1 : 1, t = s.u, len = 0.7;
        const w = len * 0.24 * Math.sin(Math.PI * t) * s.v;
        const bx = 0.02 + side * len * t * 1.25, by = 0.12 + s.layer * 0.26 + len * t * 0.42 - len * 0.45 * t * t;
        P = [bx - w * 0.3 * side, by + w, w * 0.5 + 0.08];
        c0 = [0.18, 0.58, 0.3]; c1 = [0.5, 0.92, 0.52]; shade = Math.abs(s.v);
      }
      let [X, Y, z] = this.proj(P);
      const depth = 0.62 + 0.38 * Math.max(-1, Math.min(1, z * 1.8));
      const b = ease((this.build - s.delay) / 1.1);
      if (b < 1) { const arc = Math.sin(Math.PI * b) * 60 * (s.word % 2 ? 1 : -1); X = s.sx + (X - s.sx) * b + arc; Y = s.sy + (Y - s.sy) * b - arc * 0.4; }
      let a = this.vis * Math.min(1, b * 1.4) * (0.55 + 0.45 * depth);
      if (this.scatter > 0) {
        const e = this.scatter, ang = s.spin * Math.PI * 2;
        X += Math.cos(ang) * e * 140 + Math.sin(e * 3 + i) * 10; Y += Math.sin(ang) * e * 60 - e * e * 90;
        a *= Math.max(0, 1 - e / 1.6);
      }
      if (a < 0.01) continue;
      a *= 0.72 + 0.18 * Math.sin(this.t * 2.2 + i * 1.7); // the words gently breathe
      const c = this.cells[s.word], lit = (0.55 + 0.45 * depth);
      const r0 = (c0[0] + (c1[0] - c0[0]) * shade) * lit, g0 = (c0[1] + (c1[1] - c0[1]) * shade) * lit, b0 = (c0[2] + (c1[2] - c0[2]) * shade) * lit;
      const hgt = Math.max(5, this.scale * 0.042 * s.h * (0.7 + 0.3 * depth) * Math.min(1, Math.sqrt(3.2 / c.asp)));
      tmp[m++] = { z, X, Y, hgt, c, r: r0, g: g0, b: b0, a };
    }
    // far words first so the front petals sit on top
    const list = tmp.slice(0, m).sort((p, q) => p.z - q.z);
    let k = 0;
    for (const w of list) {
      this.off[k * 2] = w.X; this.off[k * 2 + 1] = w.Y; this.hh[k] = w.hgt;
      this.uvs.set([w.c.u0, w.c.v0, w.c.w, w.c.h], k * 4); this.asp[k] = w.c.asp;
      this.col[k * 3] = w.r; this.col[k * 3 + 1] = w.g; this.col[k * 3 + 2] = w.b; this.al[k] = w.a; k++;
    }
    if (this.scatter > 1.7) { this.scatter = 0; this.vis = 0; }
    this.geo.instanceCount = k;
    if (k || this.wasDrawn) for (const name of ['iOff', 'iH', 'iUv', 'iAsp', 'iCol', 'iA']) { const at = this.geo.getAttribute(name) as THREE.InstancedBufferAttribute; at.clearUpdateRanges(); if (k) at.addUpdateRange(0, k * at.itemSize); at.needsUpdate = k > 0; }
    this.wasDrawn = k > 0;
  }
}
