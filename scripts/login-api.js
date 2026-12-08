/*
 * Direct browser-side calls to the login middleware.
 * Shared by the login block and the guard of the secure pages.
 */

const API_BASE = 'https://api-stage.raimktg.com';
const LOGIN_URL = `${API_BASE}/login/soa-login`;
const LOGIN_STATUS_URL = `${API_BASE}/login/status/v2`;
const SITE_KEY = 'newport';

/**
 * Signs in directly against the login middleware.
 * Resolves to { status, data }: the HTTP status and the parsed JSON answer (null when the answer
 * was not JSON). A refused sign-in is still status 200, with `data.failed` and `data.code`.
 * Rejects when the service cannot be reached.
 * @param {string} username The email address
 * @param {string} password
 * @returns {Promise<{status: number, data: Object|null}>}
 */
export async function signIn(username, password) {
  const url = new URL(LOGIN_URL);
  url.searchParams.set('j_username', username);
  url.searchParams.set('j_password', password);

  const resp = await fetch(url, {
    method: 'POST',
    // the answer sets the session cookies
    credentials: 'include',
    headers: { 'site-key': SITE_KEY, Accept: 'application/json' },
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
 * Asks the login middleware directly whether the visitor is logged in.
 * Resolves to true when logged in. Rejects when the service cannot be reached or fails.
 * @returns {Promise<boolean>}
 */
export async function isLoggedIn() {
  const resp = await fetch(LOGIN_STATUS_URL, {
    method: 'POST',
    credentials: 'include',
    headers: { 'site-key': SITE_KEY, Accept: 'application/json' },
  });
  if (resp.status === 401) return false;
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  return data.status === 'LOGGED_IN';
}
