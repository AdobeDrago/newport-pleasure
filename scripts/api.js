/*
 * Shared client for the brandsite API (the middleware), called straight from the browser.
 * Port of the AEM site's api.js: every call carries the `site-key` and `x-aem-path` headers,
 * "secure" calls also send the session cookie, and a 500 answer of THROTTLED or INT_HTTP_TIMEOUT
 * is retried until the timeout.
 *
 * The middleware address and the site-key are set in one place: scripts/api-config.js.
 *
 * The middleware must allow this site's origins with credentials (CORS, and its CSRF check on
 * Origin). On *.aem.page / *.aem.live the session cookie is cross-site (SameSite=None; Secure,
 * and the browser must allow it).
 */

import { API_ENDPOINT, SITE_KEY } from './api-config.js';

const DEFAULT_TIMEOUT = 30000;

/** The middleware's base URL, without a trailing slash. */
export function endpoint() {
  return API_ENDPOINT.replace(/\/+$/, '');
}

/** The site-key sent with every call. */
export function siteKey() {
  return SITE_KEY;
}

const loginStateListeners = [];
let lastLoggedIn = null;
let notifying = false;

// "system unstable" overlay, shown while the middleware keeps failing
let unstableSeen;
function showSystemUnstable() {
  const waitPanel = document.querySelector('.please-wait-container');
  if (waitPanel) waitPanel.style.display = 'none';
  const panel = document.querySelector('.system-unstable-container');
  if (!panel) return;
  if (unstableSeen) {
    unstableSeen = Date.now();
    return;
  }
  unstableSeen = Date.now();
  panel.style.display = 'flex';
  const seconds = Number(panel.dataset.timeout) || 30;
  const poll = () => {
    window.setTimeout(() => {
      if (unstableSeen && Date.now() - unstableSeen < 1000 * seconds) {
        poll();
      } else {
        unstableSeen = undefined;
        panel.style.display = 'none';
      }
    }, 100);
  };
  poll();
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// An answer is JSON when it parses as JSON, else its text (a plain word like THROTTLED)
async function readBody(resp) {
  const text = await resp.text();
  if (!text) return '';
  try {
    return JSON.parse(text);
  } catch (e) {
    return text;
  }
}

// One attempt. Resolves { status, data } for a 2xx answer. Every failure rejects with an Error
// shaped the same way, so callers never have to unpick it:
//   message   `<uri> <status>` for an answer, `<uri> network` when none came (offline, timeout)
//   status    the HTTP status, undefined when no answer came
//   response  { status, data } of the answer, undefined when none came
async function send(config) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeout);
  if (config.signal) config.signal.addEventListener('abort', () => controller.abort());
  try {
    let resp;
    try {
      resp = await fetch(config.url, {
        method: config.method,
        headers: config.headers,
        body: config.body,
        credentials: config.withCredentials ? 'include' : 'omit',
        signal: controller.signal,
      });
    } catch (cause) {
      const error = new Error(`${config.uri} network`, { cause });
      error.status = undefined;
      throw error;
    }
    const data = await readBody(resp);
    if (!resp.ok) {
      const error = new Error(`${config.uri} ${resp.status}`);
      error.status = resp.status;
      error.response = { status: resp.status, data };
      throw error;
    }
    return { status: resp.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function requestWithRetry(config) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < config.timeout) {
    lastError = null;
    try {
      // eslint-disable-next-line no-await-in-loop
      return await send(config);
    } catch (error) {
      const { response } = error;
      if (response && response.status === 500 && response.data === 'THROTTLED') {
        // eslint-disable-next-line no-await-in-loop
        await sleep(500 + Math.round(3000 * Math.random()));
        lastError = error;
      } else if (response && response.status === 500 && response.data === 'INT_HTTP_TIMEOUT') {
        // eslint-disable-next-line no-await-in-loop
        await sleep(500 + Math.round(1500 * Math.random()));
        lastError = error;
      } else {
        throw error;
      }
    }
  }
  if (lastError) {
    showSystemUnstable();
    throw lastError;
  }
  return undefined;
}

