/**
 * Local load test for the Exam Portal API + live exam-table sockets.
 *
 *   node scripts/loadtest/run.mjs live  --users 500  --edits 10
 *   node scripts/loadtest/run.mjs http  --users 3000 --duration 60 --think 3000
 *
 * Signs a short-lived access token for LOADTEST_USER_ID with the server's own JWT secret,
 * so every virtual user shares that one identity (access checks hit a warm cache).
 * Edits in `live` mode write a cell's current value back (no data change; audit fields update).
 */
import { createRequire } from 'module';
import { performance } from 'perf_hooks';
import jwt from 'jsonwebtoken';
import env from '../../src/config/env.js';
import { initOrm, closeOrm, getEm } from '../../src/database/connection.js';
import { User } from '../../src/database/entities/index.js';

const requireFromClient = createRequire(new URL('../../../client/package.json', import.meta.url));
const { io } = requireFromClient('socket.io-client');

const args = process.argv.slice(2);
const mode = args[0];
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};

const BASE = opt('base', `http://localhost:${env.PORT || 7002}`);
const API = `${BASE}/api/v1`;
const EXAM_ID = opt('exam', process.env.LOADTEST_EXAM_ID || 'exam_1797018435077_b7e31a56');
const USER_ID = opt('user', process.env.LOADTEST_USER_ID || 'ec4d04ba-405b-4c3b-a03a-730cca3207cb');
const VIEW = opt('view', 'center-list');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (sorted, p) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : null;
const summarize = (list) => {
  const s = [...list].sort((a, b) => a - b);
  const r = (v) => (v == null ? null : Math.round(v));
  return { count: s.length, p50: r(pct(s, 50)), p95: r(pct(s, 95)), p99: r(pct(s, 99)), max: r(s.at(-1)) };
};

const mintToken = async () => {
  await initOrm();
  const user = await getEm().findOne(User, { _id: USER_ID });
  await closeOrm();
  if (!user) throw new Error(`User ${USER_ID} not found`);
  return jwt.sign(
    { id: user._id, role: user.role, is_primary: Boolean(user.is_primary) },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '2h' },
  );
};

