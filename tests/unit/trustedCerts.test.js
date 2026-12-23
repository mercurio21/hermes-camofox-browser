import { describe, test, expect } from '@jest/globals';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, symlinkSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  DEFAULT_CERTS_DIR, trustedCertsDir, listCertFiles, distributionDirFor, mergeCertificatePolicy, ensureTrustedCerts,
} from '../../lib/trusted-certs.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'camofox-certs-'));

describe('trustedCertsDir', () => {
  test('defaults to the repo certs/ and can be pointed elsewhere or turned off', () => {
    expect(trustedCertsDir({})).toBe(DEFAULT_CERTS_DIR);
    expect(trustedCertsDir({ CAMOFOX_TRUSTED_CERTS_DIR: '/etc/my-ca' })).toBe('/etc/my-ca');
    for (const off of ['', '0', 'off', 'false']) expect(trustedCertsDir({ CAMOFOX_TRUSTED_CERTS_DIR: off })).toBe('');
  });
});

describe('repo certs/', () => {
  test('ships the Russian Trusted Root CA and both Sub CAs as PEM', () => {
    const files = listCertFiles(DEFAULT_CERTS_DIR);
    expect(files.map(f => f.split('/').pop())).toEqual([
      'russian-trusted-root-ca.crt', 'russian-trusted-sub-ca-2024.crt', 'russian-trusted-sub-ca.crt',
    ]);
    for (const f of files) expect(readFileSync(f, 'utf8')).toMatch(/^-----BEGIN CERTIFICATE-----/);
  });
});

describe('mergeCertificatePolicy', () => {
  test('adds Certificates.Install and keeps every other policy', () => {
    const out = mergeCertificatePolicy({ policies: { DisableTelemetry: true } }, ['/a.crt']);
    expect(out.policies).toEqual({ DisableTelemetry: true, Certificates: { Install: ['/a.crt'] } });
  });

  test('keeps foreign Install entries and does not duplicate ours', () => {
    const out = mergeCertificatePolicy({ policies: { Certificates: { Install: ['/a.crt', '/other.crt'], ImportEnterpriseRoots: true } } }, ['/a.crt']);
    expect(out.policies.Certificates).toEqual({ Install: ['/a.crt', '/other.crt'], ImportEnterpriseRoots: true });
  });
});

describe('ensureTrustedCerts', () => {
  test('writes policies.json once, then reports no change', () => {
    const certs = tmp(); writeFileSync(join(certs, 'x.crt'), '-----BEGIN CERTIFICATE-----\n');
    const dist = join(tmp(), 'distribution'); mkdirSync(dist);
    writeFileSync(join(dist, 'policies.json'), JSON.stringify({ policies: { DisableAppUpdate: true } }));
    expect(ensureTrustedCerts({ distributionDir: dist, certsDir: certs }).changed).toBe(true);
    const policies = JSON.parse(readFileSync(join(dist, 'policies.json'), 'utf8')).policies;
    expect(policies.DisableAppUpdate).toBe(true);
    expect(policies.Certificates.Install).toEqual([join(certs, 'x.crt')]);
    expect(ensureTrustedCerts({ distributionDir: dist, certsDir: certs }).changed).toBe(false);
  });

  test('creates policies.json when the bundle has none', () => {
    const certs = tmp(); writeFileSync(join(certs, 'x.pem'), 'pem');
    const dist = join(tmp(), 'distribution');
    expect(ensureTrustedCerts({ distributionDir: dist, certsDir: certs }).changed).toBe(true);
    expect(JSON.parse(readFileSync(join(dist, 'policies.json'), 'utf8')).policies.Certificates.Install).toHaveLength(1);
  });

  test('skips when there are no certs or no bundle', () => {
    expect(ensureTrustedCerts({ distributionDir: tmp(), certsDir: '' }).skipped).toBe(true);
    expect(ensureTrustedCerts({ distributionDir: '', certsDir: DEFAULT_CERTS_DIR }).skipped).toBe(true);
  });

  test('refuses to overwrite a broken policies.json', () => {
    const certs = tmp(); writeFileSync(join(certs, 'x.crt'), 'pem');
    const dist = tmp(); writeFileSync(join(dist, 'policies.json'), '{oops');
    expect(() => ensureTrustedCerts({ distributionDir: dist, certsDir: certs })).toThrow(/not valid JSON/);
  });
});

describe('distributionDirFor', () => {
  test('follows a symlinked launch path to the real bundle', () => {
    const bundle = tmp(); writeFileSync(join(bundle, 'camoufox-bin'), '');
    const shim = tmp(); symlinkSync(join(bundle, 'camoufox-bin'), join(shim, 'camoufox-bin'));
    expect(distributionDirFor(join(shim, 'camoufox-bin'))).toBe(join(bundle, 'distribution'));
    expect(distributionDirFor('')).toBe('');
  });
});
