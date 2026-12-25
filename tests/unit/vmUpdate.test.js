import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const installer = resolve('deploy/install.sh');
const onLinux = process.platform === 'linux' ? describe : describe.skip;

onLinux('deploy/install.sh', () => {
  let w, env;
  const put = (p, text, mode) => { mkdirSync(dirname(join(w, p)), { recursive: true }); writeFileSync(join(w, p), text); if (mode) chmodSync(join(w, p), mode); };
  const get = p => readFileSync(join(w, p), 'utf8').trim();
  const sh = (cmd, cwd = w) => execFileSync('bash', ['-c', cmd], { cwd, encoding: 'utf8' });

  // A release whose smoke.mjs touches the profile like a newer Firefox and exits with `smoke`.
  function release(version, { smoke = 0, sha, browserMb = 1 } = {}) {
    rmSync(join(w, 'rel/latest'), { recursive: true, force: true });
    put('b/camoucat-bin', 'elf');
    mkdirSync(join(w, 'rel/browser-1.0-beta.2'), { recursive: true });
    sh('rm -f ../rel/browser-1.0-beta.2/b.zip; python3 -m zipfile -c ../rel/browser-1.0-beta.2/b.zip camoucat-bin', join(w, 'b'));
    const digest = sha || sh('sha256sum rel/browser-1.0-beta.2/b.zip').split(' ')[0];
    rmSync(join(w, 's'), { recursive: true, force: true });
    put('s/VERSION', version);
    put('s/deploy/hermes-camofox', `wrapper ${version}`);
    put('s/deploy/smoke.mjs', `import { writeFileSync } from 'node:fs'; writeFileSync(process.env.CAMOFOX_USER_DATA_DIR + '/state', 'new'); process.exit(${smoke});`);
    put('s/deploy/browser.env', `BROWSER_VERSION=1.0\nBROWSER_RELEASE=beta.2\nBROWSER_ASSET=b.zip\nBROWSER_SHA256=${digest}\nBROWSER_ZIP_MB=1\nBROWSER_UNPACKED_MB=${browserMb}\n`);
    put('rel/latest/VERSION', version);
    sh('tar -czf rel/latest/camofox-vm.tar.gz -C s .');
  }
  const run = (...args) => spawnSync('sh', [installer, 'latest', ...args], { env, encoding: 'utf8' });

  beforeEach(() => {
    w = mkdtempSync(join(tmpdir(), 'vm-update-'));
    put('bin/systemctl', `#!/bin/sh\necho "$@" >> ${w}/systemctl.log\n`, 0o755);
    put('opt/camofox/.version', 'v1');
    put('wrapper', 'wrapper v1');
    put('home/.camofox/firefox-profile/state', 'old');
    put('home/.cache/camoufox/version.json', '{}');
    env = { ...process.env, PATH: `${w}/bin:${process.env.PATH}`, CAMOFOX_BASE: `file://${w}/rel`, CAMOUFOX_UPSTREAM: `file://${w}/none`,
      CAMOFOX_DIR: `${w}/opt/camofox`, CAMOUFOX_DIR: `${w}/opt/camoufox`, CAMOFOX_WRAPPER: `${w}/wrapper`, CAMOFOX_UPDATER: `${w}/updater`,
      CAMOFOX_UNIT: `${w}/unit`, CAMOFOX_HOME: `${w}/home`, CAMOFOX_USER: sh('id -un').trim(),
      CAMOFOX_HEALTH: 'http://127.0.0.1:1/health', CAMOFOX_RETRY_SLEEP: '0' };
  });
  afterEach(() => rmSync(w, { recursive: true, force: true }));

  test('without --now only installs and starts the service', () => {
    const r = run(); // no release exists: any download would fail
    expect(r.status).toBe(0);
    expect(get('systemctl.log')).toContain('start --no-block hermes-camofox-update');
    expect(get('unit')).toContain(`ExecStart=${w}/updater latest --now`);
    expect(get('unit')).toContain(`Environment=CAMOFOX_BASE=file://${w}/rel`);
    expect(get('opt/camofox/.version')).toBe('v1');
  });

  test('switches server, wrapper and browser together, then has nothing to do', () => {
    release('v2');
    const r = run('--now');
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(get('opt/camofox/.version')).toBe('v2');
    expect(get('opt/camofox.old/.version')).toBe('v1');
    expect(get('wrapper')).toBe('wrapper v2');
    expect(JSON.parse(get('opt/camoufox/1.0-beta.2/version.json'))).toEqual({ version: '1.0', release: 'beta.2' });
    expect(get('opt/camoufox/1.0-beta.2/camoufox-bin')).toBe('elf');
    expect(get('home/.camofox/firefox-profile.bak/state')).toBe('old');
    expect(get('systemctl.log').split('\n').pop()).toBe('start hermes-camofox');
    expect(run('--now').stdout).toContain('current (v2');
  });

  test('puts server, wrapper and profile back when the pair does not work, and does not retry that build', () => {
    release('v2', { smoke: 1 });
    expect(run('--now').status).toBe(3);
    expect(get('opt/camofox/.version')).toBe('v1');
    expect(get('wrapper')).toBe('wrapper v1');
    expect(get('home/.camofox/firefox-profile/state')).toBe('old');
    expect(get('systemctl.log').split('\n').pop()).toBe('start hermes-camofox');
    const again = run('--now');
    expect(again.status).toBe(3);
    expect(again.stdout).toContain('failed its check');
    release('v3');
    expect(run('--now').status).toBe(0);
    expect(get('opt/camofox/.version')).toBe('v3');
  });

  test.each([
    ['a wrong checksum', { sha: '0'.repeat(64) }, 1, 'checksum mismatch'],
    ['no disk space', { browserMb: 999999999 }, 3, 'MB free'],
  ])('%s leaves the VM as it was', (_, opts, status, message) => {
    release('v2', opts);
    const r = run('--now');
    expect(r.status).toBe(status);
    expect(r.stdout).toContain(message);
    expect(get('opt/camofox/.version')).toBe('v1');
    expect(existsSync(join(w, 'systemctl.log'))).toBe(false);
  });
});