const api = async (token, path, init = {}) => {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Cookie: `accessToken=${token}`, ...(init.headers || {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${path} → ${res.status} ${body?.message || ''}`);
  return body?.data ?? body;
};

/** Picks a row + a plain text cell to write back unchanged. */
const pickEditTarget = async (token) => {
  const table = await api(token, `/exams/${EXAM_ID}/table?view=${VIEW}`);
  const fields = table?.fields || [];
  const page = await api(token, `/exams/${EXAM_ID}/table/rows?view=${VIEW}&page=1&limit=20`);
  for (const row of page?.rows || []) {
    for (const f of fields) {
      const v = row.values?.[f.key];
      const plain = !f.autoFill || f.autoFill === 'none';
      if (plain && typeof v === 'string' && v.trim() && ['text', 'string', undefined].includes(f.dataType ?? f.type)) {
        return { rowId: row.id, key: f.key, value: v };
      }
    }
  }
  throw new Error('No editable text cell found in the first 20 rows');
};

const runLive = async () => {
  const users = Number(opt('users', 500));
  const edits = Number(opt('edits', 10));
  const rampPerSec = Number(opt('ramp', 250));
  const token = await mintToken();
  const target = await pickEditTarget(token);
  console.log(`[live] exam=${EXAM_ID} row=${target.rowId} field=${target.key}`);

  const sockets = [];
  const connectMs = [];
  let connectErrors = 0;
  const connectErrorKinds = {};
  let currentEdit = -1;
  const editStart = [];
  const delivered = Array.from({ length: edits }, () => []);

  const t0 = performance.now();
  for (let i = 0; i < users; i += 1) {
    const started = performance.now();
    const s = io(BASE, {
      transports: ['websocket'],
      extraHeaders: { Cookie: `accessToken=${token}` },
      reconnection: false,
      forceNew: true,
      timeout: 20_000,
    });
    s.on('connect', () => {
      connectMs.push(performance.now() - started);
      s.emit('exam-table:join', { examId: EXAM_ID });
    });
    s.on('connect_error', (err) => {
      connectErrors += 1;
      const k = err?.message || 'unknown';
      connectErrorKinds[k] = (connectErrorKinds[k] || 0) + 1;
    });
    s.on('exam-table:update', (p) => {
      if (p?.kind !== 'row:updated' || String(p.rowId) !== String(target.rowId)) return;
      const idx = currentEdit;
      if (idx >= 0 && idx < edits) delivered[idx].push(performance.now() - editStart[idx]);
    });
    sockets.push(s);
    if ((i + 1) % rampPerSec === 0) await sleep(1000);
  }

  const deadline = performance.now() + 60_000;
  while (connectMs.length + connectErrors < users && performance.now() < deadline) await sleep(200);
  const connectSec = ((performance.now() - t0) / 1000).toFixed(1);
  const connected = connectMs.length;
  console.log(`[live] connected ${connected}/${users} in ${connectSec}s (errors ${connectErrors})`);
  await sleep(2000 + users); // let joins settle

  const editLatency = [];
  for (let e = 0; e < edits; e += 1) {
    currentEdit = e;
    editStart[e] = performance.now();
    const httpStart = performance.now();
    await api(token, `/exams/${EXAM_ID}/table/rows/${target.rowId}`, {
      method: 'PATCH',
      body: JSON.stringify({ view: VIEW, values: { [target.key]: target.value } }),
    });
    editLatency.push(performance.now() - httpStart);
    const waitUntil = performance.now() + 10_000;
    while (delivered[e].length < connected && performance.now() < waitUntil) await sleep(25);
    const lastMs = Math.round(editLatency.at(-1));
    const slowest = Math.round(Math.max(0, ...delivered[e]));
    console.log(
      `[live] edit ${e + 1}/${edits}: save ${lastMs}ms, delivered ${delivered[e].length}/${connected}, slowest ${slowest}ms`,
    );
    await sleep(500);
  }
  currentEdit = edits;

  sockets.forEach((s) => s.close());
  const all = delivered.flat();
  const expected = connected * edits;
  const result = {
    mode: 'live',
    users,
    connected,
    connectErrors,
    connectErrorKinds,
    connectSeconds: Number(connectSec),
    connectMs: summarize(connectMs),
    editHttpMs: summarize(editLatency),
    deliveryMs: summarize(all),
    deliveredPct: expected ? Number(((all.length / expected) * 100).toFixed(2)) : 0,
  };
  console.log(JSON.stringify(result, null, 2));
};

const runHttp = async () => {
  const users = Number(opt('users', 500));
  const durationS = Number(opt('duration', 60));
  const thinkMs = Number(opt('think', 3000));
  const rampS = Number(opt('rampSeconds', 20));
  const token = await mintToken();
  const paths = {
    rows: `/exams/${EXAM_ID}/table/rows?view=${VIEW}&page=1&limit=100`,
    table: `/exams/${EXAM_ID}/table?view=${VIEW}`,
    exams: '/exams',
    notifications: '/notifications/summary',
  };
  const names = Object.keys(paths);
  const lat = Object.fromEntries(names.map((n) => [n, []]));
  const errors = {};
  let total = 0;

  const start = performance.now();
  const end = start + durationS * 1000;
  const vu = async (i) => {
    await sleep((rampS * 1000 * i) / users);
    let n = i;
    while (performance.now() < end) {
      const name = names[n % names.length];
      n += 1;
      const t = performance.now();
      try {
        const res = await fetch(`${API}${paths[name]}`, { headers: { Cookie: `accessToken=${token}` } });
        await res.arrayBuffer();
        if (res.ok || res.status === 304) lat[name].push(performance.now() - t);
        else errors[`${name}:${res.status}`] = (errors[`${name}:${res.status}`] || 0) + 1;
      } catch (err) {
        const k = `${name}:${err.cause?.code || err.name}`;
        errors[k] = (errors[k] || 0) + 1;
      }
      total += 1;
      await sleep(thinkMs * (0.5 + Math.random()));
    }
  };

  const progress = setInterval(() => {
    const s = ((performance.now() - start) / 1000).toFixed(0);
    console.log(`[http] t=${s}s requests=${total} errors=${Object.values(errors).reduce((a, b) => a + b, 0)}`);
  }, 10_000);
  await Promise.all(Array.from({ length: users }, (_, i) => vu(i)));
  clearInterval(progress);

  const elapsed = (performance.now() - start) / 1000;
  const result = {
    mode: 'http',
    users,
    durationSeconds: Number(elapsed.toFixed(1)),
    thinkMs,
    requests: total,
    rps: Number((total / elapsed).toFixed(1)),
    errors,
    latencyMs: Object.fromEntries(names.map((n) => [n, summarize(lat[n])])),
  };
  console.log(JSON.stringify(result, null, 2));
};

const main = mode === 'live' ? runLive : mode === 'http' ? runHttp : null;
if (!main) {
  console.error('Usage: node scripts/loadtest/run.mjs <live|http> [--users N] ...');
  process.exit(1);
}
main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[loadtest] failed:', err.message);
    process.exit(1);
  });
