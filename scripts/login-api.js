/*
 * Browser side of the login edge function (see edge-functions/src/modules/login).
 * Shared by the login block and the guard of the secure pages. On the site the calls are
 * same-origin (/login); locally the edge function runs on its own port.
 */

// `localhost`, not 127.0.0.1: cookies belong to the host that sets them, so the session cookie
// must come from the same host as the page to show up with the page's cookies
const LOCAL_API = 'http://localhost:7676';
export const SITE_KEY = 'newport';

export function apiBase() {
  return ['localhost', '127.0.0.1'].includes(window.location.hostname) ? LOCAL_API : '';
}

/**
 * Signs in through the edge function, which relays the answer of the login middleware.
 * Resolves to { status, data }: the HTTP status and the parsed JSON answer (null when the answer
 * was not JSON). A refused sign-in is still status 200, with `data.failed` and `data.code`.
 * Rejects when the service cannot be reached.
 * @param {string} username The email address
 * @param {string} password
 * @returns {Promise<{status: number, data: Object|null}>}
 */
export async function signIn(username, password) {
  const resp = await fetch(`${apiBase()}/login`, {
    method: 'POST',
    // the answer sets the session cookies
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'site-key': SITE_KEY },
    body: JSON.stringify({ j_username: username, j_password: password }),
  });
  let data = null;
  try {
    data = await resp.json();
  } catch (e) {
    // not JSON: the caller treats it as a technical failure
  }
  return { status: resp.status, data };
}

/**
 * Asks, through the edge function, whether the visitor is logged in. The session cookie is
 * HttpOnly, so the page cannot tell by itself.
 * Resolves to true when logged in. Rejects when the service cannot be reached or fails.
 * @returns {Promise<boolean>}
 */
export async function isLoggedIn() {
  const resp = await fetch(`${apiBase()}/login/status`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'site-key': SITE_KEY },
    body: '{}',
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  return data.status === 'LOGGED_IN';
}
