// Owner-only enrollment for the Nanocrowd test proxy. See docs/NANOCROWD-PROXY.md.
//   node scripts/nanocrowd-proxy/enroll.mjs add [path to nanocrowd-proxy.pub]   enroll an install (default: this PC's Store install)
//   node scripts/nanocrowd-proxy/enroll.mjs revoke <key id>                      remove one install
//   node scripts/nanocrowd-proxy/enroll.mjs revoke-all                           remove every install: the proxy then refuses all calls
//   node scripts/nanocrowd-proxy/enroll.mjs list
// Only public keys are handled. The list lives outside the repo, in %LOCALAPPDATA%\filmie-nanocrowd-proxy\keys.json, and
// is uploaded whole as the Worker's KEYS secret through Wrangler's stdin, so it is never printed or passed as an argument.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WRANGLER = 'wrangler@4.173.1';
const proxyDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'proxy');
const registry = join(process.env.LOCALAPPDATA ?? '.', 'filmie-nanocrowd-proxy', 'keys.json');
const read = () => (existsSync(registry) ? JSON.parse(readFileSync(registry, 'utf8')) : {});

// The Store install's data folder: the plain path, or the MSIX package's redirected copy of it.
function defaultPub() {
  const tail = join('app.filmie.desktop', 'Store', 'nanocrowd-proxy.pub');
  const found = [join(process.env.APPDATA ?? '', tail)];
  const packages = join(process.env.LOCALAPPDATA ?? '', 'Packages');
  if (existsSync(packages)) {
    for (const p of readdirSync(packages)) found.push(join(packages, p, 'LocalCache', 'Roaming', tail));
  }
  const hits = found.filter(existsSync);
  if (hits.length !== 1) throw new Error(hits.length ? `several installs found, pass one:\n${hits.join('\n')}` : 'no nanocrowd-proxy.pub found: turn on Deep recommendations in the Store build once, then retry');
  return hits[0];
}

function upload(keys) {
  // A fixed command line: nothing from the key list reaches the shell, only Wrangler's stdin.
  const r = spawnSync(`npx --yes ${WRANGLER} secret put KEYS`, {
    cwd: proxyDir, input: JSON.stringify(keys), stdio: ['pipe', 'inherit', 'inherit'], shell: true,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  if (r.status !== 0) throw new Error('wrangler secret put failed; the registry was not changed');
}

function save(keys) {
  upload(keys);
  mkdirSync(dirname(registry), { recursive: true });
  writeFileSync(registry, JSON.stringify(keys, null, 2));
}

const [cmd, arg] = process.argv.slice(2);
const keys = read();
if (cmd === 'add') {
  const [kid, pub] = readFileSync(arg ?? defaultPub(), 'utf8').trim().split(/\s+/);
  if (!/^[0-9a-f]{16}$/.test(kid) || !/^[A-Za-z0-9_-]{43}$/.test(pub)) throw new Error('not a nanocrowd-proxy.pub file');
  if (keys[kid] === pub) console.log(`${kid} is already enrolled`);
  else { save({ ...keys, [kid]: pub }); console.log(`enrolled ${kid}`); }
} else if (cmd === 'revoke' && arg) {
  if (!(arg in keys)) throw new Error(`${arg} is not enrolled`);
  delete keys[arg];
  save(keys);
  console.log(`revoked ${arg}`);
} else if (cmd === 'revoke-all') {
  save({});
  console.log('revoked every key');
} else if (cmd === 'list') {
  console.log(Object.keys(keys).join('\n') || '(none)');
} else {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 6).join('\n'));
  process.exitCode = 1;
}
