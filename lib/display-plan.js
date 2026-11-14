// Decides how Camoufox gets a display. Pure function: no env reads, no side effects.
//
// - explicitDisplay (e.g. CAMOFOX_X_DISPLAY=":20") on Linux: open the window on that X display.
//   No own Xvfb is started, and virtual_display is not passed to camoufox-js (it would override DISPLAY).
// - interactiveMode=desktop on Linux without an explicit display: window on the process DISPLAY (old behaviour).
// - Linux default: own Xvfb, headed (old behaviour).
// - Other platforms: headed only for interactiveMode=desktop, else headless (old behaviour).
export function resolveDisplayPlan({ platform, interactiveMode, explicitDisplay }) {
  const explicit = String(explicitDisplay || '').trim() || undefined;
  if (platform !== 'linux') {
    return { headless: interactiveMode !== 'desktop', useVirtualDisplay: false, display: undefined };
  }
  if (explicit) {
    return { headless: false, useVirtualDisplay: false, display: explicit };
  }
  if (interactiveMode === 'desktop') {
    return { headless: false, useVirtualDisplay: false, display: undefined };
  }
  return { headless: false, useVirtualDisplay: true, display: undefined };
}
