// Extra root/intermediate CAs the browser must trust (Russian Trusted CA of the Ministry of Digital Development: banks,
// government sites). Firefox ships its own trust store and ignores the OS one on Linux, so a site signed by such a CA
// fails with SEC_ERROR_UNKNOWN_ISSUER. Firefox's enterprise policy `Certificates.Install` imports the listed PEM files
// at startup; we write it into the Camoufox bundle's distribution/policies.json before every launch. Idempotent, and
// it survives a Camoufox upgrade that replaces policies.json, because the next launch writes it again.
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

export const DEFAULT_CERTS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'certs');

// CAMOFOX_TRUSTED_CERTS_DIR: a directory of *.crt/*.pem files; unset = the repo's certs/; "0"/"off"/"" = disabled.
export function trustedCertsDir(env = process.env) {
  if (!('CAMOFOX_TRUSTED_CERTS_DIR' in env)) return DEFAULT_CERTS_DIR;
  const v = String(env.CAMOFOX_TRUSTED_CERTS_DIR).trim();
  if (!v || ['0', 'off', 'false', 'no'].includes(v.toLowerCase())) return '';
  return resolve(v);
}

export function listCertFiles(certsDir) {
  if (!certsDir || !existsSync(certsDir)) return [];
  return readdirSync(certsDir)
    .filter(name => /\.(crt|pem)$/i.test(name))
    .sort()
    .map(name => join(certsDir, name));
}

// The bundle's distribution/ dir is next to the real binary (the launch path may be a symlink shim).
export function distributionDirFor(executablePath) {
  if (!executablePath || !existsSync(executablePath)) return '';
  return join(dirname(realpathSync(executablePath)), 'distribution');
}

// Returns a new policies object with our files first in Certificates.Install; other policies and entries are kept.
export function mergeCertificatePolicy(policiesJson, certFiles) {
  const doc = policiesJson && typeof policiesJson === 'object' ? structuredClone(policiesJson) : {};
  doc.policies = doc.policies && typeof doc.policies === 'object' ? doc.policies : {};
  const certs = doc.policies.Certificates && typeof doc.policies.Certificates === 'object' ? doc.policies.Certificates : {};
  const existing = Array.isArray(certs.Install) ? certs.Install : [];
  certs.Install = [...certFiles, ...existing.filter(p => !certFiles.includes(p))];
  doc.policies.Certificates = certs;
  return doc;
}

// Returns { changed, files, path } or { skipped: true, files } when there is nothing to install or nowhere to put it.
export function ensureTrustedCerts({ distributionDir, certsDir = trustedCertsDir() } = {}) {
  const files = listCertFiles(certsDir);
  if (!files.length || !distributionDir) return { skipped: true, files };
  const path = join(distributionDir, 'policies.json');
  const before = existsSync(path) ? readFileSync(path, 'utf8') : '';
  let parsed = {};
  if (before) {
    try { parsed = JSON.parse(before); }
    catch (e) { throw new Error(`${path} is not valid JSON: ${e.message}`); }
  }
  const merged = mergeCertificatePolicy(parsed, files);
  if (before && JSON.stringify(parsed) === JSON.stringify(merged)) return { changed: false, files, path };
  mkdirSync(distributionDir, { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(merged, null, 2) + '\n');
  renameSync(tmp, path);
  return { changed: true, files, path };
}
