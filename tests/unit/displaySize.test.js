import { parseDisplayGeometry, detectDisplaySize } from '../../lib/display-size.js';

describe('display-size', () => {
  test('parses xdotool getdisplaygeometry output', () => {
    expect(parseDisplayGeometry('1440 900\n')).toEqual([1440, 900]);
    expect(parseDisplayGeometry('1920 1080')).toEqual([1920, 1080]);
  });
  test('rejects garbage', () => {
    expect(parseDisplayGeometry('')).toBeNull();
    expect(parseDisplayGeometry('cannot open display')).toBeNull();
    expect(parseDisplayGeometry(undefined)).toBeNull();
  });
  test('no display or unreachable display gives null', async () => {
    expect(await detectDisplaySize('')).toBeNull();
    expect(await detectDisplaySize(':9999')).toBeNull();
  });
});
