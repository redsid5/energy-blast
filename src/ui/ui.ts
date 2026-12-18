import type { Tracker } from '../input/tracker';
import type { Audio } from '../audio/audio';

const LIST: [string, string, string, boolean][] = [
  ['charge', '⚡', 'Energy charge', true],
  ['clap', '👏', 'Clap', false],
  ['snap', '🫰', 'Snap', false],
  ['wave', '👋', 'Wave', false],
  ['smile', '😊', 'Smile', true],
  ['heart', '🫶', 'Heart hands', false],
  ['draw', '☝️', 'Draw with light', false],
  ['miss', '🤍', '“I miss you” sign', false],
  ['lily', '🌸', 'Lily bouquet', false],
  ['rose', '🌹', 'Language of love', false],
  ['fluid', '🌊', 'Liquid light', false],
];
const KEYS: Record<string, string> = { charge: 'Space', clap: 'C', snap: 'S', wave: 'W', smile: 'M', heart: 'K · N', draw: 'hold P', miss: 'I', lily: 'L', rose: 'O', fluid: 'G' };

export class UI {
  private rows: Record<string, HTMLLIElement> = {};
  private counts: Record<string, number> = {};
  private timers: Record<string, number> = {};
  private hitUntil: Record<string, number> = {};
  constructor() {
    const ul = document.getElementById('gestures')!;
    for (const [id, ic, nm, meter] of LIST) {
      const li = document.createElement('li'); if (meter) li.classList.add('meter');
      li.innerHTML = `<span class="ic">${ic}</span><span class="nm">${nm}</span><span class="ct"></span><span class="mt"><i></i></span>`;
      ul.appendChild(li); this.rows[id] = li; this.counts[id] = 0;
    }
  }
  setDemo(demo: boolean) {
    for (const [id] of LIST) (this.rows[id].querySelector('.ct') as HTMLElement).textContent = demo ? KEYS[id] : '';
  }
  hit(id: string, label?: string) {
    const r = this.rows[id]; if (!r) return;
    this.counts[id]++; const ct = r.querySelector('.ct') as HTMLElement;
    if (!ct.textContent || /^×?\d+$/.test(ct.textContent)) ct.textContent = label || `${this.counts[id]}`;
    r.classList.add('on'); this.hitUntil[id] = performance.now() + 900; clearTimeout(this.timers[id]); this.timers[id] = window.setTimeout(() => r.classList.remove('on'), 900);
  }
  // continuous highlight; a recent hit() flash is not cut short by a per-frame 'off'
  on(id: string, v: boolean) { if (!v && this.hitUntil[id] > performance.now()) return; this.rows[id]?.classList.toggle('on', v); }
  meter(id: string, v: number) { const i = this.rows[id]?.querySelector('.mt i') as HTMLElement; if (i) i.style.width = `${Math.round(v * 100)}%`; }
  private el = { hands: document.getElementById('sHands')!, face: document.getElementById('sFace')!, mic: document.getElementById('micBar')!, fps: document.getElementById('sFps')! };
  status(t: Tracker, a: Audio, fps: number) {
    const hs = t.freshHands().length, f = !!t.freshFace();
    this.el.hands.textContent = t.camOn ? `Hands ${hs}` : 'No camera';
    this.el.face.textContent = t.camOn ? `Face ${f ? '✓' : '–'}` : '';
    this.el.mic.style.setProperty('--lv', `${Math.round(a.level * 100)}%`);
    this.el.fps.textContent = `${Math.round(fps)} fps`;
  }
}