/**
 * @param {string} method get|post|put|delete
 * @param {string} uri path below the endpoint, e.g. `/profile/profile-info`
 * @param {Object} [params] query string parameters
 * @param {FormData|Object} [data] body; a plain object is sent as FormData
 * @param {{headers?: Object, timeout?: number, abortController?: AbortController}} [options]
 * @param {boolean} [withCredentials] true for secure calls (sends the session cookie)
 * @returns {Promise<{status: number, data: *}>}
 */
async function call(method, uri, params, data, options, withCredentials) {
  const { headers = {}, timeout = DEFAULT_TIMEOUT, abortController } = options || {};
  const base = endpoint();
  if (!base) throw new Error(`Container endpoint is not set up and API was used: ${uri}`);

  const url = new URL(`${base}/${uri.replace(/^\//, '')}`);
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null) url.searchParams.set(key, value);
  });

  // as on the AEM site: a plain object becomes FormData, unless query parameters come with it,
  // then it is sent as it is (JSON, which is what axios did with an object)
  const sendHeaders = { ...headers };
  let body;
  if (data instanceof FormData || typeof data === 'string') {
    body = data;
  } else if (data && !params) {
    body = new FormData();
    Object.keys(data).forEach((key) => body.set(key, data[key]));
  } else if (data) {
    body = JSON.stringify(data);
    if (!Object.keys(sendHeaders).some((name) => name.toLowerCase() === 'content-type')) {
      sendHeaders['Content-Type'] = 'application/json';
    }
  }

  return requestWithRetry({
    url: url.href,
    uri,
    method: method.toUpperCase(),
    headers: {
      ...sendHeaders,
      'site-key': siteKey(),
      // a block may name the AEM page its data belongs to
      'x-aem-path': sendHeaders['x-aem-path'] || document.location.pathname,
    },
    body,
    timeout,
    signal: abortController && abortController.signal,
    withCredentials,
  });
}

const get = (uri, params, options, creds) => call('get', uri, params, null, options, creds);
const post = (uri, params, data, options, creds) => call('post', uri, params, data, options, creds);
const put = (uri, params, data, options, creds) => call('put', uri, params, data, options, creds);
const del = (uri, params, options, creds) => call('delete', uri, params, null, options, creds);

// secure*: the session cookie is sent. anonymous*: it is not.
export const secureGet = (uri, params, options) => get(uri, params, options, true);
export const securePost = (uri, data, options) => post(uri, null, data, options, true);
export const securePut = (uri, data, options) => put(uri, null, data, options, true);
// the `Json` ones also take query parameters
export const secureJsonPost = (uri, params, data, options) => post(uri, params || {}, data, options, true);
export const secureJsonPut = (uri, params, data, options) => put(uri, params || {}, data, options, true);
export const secureDelete = (uri, params, options) => del(uri, params, options, true);

export const anonymousGet = (uri, params, options) => get(uri, params, options, false);
export const anonymousPost = (uri, data, options) => post(uri, null, data, options, false);
export const anonymousPut = (uri, data, options) => put(uri, null, data, options, false);
export const anonymousJsonPost = (uri, params, data, options) => post(uri, params || {}, data, options, false);
export const anonymousJsonPut = (uri, params, data, options) => put(uri, params || {}, data, options, false);
export const anonymousDelete = (uri, params, options) => del(uri, params, options, false);

/**
 * The login status (POST /login/status/v2): { loggedIn, mfaMode }. A 401 means no session and
 * resolves to not logged in; any other failure rejects.
 * @returns {Promise<{loggedIn: boolean, mfaMode: string}>}
 */
export async function loginStatus() {
  let response;
  try {
    response = await post('/login/status/v2', null, new FormData(), null, true);
  } catch (error) {
    if (error.status !== 401) throw error;
  }
  const data = response && response.status === 200 && response.data ? response.data : {};
  return { loggedIn: data.status === 'LOGGED_IN', mfaMode: data.mfaMode || 'off' };
}

