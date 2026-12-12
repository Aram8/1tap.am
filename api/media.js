import { handle, json, body, redis, requireAdmin, newId, HttpError } from './_lib.js';

// Images uploaded in the admin. The admin shrinks them in the browser first (max ~1600px, JPEG/PNG/WebP),
// then they are kept in storage and served from /api/media?id=...
export const GET = handle(async (req) => {
  const id = new URL(req.url).searchParams.get('id') || '';
  const raw = await redis('GET', 'media:' + id);
  if (!raw) return new Response('Not found', { status: 404 });
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/.exec(raw);
  if (!m) return new Response('Bad image', { status: 500 });
  return new Response(Buffer.from(m[2], 'base64'), {
    headers: { 'Content-Type': m[1], 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
  });
});

export const POST = handle(async (req) => {
  await requireAdmin(req);
  const { data } = await body(req, 4_000_000);
  if (typeof data !== 'string' || !/^data:image\/(jpeg|png|webp|gif);base64,/.test(data)) throw new HttpError(400, 'Only JPEG, PNG, WebP or GIF images.');
  if (data.length > 3_500_000) throw new HttpError(413, 'Image is too big, even after shrinking.');
  const id = newId();
  await redis('SET', 'media:' + id, data);
  return json({ id, url: '/api/media?id=' + id });
});
