import { handle, json, body, passwordOk, sessionCookie, clearCookie, isAdmin, rateLimit, peekLimit, clearLimit, clientIp, HttpError } from './_lib.js';

// GET: am I signed in?  POST {password}: sign in.  DELETE: sign out.
export const GET = handle(async (req) => json({ admin: await isAdmin(req) }));

export const POST = handle(async (req) => {
  const ip = clientIp(req);
  // Only failed tries count, and the counter starts fresh after a successful sign-in.
  if (!(await peekLimit('loginfail:' + ip, 20))) throw new HttpError(429, 'Too many wrong passwords. Wait 15 minutes.');
  const { password } = await body(req, 10_000);
  if (!(await passwordOk(String(password || '')))) {
    await rateLimit('loginfail:' + ip, 20, 900);
    throw new HttpError(401, 'Wrong password.');
  }
  await clearLimit('loginfail:' + ip);
  return json({ admin: true }, 200, { 'Set-Cookie': await sessionCookie() });
});

export const DELETE = handle(async () => json({ admin: false }, 200, { 'Set-Cookie': clearCookie() }));
