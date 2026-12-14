import * as THREE from 'three';

// 4x4 sprite atlas drawn procedurally: roses, petals, many flowers, heart
export const A = { ROSE: [0, 1, 2], PETAL: [3, 4], FLOWER: [5, 6, 8, 9, 10, 11, 12, 13, 14, 15], HEART: 7 };

function rose(g: CanvasRenderingContext2D, s: number, base: string, dark: string, light: string) {
  g.save(); g.translate(s / 2, s / 2);
  // leaves
  g.fillStyle = '#2f7d3a';
  for (const a of [2.3, 3.9]) { g.save(); g.rotate(a); const lg = g.createLinearGradient(0, 0, 0, s * .46); lg.addColorStop(0, '#4fae4f'); lg.addColorStop(1, '#1f5a28'); g.fillStyle = lg; g.beginPath(); g.ellipse(0, s * .3, s * .09, s * .17, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  // petals from outside in, spiralling
  const layers = 5;
  for (let L = layers; L >= 1; L--) {
    const n = L + 3, R = s * 0.085 * L;
    for (let i = 0; i < n; i++) {
      g.save(); g.rotate(i / n * Math.PI * 2 + L * 0.7);
      const gr = g.createRadialGradient(0, -R * .4, R * .1, 0, -R * .3, R * 1.25);
      gr.addColorStop(0, light); gr.addColorStop(.55, base); gr.addColorStop(1, dark);
      g.fillStyle = gr; g.beginPath();
      g.moveTo(-R * .75, 0); g.bezierCurveTo(-R * .9, -R * 1.25, R * .9, -R * 1.25, R * .75, 0); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(80,0,20,.25)'; g.lineWidth = 1; g.stroke();
      g.restore();
    }
  }
  const c = g.createRadialGradient(0, 0, 0, 0, 0, s * .08); c.addColorStop(0, dark); c.addColorStop(1, base);
  g.fillStyle = c; g.beginPath(); g.arc(0, 0, s * .07, 0, Math.PI * 2); g.fill();
  g.restore();
}
function petal(g: CanvasRenderingContext2D, s: number, col: string) {
  g.save(); g.translate(s / 2, s / 2); g.rotate(.4);
  const gr = g.createLinearGradient(0, -s * .3, 0, s * .3); gr.addColorStop(0, '#fff'); gr.addColorStop(.5, col); gr.addColorStop(1, col);
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, s * .32); g.bezierCurveTo(-s * .3, s * .1, -s * .22, -s * .3, 0, -s * .34); g.bezierCurveTo(s * .22, -s * .3, s * .3, s * .1, 0, s * .32); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, s * .28); g.lineTo(0, -s * .2); g.stroke();
  g.restore();
}
function blossom(g: CanvasRenderingContext2D, s: number, col: string, mid: string) {
  g.save(); g.translate(s / 2, s / 2);
  for (let i = 0; i < 5; i++) {
    g.save(); g.rotate(i / 5 * Math.PI * 2);
    const gr = g.createRadialGradient(0, -s * .2, 2, 0, -s * .18, s * .26); gr.addColorStop(0, '#fff'); gr.addColorStop(1, col);
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-s * .26, -s * .1, -s * .2, -s * .42, 0, -s * .36); g.bezierCurveTo(s * .2, -s * .42, s * .26, -s * .1, 0, 0); g.fill(); g.restore();
  }
  g.fillStyle = mid; for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * s * .05, Math.sin(a) * s * .05, s * .025, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
function heart(g: CanvasRenderingContext2D, s: number) {
  g.save(); g.translate(s / 2, s * .55); const k = s * .36;
  const gr = g.createRadialGradient(-k * .3, -k * .5, 2, 0, 0, k * 1.3); gr.addColorStop(0, '#ffd1e6'); gr.addColorStop(.5, '#ff4f9a'); gr.addColorStop(1, '#c2185b');
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, k * .75);
  g.bezierCurveTo(-k * 1.4, -k * .2, -k * .7, -k * 1.25, 0, -k * .5); g.bezierCurveTo(k * .7, -k * 1.25, k * 1.4, -k * .2, 0, k * .75); g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(-k * .45, -k * .45, k * .16, k * .1, -.6, 0, Math.PI * 2); g.fill();
  g.restore();
}