/**
 * Auto login (POST /login/auto) with the page's trigger parameters. Resolves to the middleware's
 * answer (a plain object), or null when it refused.
 * @param {FormData} form
 * @returns {Promise<Object|null>}
 */
export async function autoLogin(form) {
  try {
    return (await post('/login/auto', null, form, null, true)).data;
  } catch (error) {
    if (error.status === undefined) throw error;
    return null;
  }
}

/**
 * Single sign-on login with the token another site gave (POST /login/sso-login). Resolves to the
 * middleware's answer, or null when it refused.
 * @param {string} token
 * @returns {Promise<Object|null>}
 */
export async function ssoLogin(token) {
  try {
    return (await post('/login/sso-login', { token }, null, null, true)).data;
  } catch (error) {
    if (error.status === undefined) throw error;
    return null;
  }
}

/** Tells the middleware a new browser session started (POST /login/mark-new-browser-session). */
export async function markNewBrowserSession() {
  try {
    await post('/login/mark-new-browser-session', null, null, null, true);
  } catch (error) {
    if (error.status === undefined) throw error;
  }
}

/**
 * Whether the visitor is logged in (POST /login/status/v2). Listeners are told when the answer
 * changes between two calls. Rejects when the middleware cannot be reached or answers an error.
 * @returns {Promise<boolean>}
 */
export async function isLoggedIn() {
  let loggedIn = false;
  if (!document.querySelector('meta[property=securityDisabled]')) {
    loggedIn = (await loginStatus()).loggedIn;
    if (lastLoggedIn !== null && lastLoggedIn !== loggedIn && !notifying) {
      notifying = true;
      setTimeout(() => {
        loginStateListeners.forEach((listener) => {
          try {
            listener(lastLoggedIn);
          } catch (e) {
            // a failing listener must not stop the others
          }
        });
        notifying = false;
      }, 200);
    }
    lastLoggedIn = loggedIn;
  }
  return loggedIn;
}

/**
 * Signs in (POST /login/soa-login). The middleware takes the credentials as query parameters.
 * Resolves to { status, data }: the HTTP status and the parsed JSON answer (null when the answer
 * was not JSON). A refused sign-in can be status 200 with `data.failed` and `data.code`; any
 * other answer of the middleware keeps its status instead of rejecting. Rejects only when the
 * middleware cannot be reached.
 * @param {string} username The email address
 * @param {string} password
 * @returns {Promise<{status: number, data: Object|null}>}
 */
export async function signIn(username, password) {
  let result;
  try {
    result = await secureJsonPost('/login/soa-login', { j_username: username, j_password: password });
  } catch (error) {
    if (error.status === undefined) throw error;
    result = error.response;
  }
  const data = result.data && typeof result.data === 'object' ? result.data : null;
  return { status: result.status, data };
}

/**
 * Asks the middleware whether registration can go on for this email (POST /profile/verify-email).
 * Resolves to { ok, duplicateUser, code? }. A 400 answer means the email itself was refused and
 * resolves too; anything else that is not 200 (and no answer at all) rejects, so callers can
 * decide how to continue.
 * @param {string} email
 * @returns {Promise<{ok: boolean, duplicateUser: boolean, code?: string}>}
 */
export async function verifyEmail(email) {
  let result;
  try {
    result = await anonymousPost('/profile/verify-email', { regEmail: email, userExistCheck: true });
  } catch (error) {
    if (error.status !== 400) throw error;
    result = error.response;
  }
  const data = result.data && typeof result.data === 'object' ? result.data : {};
  return {
    ok: result.status === 200 && data.success === true,
    duplicateUser: data.additionalData?.duplicateUser === true || data.duplicateUser === true,
    code: typeof data.code === 'string' ? data.code : undefined,
  };
}

/** Calls `listener(loggedIn)` when the login state changes. */
export function registerLoginStateListener(listener) {
  loginStateListeners.push(listener);
}
