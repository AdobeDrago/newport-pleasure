/*
 * Browser side of the profile edge function (see edge-functions/src/modules/profile).
 * Every call is a POST to the site's own host; the session cookie travels with it and the edge
 * function relays the call to the middleware. Each call resolves to { status, data }: the HTTP
 * status and the parsed answer (null when the answer was empty). It rejects only when the
 * service cannot be reached.
 */

import { apiBase, SITE_KEY } from './login-api.js';

async function call(path, body = {}) {
  const resp = await fetch(`${apiBase()}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'site-key': SITE_KEY },
    body: JSON.stringify(body),
  });
  const text = await resp.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (e) {
    // a plain string answer (the test passcode) is not JSON
    data = text;
  }
  return { status: resp.status, data };
}

/** The profile of the logged in visitor (name, address, avatar, ...). */
export const getProfile = () => call('/profile/info');

/** Whether the passcode check is on, and whether this environment shows the code. */
export const mfaStatus = () => call('/profile/mfa/status');

/** Sends a one-time passcode; the answer names where it went (additionalData.mfaContact). */
export const mfaStart = () => call('/profile/mfa/start');

/** Sends the passcode again. */
export const mfaResend = () => call('/profile/mfa/resend');

/** Lower environments only: the passcode itself, as a string. */
export const mfaTestCode = () => call('/profile/mfa/test-code');

/**
 * Checks the passcode. On success the answer carries additionalData.profileToken, which the
 * profile changes need.
 * @param {string} code
 */
export const mfaVerify = (code) => call('/profile/mfa/verify', { code });

/** Sets the profile picture to the AEM asset at the given path. */
export const setAvatar = (resourcePath) => call('/profile/avatar', { resourcePath });

export const getTextSubscription = () => call('/profile/text-subscription');
export const getCommunicationPrefs = () => call('/profile/communication-prefs');
export const getTobaccoPreferences = () => call('/profile/tobacco-preferences');
