// Maximize the browser window on a native X desktop via the window manager.
// Pure helpers: no pixel size is given — the WM fits the window into the work area.

export function maximizeArgs(windowId) {
  if (!Number.isInteger(windowId) || windowId <= 0) {
    throw new Error(`invalid window id: ${windowId}`);
  }
  // wmctrl -i: window id; -r: target; -b add,...: set _NET_WM_STATE via the WM.
  return ['-i', '-r', `0x${windowId.toString(16)}`, '-b', 'add,maximized_vert,maximized_horz'];
}

// Maximize only when we drive a real desktop display on Linux (not novnc/virtual).
export function shouldMaximize({ platform, interactiveMode, explicitDisplay }) {
  return platform === 'linux' && interactiveMode === 'desktop' && Boolean(explicitDisplay);
}
