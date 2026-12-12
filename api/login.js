import { handle, json, body, passwordOk, sessionCookie, clearCookie, isAdmin, rateLimit, clientIp, HttpError } from './_lib.js';

// GET: am I signed in?  POST {password}: sign in.  DELETE: sign out.
export const GET = handle(async (req) => json({ admin: await isAdmin(req) }));

export const POST = handle(async (req) => {
  if (!(await rateLimit('login:' + clientIp(req), 10, 900))) throw new HttpError(429, 'Too many tries. Wait 15 minutes.');
  const { password } = await body(req, 10_000);
  if (!(await passwordOk(String(password || '')))) throw new HttpError(401, 'Wrong password.');
  return json({ admin: true }, 200, { 'Set-Cookie': await sessionCookie() });
});

export const DELETE = handle(async () => json({ admin: false }, 200, { 'Set-Cookie': clearCookie() }));
