import { handle, json, body, redis, requireAdmin, HttpError } from './_lib.js';

// Admin only. GET: all messages, newest first. PATCH {id, read}. DELETE ?id=
export const GET = handle(async (req) => {
  await requireAdmin(req);
  const ids = (await redis('ZREVRANGE', 'msgs', 0, 499)) || [];
  if (!ids.length) return json([]);
  const raws = await redis('MGET', ...ids.map((i) => 'msg:' + i));
  return json(raws.filter(Boolean).map((r) => JSON.parse(r)));
});

export const PATCH = handle(async (req) => {
  await requireAdmin(req);
  const { id, read } = await body(req, 2000);
  const raw = await redis('GET', 'msg:' + id);
  if (!raw) throw new HttpError(404, 'Message not found.');
  const m = JSON.parse(raw); m.read = !!read;
  await redis('SET', 'msg:' + id, JSON.stringify(m));
  return json(m);
});

export const DELETE = handle(async (req) => {
  await requireAdmin(req);
  const id = new URL(req.url).searchParams.get('id') || '';
  await redis('DEL', 'msg:' + id);
  await redis('ZREM', 'msgs', id);
  return json({ ok: true });
});
