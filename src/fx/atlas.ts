import * as THREE from 'three';

// 4x2 sprite atlas drawn procedurally: 0-2 roses, 3-4 petals, 5-6 blossoms, 7 heart
export const A = { ROSE: [0, 1, 2], PETAL: [3, 4], FLOWER: [5, 6], HEART: 7 };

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

export function makeAtlas() {
  const s = 128, c = document.createElement('canvas'); c.width = s * 4; c.height = s * 2;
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
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
