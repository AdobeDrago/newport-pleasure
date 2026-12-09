/*
 * Browser side of the registration: asks the middleware directly (through scripts/api.js), as the
 * live site's login page does (POST /profile/verify-email { regEmail, userExistCheck }).
 */

import { anonymousPost } from '../../scripts/api.js';

/**
 * Asks the middleware whether registration can go on for this email.
 * Resolves to { ok, duplicateUser, code? }. Rejects when the service cannot be reached or
 * answers with a server error, so callers can decide how to continue.
 * @param {string} email
 * @returns {Promise<{ok: boolean, duplicateUser: boolean, code?: string}>}
 */
// more registration steps will be added here, so this stays a named export
// eslint-disable-next-line import/prefer-default-export
export async function verifyEmail(email) {
  let result;
  try {
    result = await anonymousPost('/profile/verify-email', { regEmail: email, userExistCheck: true });
  } catch (error) {
    // 400 means the email itself was refused; anything else that is not 200 is a service problem
    if (error.response?.status !== 400) throw error;
    result = error.response;
  }
  const data = result.data && typeof result.data === 'object' ? result.data : {};
  return {
    ok: result.status === 200 && data.success === true,
    duplicateUser: data.additionalData?.duplicateUser === true || data.duplicateUser === true,
    code: typeof data.code === 'string' ? data.code : undefined,
  };
}
