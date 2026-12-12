// Shared helpers for the 1tap backend (Vercel Functions, no npm packages needed).
// Storage: Upstash Redis over its REST API. In Vercel: Storage → Marketplace → Upstash Redis → Connect.
// That adds KV_REST_API_URL and KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL/TOKEN) automatically.
// Login: set ADMIN_PASSWORD in Vercel → Settings → Environment Variables.

const env = (k) => (typeof process !== 'undefined' && process.env ? process.env[k] : undefined);
// Find a variable by exact name, or with any custom prefix Vercel may add (e.g. STORAGE_KV_REST_API_URL).
const findEnv = (...names) => {
  for (const n of names) if (env(n)) return env(n);
  const all = (typeof process !== 'undefined' && process.env) || {};
  for (const n of names) {
    const k = Object.keys(all).find((key) => key.endsWith('_' + n) && all[key]);
    if (k) return all[k];
  }
  return undefined;
};
// Last resort: derive the REST URL and token from a rediss://default:TOKEN@host:port connection string.
const fromRedisUrl = () => {
  const raw = findEnv('REDIS_URL', 'KV_URL');
  if (!raw) return {};
  try {
    const u = new URL(raw);
    if (!u.password || !u.hostname.endsWith('upstash.io')) return {};
    return { url: 'https://' + u.hostname, token: decodeURIComponent(u.password) };
  } catch { return {}; }
};
const REDIS_URL = () => findEnv('KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL') || fromRedisUrl().url;
const REDIS_TOKEN = () => findEnv('KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN') || fromRedisUrl().token;

export async function redis(...cmd) {
  const url = REDIS_URL(), token = REDIS_TOKEN();
  if (!url || !token) throw new HttpError(503, 'Storage is not connected yet (Upstash Redis). Connect it in Vercel → Storage, then redeploy.');
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd.map(String)),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('Storage error: ' + (j.error || r.status));
  return j.result;
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

// Wrap a handler so thrown errors become JSON responses.
export const handle = (fn) => async (req) => {
  try { return await fn(req); }
  catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong on the server.' }, 500);
  }
};

export async function body(req, max = 6_000_000) {
  const t = await req.text();
  if (t.length > max) throw new HttpError(413, 'Too large.');
  try { return JSON.parse(t || '{}'); } catch { throw new HttpError(400, 'Bad JSON.'); }
}

export function clientIp(req) {
  const f = req.headers.get('x-forwarded-for') || '';
  return (f.split(',')[0] || req.headers.get('x-real-ip') || 'unknown').trim();
}

// Allow at most `limit` hits per `seconds` for a key. Returns true when allowed.
export async function rateLimit(key, limit, seconds) {
  const k = 'rl:' + key;
  let n;
  try { n = await redis('INCR', k); }
  catch (e) { if (e instanceof HttpError && e.status === 503) return true; throw e; } // storage not connected: don't block sign-in
  if (n === 1) await redis('EXPIRE', k, seconds);
  return n <= limit;
}

// Read a counter without changing it. If storage is not connected, never block.
export async function peekLimit(key, limit) {
  try { return Number((await redis('GET', 'rl:' + key)) || 0) < limit; }
  catch (e) { if (e instanceof HttpError && e.status === 503) return true; throw e; }
}
export async function clearLimit(key) {
  try { await redis('DEL', 'rl:' + key); } catch {}
}

/* ---------- sessions: HMAC-signed cookie, no database needed ---------- */
const enc = new TextEncoder();
const b64u = (buf) => Buffer.from(buf).toString('base64url');

async function hmac(data) {
  const secret = env('SESSION_SECRET') || ('1tap:' + (env('ADMIN_PASSWORD') || ''));
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function passwordOk(pw) {
  // Ignore stray spaces or quotes around the value pasted into Vercel, and around what was typed.
  const clean = (v) => String(v || '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  // Accept the name even with stray spaces or lower case (e.g. "admin_password ").
  const all = (typeof process !== 'undefined' && process.env) || {};
  const key = Object.keys(all).find((k) => k.trim().toUpperCase() === 'ADMIN_PASSWORD' && all[k]);
  const real = clean(key ? all[key] : '');
  pw = clean(pw);
  if (!real) {
    const vercelEnv = env('VERCEL_ENV') || 'unknown';
    throw new HttpError(503, `ADMIN_PASSWORD is not set in Vercel for this deployment (environment: ${vercelEnv}). Add it with "${vercelEnv}" ticked, then redeploy.`);
  }
  // Compare hashes so the comparison is constant-length.
  return safeEqual(await hmac('pw:' + pw), await hmac('pw:' + real));
}

const COOKIE = 'tap_admin';
const DAYS = 14;

export async function sessionCookie() {
  const exp = Date.now() + DAYS * 864e5;
  const v = exp + '.' + (await hmac('s:' + exp));
  return `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DAYS * 86400}`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export async function isAdmin(req) {
  const c = req.headers.get('cookie') || '';
  const m = c.match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac('s:' + exp));
}

export async function requireAdmin(req) {
  if (!(await isAdmin(req))) throw new HttpError(401, 'Please sign in again.');
  // Block cross-site writes (cookie is SameSite=Strict, this is a second layer).
  if (req.method !== 'GET') {
    const o = req.headers.get('origin');
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    if (o && host && new URL(o).host !== host) throw new HttpError(403, 'Wrong origin.');
  }
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
