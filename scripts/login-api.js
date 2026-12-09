/*
 * Browser side of the login: shared by the login block and the guard of the secure pages.
 * It calls the middleware directly through api.js; the session cookie is set by the middleware.
 */

import { isLoggedIn as sessionStatus, secureJsonPost } from './api.js';

/**
 * Signs in. Resolves to { status, data }: the HTTP status and the parsed JSON answer (null when
 * the answer was not JSON). A refused sign-in can be status 200 with `data.failed` and
 * `data.code`; any other answer of the middleware keeps its status. Rejects when the middleware
 * cannot be reached.
 * The middleware takes the credentials as query parameters, not in the body.
 * @param {string} username The email address
 * @param {string} password
 * @returns {Promise<{status: number, data: Object|null}>}
 */
export async function signIn(username, password) {
  let result;
  try {
    result = await secureJsonPost('/login/soa-login', { j_username: username, j_password: password });
  } catch (error) {
    if (!error.response) throw error;
    result = error.response;
  }
  const data = result.data && typeof result.data === 'object' ? result.data : null;
  return { status: result.status, data };
}

/**
 * Whether the visitor is logged in. The session cookie is HttpOnly, so the middleware has to say.
 * Rejects when the middleware cannot be reached or fails.
 * @returns {Promise<boolean>}
 */
export async function isLoggedIn() {
  return sessionStatus();
}
