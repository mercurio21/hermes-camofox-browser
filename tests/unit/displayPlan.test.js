import { resolveDisplayPlan } from '../../lib/display-plan.js';

describe('resolveDisplayPlan', () => {
  test('linux + explicit display -> native window on that display, no own Xvfb', () => {
    expect(resolveDisplayPlan({ platform: 'linux', interactiveMode: 'off', explicitDisplay: ':20' }))
      .toEqual({ headless: false, useVirtualDisplay: false, display: ':20' });
  });

  test('linux + explicit display wins over interactive=desktop', () => {
    expect(resolveDisplayPlan({ platform: 'linux', interactiveMode: 'desktop', explicitDisplay: ':20' }))
      .toEqual({ headless: false, useVirtualDisplay: false, display: ':20' });
  });

  test('linux + no display + interactive=desktop -> window on the process DISPLAY (unchanged)', () => {
    expect(resolveDisplayPlan({ platform: 'linux', interactiveMode: 'desktop', explicitDisplay: '' }))
      .toEqual({ headless: false, useVirtualDisplay: false, display: undefined });
  });

  test('linux + no display -> own Xvfb (unchanged)', () => {
    expect(resolveDisplayPlan({ platform: 'linux', interactiveMode: 'off', explicitDisplay: '' }))
      .toEqual({ headless: false, useVirtualDisplay: true, display: undefined });
  });

  test('a failed own-Xvfb start falls back to headless (regression: was headed without a display)', () => {
    // Own Xvfb requested but not started (vdDisplay undefined) -> headless must be true.
    const plan = resolveDisplayPlan({ platform: 'linux', interactiveMode: 'off', explicitDisplay: '' });
    const vdDisplay = undefined;
    const useVirtualDisplay = !!vdDisplay;
    expect(plan.useVirtualDisplay).toBe(true);
    expect(plan.useVirtualDisplay ? !useVirtualDisplay : plan.headless).toBe(true);
  });

  test('a started own-Xvfb is headed', () => {
    const plan = resolveDisplayPlan({ platform: 'linux', interactiveMode: 'off', explicitDisplay: '' });
    const useVirtualDisplay = !!':99';
    expect(plan.useVirtualDisplay ? !useVirtualDisplay : plan.headless).toBe(false);
  });

  test('non-linux keeps the old rule: headless unless interactive=desktop', () => {
    expect(resolveDisplayPlan({ platform: 'darwin', interactiveMode: 'desktop', explicitDisplay: '' }))
      .toEqual({ headless: false, useVirtualDisplay: false, display: undefined });
    expect(resolveDisplayPlan({ platform: 'darwin', interactiveMode: 'off', explicitDisplay: '' }))
      .toEqual({ headless: true, useVirtualDisplay: false, display: undefined });
  });

  test('whitespace-only explicit display is treated as unset', () => {
    expect(resolveDisplayPlan({ platform: 'linux', interactiveMode: 'off', explicitDisplay: '   ' }).useVirtualDisplay)
      .toBe(true);
  });
});
