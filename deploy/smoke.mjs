// Starts this server with the browser in CAMOUFOX_INSTALL_DIR, opens a local page, clicks and types. Exit 0 = the pair works.
// Run by CI before a release is published and by install.sh on the VM right after the switch.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.SMOKE_PORT || 9399);
const api = `http://127.0.0.1:${port}`;
const html = '<title>t</title><button onclick="document.title=\'clicked\'">Go</button><input aria-label="name">';
const page = createServer((_, res) => res.setHeader('content-type', 'text/html').end(html));
await new Promise(ok => page.listen(0, '127.0.0.1', ok));

const env = { ...process.env, CAMOFOX_PORT: String(port), CAMOFOX_BIND_HOST: '127.0.0.1', MOZ_ASSUME_USER_NS: '0',
  CAMOFOX_DISABLE_HW_ACCEL: '1', LIBGL_ALWAYS_SOFTWARE: '1' };
const server = spawn(process.execPath, ['server.js'], { cwd: root, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
for (const s of [server.stdout, server.stderr]) s.on('data', d => { log = (log + d).slice(-20000); });
const exited = new Promise(ok => server.on('exit', ok));

async function call(path, body, ms = 60000) {
  const res = await fetch(api + path, {
    method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify({ userId: 'smoke', ...body }), signal: AbortSignal.timeout(ms),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`${path}: ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
  return json;
}

let code = 1;
try {
  for (let i = 0; ; i++) {
    try { await call('/health', null, 3000); break; } catch (e) { if (i >= 60 || server.exitCode !== null) throw e; }
    await new Promise(ok => setTimeout(ok, 1000));
  }
  const { tabId } = await call('/tabs', { sessionKey: 'smoke', url: `http://127.0.0.1:${page.address().port}/` }, 120000);
  await call(`/tabs/${tabId}/click`, { selector: 'button' });
  await call(`/tabs/${tabId}/type`, { selector: 'input', text: 'hello' });
  const { result } = await call(`/tabs/${tabId}/evaluate`, { expression: 'document.title + "|" + document.querySelector("input").value' });
  if (result !== 'clicked|hello') throw new Error(`page state is ${result}`);
  console.log('smoke: page opened, click and typing work');
  code = 0;
} catch (e) {
  console.error(`smoke: ${e.message}\n${log.slice(-3000)}`);
} finally {
  // SIGTERM lets Firefox close the profile cleanly; then the whole group, so no browser is left on it.
  server.kill('SIGTERM');
  await Promise.race([exited, new Promise(ok => setTimeout(ok, 15000))]);
  try { process.kill(-server.pid, 'SIGKILL'); } catch { /* already gone */ }
  process.exit(code);
}
