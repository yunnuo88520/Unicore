// Author: yunnuo <ymz@ebox.vip>
// Description: Run the existing Web development processes together on loopback.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

const host = '127.0.0.1';
const children = [];
let stopping = false;
let failed;
let cleanup;

function port(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
    throw new Error(`${name} must be a port between 1 and 65535`);
  }
  return Number(value);
}

async function checkPort(value, name) {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', error => reject(new Error(`${host}:${value} is unavailable (${error.code}). Choose another ${name}.`)));
    probe.listen(value, host, () => probe.close(resolve));
  });
}

function start(target, env) {
  const child = spawn('make', [target], { env, detached: true, stdio: 'inherit' });
  const job = { child, done: new Promise(resolve => child.once('close', resolve)) };
  children.push(job);
  child.once('error', error => stop(1, new Error(`${target}: ${error.message}`)));
  child.once('exit', (code, signal) => {
    if (!stopping) stop(1, new Error(`${target} exited (${signal ?? code})`));
  });
}

function signalGroup(pid, signal) {
  if (!pid) return false;
  try {
    process.kill(-pid, signal);
    return true;
  } catch (error) {
    if (error.code !== 'ESRCH') console.error(error.message);
    return false;
  }
}

async function stopChildren() {
  for (const { child } of children.toReversed()) signalGroup(child.pid, 'SIGTERM');
  const deadline = Date.now() + 6000;
  while (children.some(({ child }) => signalGroup(child.pid, 0))) {
    if (Date.now() >= deadline) {
      for (const { child } of children) signalGroup(child.pid, 'SIGKILL');
      return;
    }
    await delay(100);
  }
}

function stop(code, error) {
  if (stopping) return;
  stopping = true;
  failed = error;
  process.exitCode = code;
  cleanup = stopChildren();
}

async function waitFor(url, label) {
  const deadline = Date.now() + 180_000;
  while (!stopping && Date.now() < deadline) {
    const response = await fetch(url, { signal: AbortSignal.timeout(1000) }).catch(() => null);
    if (response) {
      await response.body?.cancel();
      if (response.ok && !stopping) return;
    }
    await delay(250);
  }
  if (!stopping) throw new Error(`${label} did not become ready at ${url}`);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

try {
  if (process.platform === 'win32') throw new Error('Run make dev in WSL2 for Web development on Windows.');
  const apiPort = port('DEV_API_PORT', '3000');
  const webPort = port('DEV_WEB_PORT', '5173');
  if (apiPort === webPort) throw new Error('DEV_API_PORT and DEV_WEB_PORT must be different.');
  if (spawnSync(process.execPath, ['scripts/doctor.mjs'], { stdio: 'inherit' }).status !== 0) {
    throw new Error('Development environment check failed.');
  }
  await checkPort(apiPort, 'DEV_API_PORT');
  await checkPort(webPort, 'DEV_WEB_PORT');
  const api = `http://${host}:${apiPort}`;
  const web = `http://${host}:${webPort}`;
  const env = { ...process.env, APP_LISTEN: `${host}:${apiPort}`, UNICORE_API_URL: api };
  if (!stopping) start('dev-server', env);
  await waitFor(`${api}/api/v1/health/live`, 'API');
  if (!stopping) start('dev-web', { ...env, DEV_WEB_PORT: String(webPort) });
  await waitFor(web, 'Web');
  if (!stopping) console.log(`Open ${web} (Ctrl+C stops both processes).`);
  await Promise.all(children.map(({ done }) => done));
} catch (error) {
  stop(1, error);
  await Promise.all(children.map(({ done }) => done));
}
await cleanup;
if (failed) console.error(failed.message);
