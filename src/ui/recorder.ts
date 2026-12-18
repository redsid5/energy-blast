import type { Audio } from '../audio/audio';
import type { Stage } from '../fx/stage';

// Records the final composited canvas plus effect sounds and your mic.
// In 4K mode the canvas is rendered at 3840 px wide for the length of the recording.
export class Recorder {
  private mr: MediaRecorder | null = null; private chunks: Blob[] = []; private stage: Stage | null = null;
  constructor(private canvas: HTMLCanvasElement, private audio: Audio) {}
  // Returns an error message for the UI if recording can't start in this browser.
  toggle(stage: Stage, uhd: boolean): string | null {
    if (this.mr) { this.stop(); return null; }
    if (typeof MediaRecorder === 'undefined' || !this.canvas.captureStream) return 'Recording is not supported in this browser';
    try { this.start(stage, uhd); return null; }
    catch (e) { console.warn(e); this.mr = null; stage.setRecordWidth(0); return 'Could not start recording'; }
  }
  private start(stage: Stage, uhd: boolean) {
    this.audio.ensure(); this.stage = stage;
    if (uhd) stage.setRecordWidth(3840);
    const tracks = [...this.canvas.captureStream(uhd ? 30 : 60).getVideoTracks()];
    if (this.audio.recDest) tracks.push(...this.audio.recDest.stream.getAudioTracks());
    const type = ['video/mp4;codecs=avc1,mp4a', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    this.mr = new MediaRecorder(new MediaStream(tracks), { mimeType: type, videoBitsPerSecond: uhd ? 40_000_000 : 14_000_000 });
    this.chunks = []; this.mr.ondataavailable = e => e.data.size && this.chunks.push(e.data);
    this.mr.onstop = () => {
      const blob = new Blob(this.chunks, { type: type.split(';')[0] || 'video/webm' });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      const d = new Date(), pad = (n: number) => String(n).padStart(2, '0');
      link.href = url; link.download = `energy-blast-${uhd ? '4k-' : ''}${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
    this.mr.start(250);
    document.getElementById('recBtn')!.classList.add('on'); document.getElementById('recTxt')!.textContent = uhd ? 'Stop 4K' : 'Stop';
  }
  stop() {
    if (this.mr?.state !== 'inactive') this.mr?.stop(); this.mr = null; this.stage?.setRecordWidth(0);
    document.getElementById('recBtn')!.classList.remove('on'); document.getElementById('recTxt')!.textContent = 'Record';
  }
}
