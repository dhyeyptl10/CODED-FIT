// Copies the MediaPipe Vision runtime into public/ so the body scan loads it from this site.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const to = join(root, 'public', 'mediapipe', 'wasm');
if (!existsSync(from)) {
  console.warn('[mediapipe] @mediapipe/tasks-vision is not installed; skipping copy.');
} else {
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
  console.log('[mediapipe] runtime copied to public/mediapipe/wasm');
}
