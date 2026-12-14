import type { Audio } from '../audio/audio';

// Records the final composited canvas plus effect sounds and your mic into a .webm
export class Recorder {
  private mr: MediaRecorder | null = null; private chunks: Blob[] = [];
  constructor(private canvas: HTMLCanvasElement, private audio: Audio) {}
  toggle() { this.mr ? this.stop() : this.start(); }
  start() {
    const a = this.audio.ensure();
    const tracks = [...this.canvas.captureStream(60).getVideoTracks()];
    if (this.audio.recDest) tracks.push(...this.audio.recDest.stream.getAudioTracks());
    const type = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    this.mr = new MediaRecorder(new MediaStream(tracks), { mimeType: type, videoBitsPerSecond: 12_000_000 });
    this.chunks = []; this.mr.ondataavailable = e => e.data.size && this.chunks.push(e.data);
    this.mr.onstop = () => {
      const blob = new Blob(this.chunks, { type: type.split(';')[0] || 'video/webm' });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      const d = new Date(), pad = (n: number) => String(n).padStart(2, '0');
      link.href = url; link.download = `energy-blast-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
    this.mr.start(250); void a;
    document.getElementById('recBtn')!.classList.add('on'); document.getElementById('recTxt')!.textContent = 'Stop';
  }
  stop() {
    this.mr?.stop(); this.mr = null;
    document.getElementById('recBtn')!.classList.remove('on'); document.getElementById('recTxt')!.textContent = 'Record';
  }
}
