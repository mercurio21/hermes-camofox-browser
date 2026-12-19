// Size of a native X display, so the browser fingerprint/window matches the real screen
// instead of a random one (a random 1920x1080 on a 1440x900 desktop cuts off the right side).
import { execFile } from 'node:child_process';

// `xdotool getdisplaygeometry` prints "W H". Returns [w, h] or null.
export function parseDisplayGeometry(text) {
  const m = /^\s*(\d{3,5})\s+(\d{3,5})\s*$/.exec(String(text || ''));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

// Best effort: any failure (no xdotool, display gone) returns null and the caller keeps its default.
export function detectDisplaySize(display, { timeoutMs = 3000 } = {}) {
  return new Promise((resolve) => {
    if (!display) return resolve(null);
    execFile('xdotool', ['getdisplaygeometry'], { env: { ...process.env, DISPLAY: display }, timeout: timeoutMs },
      (err, stdout) => resolve(err ? null : parseDisplayGeometry(stdout)));
  });
}