function tulip(g: CanvasRenderingContext2D, s: number, col: string, dark: string) {
  g.save(); g.translate(s / 2, s * .55);
  g.strokeStyle = '#3f8f3f'; g.lineWidth = s * .04; g.beginPath(); g.moveTo(0, s * .05); g.quadraticCurveTo(s * .04, s * .25, 0, s * .4); g.stroke();
  const gr = g.createLinearGradient(0, -s * .35, 0, s * .1); gr.addColorStop(0, col); gr.addColorStop(1, dark);
  for (const [dx, w] of [[-.13, .16], [.13, .16], [0, .17]] as const) {
    g.fillStyle = gr; g.beginPath(); g.moveTo(s * (dx - w * .9), 0); g.bezierCurveTo(s * (dx - w), -s * .3, s * (dx - w * .2), -s * .38, s * dx, -s * .34); g.bezierCurveTo(s * (dx + w * .2), -s * .38, s * (dx + w), -s * .3, s * (dx + w * .9), 0); g.closePath(); g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.ellipse(-s * .05, -s * .2, s * .03, s * .1, 0, 0, Math.PI * 2); g.fill();
  g.restore();
}
function sunflower(g: CanvasRenderingContext2D, s: number) {
  g.save(); g.translate(s / 2, s / 2);
  for (let L = 0; L < 2; L++) for (let i = 0; i < 18; i++) { g.save(); g.rotate(i / 18 * Math.PI * 2 + L * .17); const gr = g.createLinearGradient(0, -s * .44, 0, -s * .14); gr.addColorStop(0, L ? '#ffd23f' : '#f5a623'); gr.addColorStop(1, '#e88a00'); g.fillStyle = gr; g.beginPath(); g.ellipse(0, -s * .29, s * .055, s * .16, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  const c = g.createRadialGradient(0, 0, 0, 0, 0, s * .16); c.addColorStop(0, '#3b2412'); c.addColorStop(1, '#6b3e1a'); g.fillStyle = c; g.beginPath(); g.arc(0, 0, s * .16, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,210,120,.35)'; for (let i = 0; i < 40; i++) { const a = i * 2.4, r = Math.sqrt(i) * s * .023; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, s * .01, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
function daisy(g: CanvasRenderingContext2D, s: number) {
  g.save(); g.translate(s / 2, s / 2);
  for (let i = 0; i < 16; i++) { g.save(); g.rotate(i / 16 * Math.PI * 2); const gr = g.createLinearGradient(0, -s * .44, 0, 0); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#e9eef7'); g.fillStyle = gr; g.beginPath(); g.ellipse(0, -s * .25, s * .045, s * .19, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  const c = g.createRadialGradient(-s * .03, -s * .03, 0, 0, 0, s * .11); c.addColorStop(0, '#ffe680'); c.addColorStop(1, '#f2a900'); g.fillStyle = c; g.beginPath(); g.arc(0, 0, s * .1, 0, Math.PI * 2); g.fill();
  g.restore();
}
function lotus(g: CanvasRenderingContext2D, s: number) {
  g.save(); g.translate(s / 2, s * .62);
  const petal = (a: number, len: number, w: number, c0: string, c1: string) => { g.save(); g.rotate(a); const gr = g.createLinearGradient(0, -len, 0, 0); gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-w, -len * .4, -w * .5, -len * .9, 0, -len); g.bezierCurveTo(w * .5, -len * .9, w, -len * .4, 0, 0); g.fill(); g.restore(); };
  for (const a of [-1.25, 1.25, -.8, .8]) petal(a, s * .34, s * .16, '#ff8fc0', '#fff0f6');
  for (const a of [-.4, .4, 0]) petal(a, s * .42, s * .15, '#ff5aa0', '#ffe3ef');
  g.restore();
}
function cherry(g: CanvasRenderingContext2D, s: number) {
  g.save(); g.translate(s / 2, s / 2);
  for (let i = 0; i < 5; i++) {
    g.save(); g.rotate(i / 5 * Math.PI * 2);
    const gr = g.createRadialGradient(0, -s * .1, 2, 0, -s * .22, s * .24); gr.addColorStop(0, '#ff9ec6'); gr.addColorStop(.6, '#ffd6e8'); gr.addColorStop(1, '#fff4f9');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-s * .22, -s * .12, -s * .2, -s * .38, -s * .04, -s * .38); g.lineTo(0, -s * .33); g.lineTo(s * .04, -s * .38); g.bezierCurveTo(s * .2, -s * .38, s * .22, -s * .12, 0, 0); g.fill(); g.restore();
  }
  g.strokeStyle = '#d94f8a'; g.lineWidth = 1.5; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * s * .09, Math.sin(a) * s * .09); g.stroke(); g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(Math.cos(a) * s * .09, Math.sin(a) * s * .09, 2, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
function hibiscus(g: CanvasRenderingContext2D, s: number) {
  g.save(); g.translate(s / 2, s / 2);
  for (let i = 0; i < 5; i++) { g.save(); g.rotate(i / 5 * Math.PI * 2 + .3); const gr = g.createRadialGradient(0, 0, 2, 0, -s * .2, s * .3); gr.addColorStop(0, '#8a0a2a'); gr.addColorStop(.35, '#ff3b5c'); gr.addColorStop(1, '#ff8a5c'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-s * .3, -s * .1, -s * .26, -s * .46, 0, -s * .4); g.bezierCurveTo(s * .26, -s * .46, s * .3, -s * .1, 0, 0); g.fill(); g.restore(); }
  g.strokeStyle = '#ffd23f'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(s * .16, -s * .2); g.stroke(); g.fillStyle = '#ffe680'; g.beginPath(); g.arc(s * .17, -s * .21, 4, 0, Math.PI * 2); g.fill();
  g.restore();
}
function aster(g: CanvasRenderingContext2D, s: number) {
  g.save(); g.translate(s / 2, s / 2);
  for (let L = 0; L < 3; L++) for (let i = 0; i < 22; i++) { g.save(); g.rotate(i / 22 * Math.PI * 2 + L * .14); g.fillStyle = ['#7b4dff', '#a17bff', '#c9b2ff'][L]; g.beginPath(); g.ellipse(0, -s * (.3 - L * .07), s * .025, s * (.14 - L * .03), 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  g.fillStyle = '#ffcf3f'; g.beginPath(); g.arc(0, 0, s * .07, 0, Math.PI * 2); g.fill();
  g.restore();
}
function marigold(g: CanvasRenderingContext2D, s: number) {
  g.save(); g.translate(s / 2, s / 2);
  for (let L = 5; L >= 1; L--) { const n = 8 + L * 2; for (let i = 0; i < n; i++) { g.save(); g.rotate(i / n * Math.PI * 2 + L); g.fillStyle = L % 2 ? '#ff8a00' : '#ffb300'; g.beginPath(); g.arc(0, -s * .075 * L, s * .05, 0, Math.PI * 2); g.fill(); g.strokeStyle = 'rgba(160,60,0,.35)'; g.lineWidth = 1; g.stroke(); g.restore(); } }
  g.restore();
}

export function makeAtlas() {
  const s = 128, c = document.createElement('canvas'); c.width = s * 4; c.height = s * 4;
  const g = c.getContext('2d')!;
  const cell = (i: number, f: (g: CanvasRenderingContext2D) => void) => { g.save(); g.translate((i % 4) * s, Math.floor(i / 4) * s); f(g); g.restore(); };
  cell(0, g => rose(g, s, '#d4143a', '#7a0019', '#ff6b84'));
  cell(1, g => rose(g, s, '#ff4f8b', '#a8124d', '#ffc2d7'));
  cell(2, g => rose(g, s, '#ffa3c4', '#d0507f', '#fff0f5'));
  cell(3, g => petal(g, s, '#ff4f8b'));
  cell(4, g => petal(g, s, '#ffb3cf'));
  cell(5, g => blossom(g, s, '#ff9ec4', '#ffd23f'));
  cell(6, g => blossom(g, s, '#fff6fb', '#ffb13b'));
  cell(7, g => heart(g, s));
  cell(8, g => tulip(g, s, '#ff3b5c', '#a8123a'));
  cell(9, g => sunflower(g, s));
  cell(10, g => daisy(g, s));
  cell(11, g => lotus(g, s));
  cell(12, g => cherry(g, s));
  cell(13, g => hibiscus(g, s));
  cell(14, g => aster(g, s));
  cell(15, g => marigold(g, s));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
