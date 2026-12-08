// Copies the MediaPipe WASM runtime next to the app and caches the hand model,
// so tracking works offline. Every step is best-effort: the app falls back to
// the CDN at runtime if these files are missing.
import { cp, mkdir, access, writeFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const exists = async (p) => { try { await access(p); return true; } catch { return false; } };

async function copyWasm() {
  const from = resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm');
  const to = resolve(root, 'public/wasm');
  if (!(await exists(from))) {
    console.warn('[setup] @mediapipe/tasks-vision not installed yet — skipping WASM copy (CDN fallback is used).');
    return;
  }
  await mkdir(to, { recursive: true });
  await cp(from, to, { recursive: true });
  console.log('[setup] copied MediaPipe WASM → public/wasm');
}

async function fetchModel() {
  const to = resolve(root, 'public/models/hand_landmarker.task');
  if ((await exists(to)) && (await stat(to)).size > 100000) {
    console.log('[setup] hand model already cached');
    return;
  }
  await mkdir(dirname(to), { recursive: true });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(MODEL_URL, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 100000) throw new Error(`model too small (${buf.length} bytes)`);
    await writeFile(to, buf);
    console.log(`[setup] cached hand model (${(buf.length / 1024).toFixed(0)} KB) → public/models`);
  } catch (err) {
    console.warn(`[setup] could not cache the hand model (${err.message}) — the app will fetch it from the CDN.`);
  } finally {
    clearTimeout(timer);
  }
}

const soft = async (fn) => { try { await fn(); } catch (err) { console.warn('[setup]', err.message); } };

await soft(copyWasm);
await soft(fetchModel);
