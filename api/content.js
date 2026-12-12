import { handle, json, body, redis, requireAdmin, HttpError } from './_lib.js';

// The whole site's edits are one JSON document:
// { text:{en:{key:value},hy:{},ru:{}}, order:[sectionIds], hidden:[ids], custom:{id:{...}}, images:{file:url}, social:{li,ig,wa,extra:[{type,name,url}]}, updatedAt }
const KEY = 'site:content';

export const GET = handle(async () => {
  const raw = await redis('GET', KEY);
  return json(raw ? JSON.parse(raw) : {}, 200, { 'Cache-Control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=60' });
});

export const PUT = handle(async (req) => {
  await requireAdmin(req);
  const c = await body(req, 900_000);
  if (typeof c !== 'object' || Array.isArray(c)) throw new HttpError(400, 'Bad content.');
  c.updatedAt = new Date().toISOString();
  const prev = await redis('GET', KEY);
  if (prev) { // keep the last 10 versions so a mistake can be undone
    await redis('LPUSH', 'site:history', prev);
    await redis('LTRIM', 'site:history', 0, 9);
  }
  await redis('SET', KEY, JSON.stringify(c));
  return json({ ok: true, updatedAt: c.updatedAt });
});
