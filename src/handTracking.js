import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const LOCAL = { wasm: '/wasm', model: '/models/hand_landmarker.task' };
const CDN = {
  wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
  model: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
};

const OPTIONS = {
  runningMode: 'VIDEO',
  numHands: 2,
  minHandDetectionConfidence: 0.55,
  minHandPresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
};

export function cameraError(err) {
  const name = (err && err.name) || '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera blocked. Allow it in the address bar, then check macOS Settings › Privacy & Security › Camera.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found.';
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'The camera is busy in another app (Zoom, Meet, Photo Booth). Quit it and try again.';
  }
  return `Camera unavailable (${name || 'error'}).`;
}

export class HandTracker {
  constructor() {
    this.landmarker = null;
    this.lastTime = -1;
    this.source = 'none';
    this.failed = false;
  }

  async openCamera(video, { width = 1280, height = 720 } = {}) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('mediaDevices unavailable (serve the page over http://localhost or https)');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: width }, height: { ideal: height } },
    });
    video.srcObject = stream;
    await video.play().catch(() => {});
    return stream;
  }

  async init(onStatus = () => {}) {
    if (this.landmarker) return this.landmarker;

    const attempts = [
      { ...LOCAL, label: 'local' },
      { ...CDN, label: 'cdn' },
    ];

    let lastErr;
    for (const src of attempts) {
      try {
        onStatus(src.label === 'local' ? 'Loading hand model…' : 'Fetching hand model from CDN…');
        const fileset = await FilesetResolver.forVisionTasks(src.wasm);
        const base = { modelAssetPath: src.model, delegate: 'GPU' };

        try {
          this.landmarker = await HandLandmarker.createFromOptions(fileset, { ...OPTIONS, baseOptions: base });
        } catch {
          this.landmarker = await HandLandmarker.createFromOptions(fileset, {
            ...OPTIONS, baseOptions: { ...base, delegate: 'CPU' },
          });
        }
        this.source = src.label;
        return this.landmarker;
      } catch (err) {
        lastErr = err;
      }
    }
    this.failed = true;
    throw lastErr || new Error('hand model failed to load');
  }

  /** run inference when the video has a new frame; returns null when it does not */
  detect(video, now) {
    if (!this.landmarker || !video || video.readyState < 2) return null;
    if (video.currentTime === this.lastTime) return null;
    this.lastTime = video.currentTime;
    try {
      return this.landmarker.detectForVideo(video, now);
    } catch {
      return null;
    }
  }
}
