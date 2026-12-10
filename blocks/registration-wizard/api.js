/*
 * Browser side of the registration edge functions (see edge-functions/src/registration.js).
 * On the site the calls are same-origin (/api/profile/*); locally the edge function runs on
 * its own port, like the weather block expects.
 */

const LOCAL_API = 'http://127.0.0.1:7676';

function apiBase() {
  return ['localhost', '127.0.0.1'].includes(window.location.hostname) ? LOCAL_API : '';
}

/**
 * Asks the middleware, through the edge function, whether registration can go on for this email.
 * Resolves to { ok, duplicateUser, code? }. Rejects when the service cannot be reached or
 * answers with a server error, so callers can decide how to continue.
 * @param {string} email
 * @returns {Promise<{ok: boolean, duplicateUser: boolean, code?: string}>}
 */
// more registration steps will be added here, so this stays a named export
// eslint-disable-next-line import/prefer-default-export
export async function verifyEmail(email) {
  const resp = await fetch(`${apiBase()}/api/profile/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  // 400 means the email itself was refused; anything else that is not 200 is a service problem
  if (resp.status !== 200 && resp.status !== 400) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  return {
    ok: resp.status === 200 && data.ok === true,
    duplicateUser: data.duplicateUser === true,
    code: typeof data.code === 'string' ? data.code : undefined,
  };
}
