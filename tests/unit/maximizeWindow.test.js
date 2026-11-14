import { describe, test, expect } from '@jest/globals';
import { maximizeArgs, shouldMaximize } from '../../lib/maximize-window.js';

describe('maximizeArgs', () => {
  test('asks the WM to maximize both axes via _NET_WM_STATE, no pixel size', () => {
    const args = maximizeArgs(0x1400047);
    expect(args).toEqual(['-i', '-r', '0x1400047', '-b', 'add,maximized_vert,maximized_horz']);
    expect(args.join(' ')).not.toMatch(/\d{3,4}x\d{3,4}/);
  });

  test('rejects a non-positive window id', () => {
    expect(() => maximizeArgs(0)).toThrow();
    expect(() => maximizeArgs(-1)).toThrow();
  });
});

describe('shouldMaximize', () => {
  test('only on Linux with a native desktop display', () => {
    expect(shouldMaximize({ platform: 'linux', interactiveMode: 'desktop', explicitDisplay: ':22' })).toBe(true);
    expect(shouldMaximize({ platform: 'linux', interactiveMode: 'desktop', explicitDisplay: '' })).toBe(false);
    expect(shouldMaximize({ platform: 'linux', interactiveMode: 'novnc', explicitDisplay: '' })).toBe(false);
    expect(shouldMaximize({ platform: 'darwin', interactiveMode: 'desktop', explicitDisplay: ':22' })).toBe(false);
  });
});
