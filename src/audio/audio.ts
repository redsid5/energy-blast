// Mic onset detection (snaps / claps) + synthesized sound effects on a master bus
// that can also feed the recorder.

export type Onset = { t: number; peak: number; centroid: number };

export class Audio {
  ctx: AudioContext | null = null;
  master!: GainNode;
  recDest: MediaStreamAudioDestinationNode | null = null;
  private an: AnalyserNode | null = null;
  private td = new Float32Array(2048);
  private fd = new Float32Array(1024);
  private base = 0.01;
  private lastOnset = 0;
  level = 0;
  micOn = false;
  private hum: { o: OscillatorNode; o2: OscillatorNode; g: GainNode; f: BiquadFilterNode } | null = null;

  ensure() {
    if (!this.ctx) {
      const C = (window.AudioContext || (window as any).webkitAudioContext);
      this.ctx = new C();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.9;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      this.recDest = this.ctx.createMediaStreamDestination();
      comp.connect(this.recDest);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  async startMic() {
    const ctx = this.ensure();
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const src = ctx.createMediaStreamSource(st);
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300; // ignore voice rumble
      this.an = ctx.createAnalyser(); this.an.fftSize = 2048; this.an.smoothingTimeConstant = 0;
      src.connect(hp).connect(this.an);
      if (this.recDest) { const g = ctx.createGain(); g.gain.value = 1; src.connect(g).connect(this.recDest); }
      this.micOn = true;
    } catch { this.micOn = false; }
  }

  // Call every frame. Returns an onset if a sharp transient (snap/clap) was heard.
  poll(): Onset | null {
    if (!this.an || !this.ctx) return null;
    this.an.getFloatTimeDomainData(this.td);
    let pk = 0, sum = 0;
    for (let i = 0; i < this.td.length; i++) { const a = Math.abs(this.td[i]); if (a > pk) pk = a; sum += this.td[i] * this.td[i]; }
    const rms = Math.sqrt(sum / this.td.length);
    this.level = this.level * 0.8 + Math.min(1, rms * 8) * 0.2;
    const now = performance.now();
    const hit = pk > 0.07 && pk > this.base * 5 && now - this.lastOnset > 150;
    this.base = this.base * 0.95 + rms * 0.05;
    if (!hit) return null;
    this.lastOnset = now;
    this.an.getFloatFrequencyData(this.fd);
    // spectral centroid: snaps are bright and thin, claps are broader and lower
    const binHz = this.ctx.sampleRate / this.an.fftSize;
    let num = 0, den = 0;
    for (let i = 4; i < this.fd.length; i++) { const m = Math.pow(10, this.fd[i] / 20); num += m * i * binHz; den += m; }
    return { t: now, peak: pk, centroid: den ? num / den : 0 };
  }

  // ---------- synth ----------
  private tone(f: number, d: number, v = 0.2, type: OscillatorType = 'sine', f2?: number, delay = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + d);
  }
  private noise(d: number, v = 0.3, fq = 1200, q = 1, delay = 0, type: BiquadFilterType = 'bandpass') {
    const c = this.ctx; if (!c) return;
    const b = c.createBuffer(1, Math.max(1, c.sampleRate * d), c.sampleRate), ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 2.2);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = type; f.frequency.value = fq; f.Q.value = q; g.gain.value = v; s.buffer = b;
    s.connect(f).connect(g).connect(this.master); s.start(c.currentTime + delay);
  }
  whistle() { this.tone(500 + Math.random() * 200, 0.9, 0.03, 'sine', 1500 + Math.random() * 500); }
  boom(big = false) { this.noise(big ? 2.4 : 1.3, big ? 1 : 0.6, big ? 80 : 150 + Math.random() * 100, 0.6); this.tone(big ? 45 : 60, big ? 1.5 : 0.7, big ? 0.5 : 0.25, 'sine', 25); }
  crackle(n = 12) { for (let i = 0; i < n; i++) this.noise(0.04, 0.16, 2500 + Math.random() * 3000, 2, Math.random() * 0.8); }
  clap() { this.noise(0.35, 0.5, 1800, 0.8); this.noise(0.9, 0.25, 300, 0.7); }
  snap() { [1318, 1760, 2093].forEach((f, i) => this.tone(f, 0.9, 0.07, 'triangle', undefined, i * 0.05)); this.noise(0.15, 0.15, 5000, 3); }
  chime() { [880, 1108, 1318, 1760].forEach((f, i) => this.tone(f, 1.4, 0.08, 'triangle', undefined, i * 0.11)); }
  sparkle() { for (let i = 0; i < 5; i++) this.tone(1800 + Math.random() * 1800, 0.25, 0.03, 'sine', undefined, i * 0.06); }
  whoosh(k = 0.5) { this.noise(0.45, 0.25 + k * 0.2, 600 + k * 1800, 0.8); this.tone(180 + k * 400, 0.4, 0.08, 'sawtooth', 600 + k * 900); }
  zap() { this.noise(0.07, 0.1, 3000 + Math.random() * 3000, 4); }
  beam() { this.noise(1.6, 0.6, 400, 0.4, 0, 'lowpass'); this.tone(220, 1.4, 0.25, 'sawtooth', 55); }
  humStart() {
    const c = this.ctx; if (!c || this.hum) return;
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = 55; o2.frequency.value = 111;
    f.type = 'lowpass'; f.frequency.value = 400; g.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(g).connect(this.master); o.start(); o2.start();
    this.hum = { o, o2, g, f };
  }
  humSet(k: number) {
    if (!this.hum || !this.ctx) return; const t = this.ctx.currentTime;
    this.hum.o.frequency.setTargetAtTime(55 + k * 220, t, 0.08); this.hum.o2.frequency.setTargetAtTime(111 + k * 440, t, 0.08);
    this.hum.f.frequency.setTargetAtTime(350 + k * 3200, t, 0.1); this.hum.g.gain.setTargetAtTime(k > 0.005 ? 0.015 + k * 0.08 : 0, t, 0.1);
  }
  humStop() { if (!this.hum || !this.ctx) return; const h = this.hum; this.hum = null; h.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); setTimeout(() => { try { h.o.stop(); h.o2.stop(); } catch {} }, 400); }
}
