/**
 * Active Aging Assessment — login gate (Vercel Routing Middleware)
 * ------------------------------------------------------------------
 * Puts the whole app — the page AND its /api/* functions — behind a shared
 * HTTP Basic Auth login. Before this, anyone with the URL could load the
 * app, and /api/leads and /api/contacts handed out the lead list to any
 * caller. /api/assessments reads and writes client health data, so it must
 * never be reachable without a login.
 *
 * The browser asks for the username/password once per session and then
 * sends them automatically on the page's same-origin fetch() calls, so no
 * frontend change is needed.
 *
 * SETUP: set ASSESSMENT_APP_USER and ASSESSMENT_APP_PASS in Vercel BEFORE
 * deploying. If either is missing the gate fails CLOSED (everyone gets 401).
 */

export const config = {
  matcher: ['/((?!favicon.ico).*)'],
};

function unauthorized() {
  return new Response('Authentication required.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="FSF Assessment", charset="UTF-8"' },
  });
}

// Length-safe compare — avoids leaking match length via early return.
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default function middleware(request) {
  const USER = process.env.ASSESSMENT_APP_USER;
  const PASS = process.env.ASSESSMENT_APP_PASS;
  if (!USER || !PASS) return unauthorized();

  const header = request.headers.get('authorization') || '';
  const [scheme, encoded] = header.split(' ');
  if (scheme !== 'Basic' || !encoded) return unauthorized();

  let decoded = '';
  try { decoded = atob(encoded); } catch { return unauthorized(); }
  const i = decoded.indexOf(':');
  if (i < 0) return unauthorized();

  if (safeEqual(decoded.slice(0, i), USER) && safeEqual(decoded.slice(i + 1), PASS)) {
    return; // authenticated → continue to the page / function
  }
  return unauthorized();
}
