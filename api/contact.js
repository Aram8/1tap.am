import { handle, json, body, redis, rateLimit, clientIp, newId, HttpError } from './_lib.js';

const FIELDS = { name: 200, business: 200, phone: 60, email: 200, interest: 40, message: 5000, lang: 5 };

// Public: the site's contact form posts here.
export const POST = handle(async (req) => {
  const b = await body(req, 20_000);
  if (b.website) return json({ ok: true }); // hidden honeypot field: bots fill it, people don't
  const m = {};
  for (const [k, max] of Object.entries(FIELDS)) m[k] = String(b[k] ?? '').trim().slice(0, max);
  const digits = (m.phone.match(/\d/g) || []).length;
  const okName = m.name.length >= 2;
  const okPhone = /^\+?[\d\s().-]+$/.test(m.phone) && digits >= 8 && digits <= 15;
  const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m.email);
  if (!okName || !okPhone || !okEmail) throw new HttpError(400, 'Full name, a valid phone number and a valid email are all required.');
  if (!(await rateLimit('contact:' + clientIp(req), 5, 600))) throw new HttpError(429, 'Too many messages. Try again later.');
  m.id = newId();
  m.at = new Date().toISOString();
  m.read = false;
  await redis('SET', 'msg:' + m.id, JSON.stringify(m));
  await redis('ZADD', 'msgs', Date.now(), m.id);
  return json({ ok: true });
});
