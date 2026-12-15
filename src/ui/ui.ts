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
];
const KEYS: Record<string, string> = { charge: 'Space / drag', clap: 'C', snap: 'S', wave: 'W', smile: 'M', heart: 'hold K · N finale', draw: 'hold P', miss: 'I', lily: 'L', rose: 'O' };

export class UI {
  private rows: Record<string, HTMLLIElement> = {};
  private counts: Record<string, number> = {};
  private timers: Record<string, number> = {};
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
    r.classList.add('on'); clearTimeout(this.timers[id]); this.timers[id] = window.setTimeout(() => r.classList.remove('on'), 900);
  }
  on(id: string, v: boolean) { const r = this.rows[id]; if (r && !this.timers[id + 'x']) r.classList.toggle('on', v); }
  meter(id: string, v: number) { const i = this.rows[id]?.querySelector('.mt i') as HTMLElement; if (i) i.style.width = `${Math.round(v * 100)}%`; }
  status(t: Tracker, a: Audio, fps: number) {
    const hs = t.freshHands().length, f = !!t.freshFace();
    document.getElementById('sHands')!.textContent = t.camOn ? `Hands ${hs}` : 'No camera';
    document.getElementById('sFace')!.textContent = t.camOn ? `Face ${f ? '✓' : '–'}` : '';
    (document.getElementById('micBar') as HTMLElement).style.setProperty('--lv', `${Math.round(a.level * 100)}%`);
    document.getElementById('sFps')!.textContent = `${Math.round(fps)} fps`;
  }
}
