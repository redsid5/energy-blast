import { describe, it, expect } from 'vitest';
import { Gestures, openCount, size, type GEvent } from '../src/gestures/engine';
import type { Hand, Pt } from '../src/input/tracker';

// Synthetic 21-point hands in screen pixels (y grows downward), fingers pointing up.
// Landmark order follows MediaPipe: 0 wrist, 1-4 thumb, 5-8 index, 9-12 middle, 13-16 ring, 17-20 pinky.
type Pose = 'open' | 'fist' | 'pinch';
function hand(cx: number, cy: number, s: number, pose: Pose, mirror = false): Hand {
  const m = mirror ? -1 : 1, P = (x: number, y: number): Pt => ({ x: cx + x * s * m, y: cy + y * s, z: 0 });
  const pts: Pt[] = [P(0, 1)];
  // thumb
  if (pose === 'fist') pts.push(P(-0.35, 0.7), P(-0.45, 0.45), P(-0.4, 0.25), P(-0.3, 0.1));
  else pts.push(P(-0.4, 0.6), P(-0.6, 0.35), P(-0.8, 0.15), P(-0.95, 0));
  for (const fx of [-0.3, 0, 0.25, 0.5]) {
    if (pose === 'fist') pts.push(P(fx, 0), P(fx, -0.25), P(fx, 0.05), P(fx, 0.25));
    else pts.push(P(fx, 0), P(fx, -0.4), P(fx, -0.65), P(fx, -0.9));
  }
  if (pose === 'pinch') pts[4] = { ...pts[12] }; // thumb tip on the middle fingertip (snap pose)
  return { pts, label: 'Right' };
}

function run(g: Gestures, frames: [number, Hand[]][], onsetAt?: number) {
  const out: GEvent[] = [];
  for (const [t, hs] of frames) {
    g.update(hs, null, onsetAt !== undefined && t === onsetAt ? { t, peak: 0.4, centroid: 5000 } : null, t, 1280, 720);
    out.push(...g.events);
  }
  return out;
}
const types = (e: GEvent[]) => e.map(x => x.type);

describe('hand pose helpers', () => {
  it('counts extended fingers', () => {
    expect(openCount(hand(400, 300, 100, 'open').pts)).toBe(4);
    expect(openCount(hand(400, 300, 100, 'fist').pts)).toBe(0);
  });
  it('measures hand size from wrist to middle knuckle', () => {
    expect(size(hand(400, 300, 120, 'open').pts)).toBeCloseTo(120, 5);
  });
});

describe('Gestures', () => {
  it('stays quiet for a still open hand', () => {
    const g = new Gestures(), h = hand(600, 360, 100, 'open');
    const ev = run(g, Array.from({ length: 60 }, (_, i) => [i * 33, [h]] as [number, Hand[]]));
    expect(ev).toEqual([]);
  });

  it('detects a visual clap when two open hands rush together', () => {
    const g = new Gestures(), frames: [number, Hand[]][] = [];
    for (let i = 0; i <= 8; i++) {
      const half = 260 - i * 30; // palms 520px apart -> 40px apart
      frames.push([i * 33, [hand(640 - half, 360, 100, 'open'), hand(640 + half, 360, 100, 'open', true)]]);
    }
    expect(types(run(g, frames))).toContain('clap');
  });

  it('detects a wave from fingertips swinging side to side', () => {
    const g = new Gestures(), frames: [number, Hand[]][] = [];
    for (let i = 0; i < 30; i++) frames.push([i * 40, [hand(600 + Math.sin(i * 0.9) * 60, 360, 100, 'open')]]);
    expect(types(run(g, frames))).toContain('wave');
  });

  it('charges on a held fist twist and releases when the hand opens', () => {
    const g = new Gestures(), frames: [number, Hand[]][] = [];
    let t = 0;
    for (let i = 0; i < 8; i++) frames.push([(t += 33), [hand(600, 360, 100, 'fist')]]);
    for (let i = 0; i < 8; i++) frames.push([(t += 33), [hand(600, 360, 100, 'fist', true)]]); // forearm rotated
    for (let i = 0; i < 4; i++) frames.push([(t += 33), [hand(600, 360, 100, 'open')]]);
    const ev = types(run(g, frames));
    expect(ev).toContain('twist');
    expect(ev.indexOf('release')).toBeGreaterThan(ev.indexOf('twist'));
  });

  it('turns a sharp sound into a snap when a hand is in the snap pose', () => {
    const g = new Gestures(); g.micOn = true;
    const frames: [number, Hand[]][] = [[0, [hand(600, 360, 100, 'pinch')]], [33, [hand(600, 360, 100, 'open')]], [66, [hand(600, 360, 100, 'open')]]];
    expect(types(run(g, frames, 66))).toEqual(['snap']);
  });

  it('ignores a sharp sound with no hands and a quiet peak', () => {
    const g = new Gestures(); g.micOn = true;
    g.update([], null, { t: 0, peak: 0.05, centroid: 2000 }, 0, 1280, 720);
    expect(g.events).toEqual([]);
  });
});
