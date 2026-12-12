import { handle, json, redis, requireAdmin } from './_lib.js';

// Admin: list of earlier saved versions (newest first), for "undo".
export const GET = handle(async (req) => {
  await requireAdmin(req);
  const list = (await redis('LRANGE', 'site:history', 0, 9)) || [];
  return json(list.map((s) => JSON.parse(s)));
});
