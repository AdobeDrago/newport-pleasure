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

import {
  API_ENDPOINT, SITE_KEY, IDENTITY_ENDPOINT, IDENTITY_COOKIE,
} from './api-config.js';

const DEFAULT_TIMEOUT = 30000;

// a 500 answer with one of these words is tried again; the value is the longest wait in ms
const RETRY_AFTER = { THROTTLED: 3000, INT_HTTP_TIMEOUT: 1500 };

/** The middleware's base URL, without a trailing slash. */
export function endpoint() {
  return API_ENDPOINT.replace(/\/+$/, '');
}

/** The site-key sent with every call. */
export function siteKey() {
  return SITE_KEY;
}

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

// Every failure is an Error of the same shape, so callers never have to unpick it:
//   message   `<uri> <status>` for an answer, `<uri> network` when none came (offline, timeout)
//   status    the HTTP status, undefined when no answer came
//   response  { status, data } of the answer, undefined when none came
function failure(uri, status, data, cause) {
  const error = new Error(`${uri} ${status === undefined ? 'network' : status}`, { cause });
  error.status = status;
  if (status !== undefined) error.response = { status, data };
  return error;
}

function buildUrl(base, uri, params) {
  const url = new URL(`${base.replace(/\/+$/, '')}/${uri.replace(/^\//, '')}`);
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null) url.searchParams.set(key, value);
  });
  return url.href;
}

// One attempt. Resolves { status, data } for a 2xx answer, rejects with failure() otherwise.
async function send(config) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeout);
  if (config.signal) config.signal.addEventListener('abort', () => controller.abort(), { once: true });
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
      throw failure(config.uri, undefined, undefined, cause);
    }
    const data = await readBody(resp);
    if (!resp.ok) throw failure(config.uri, resp.status, data);
    return { status: resp.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function requestWithRetry(config) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < config.timeout) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await send(config);
    } catch (error) {
      const { response } = error;
      const longest = response && response.status === 500 ? RETRY_AFTER[response.data] : undefined;
      if (!longest) throw error;
      lastError = error;
      // eslint-disable-next-line no-await-in-loop
      await sleep(500 + Math.round(longest * Math.random()));
    }
  }
  if (lastError) {
    showSystemUnstable();
    throw lastError;
  }
  return undefined;
}

/**
 * @param {string} method get|post
 * @param {string} uri path below the endpoint, e.g. `/profile/profile-info`
 * @param {Object} [params] query string parameters
 * @param {FormData|Object|string} [data] body; a plain object is sent as FormData
 * @param {{headers?: Object, timeout?: number, abortController?: AbortController}} [options]
 * @param {boolean} [withCredentials] true for secure calls (sends the session cookie)
 * @returns {Promise<{status: number, data: *}>}
 */
function call(method, uri, params, data, options, withCredentials) {
  const { headers = {}, timeout = DEFAULT_TIMEOUT, abortController } = options || {};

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
    url: buildUrl(endpoint(), uri, params),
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

// Resolves for any answer, a refusal included ({ status, data }); rejects only when none came.
async function answered(request) {
  try {
    return await request;
  } catch (error) {
    if (error.status === undefined) throw error;
    return error.response;
  }
}

// secure*: the session cookie is sent. anonymous*: it is not.
export const secureGet = (uri, params, options) => get(uri, params, options, true);
export const securePost = (uri, data, options) => post(uri, null, data, options, true);
// the `Json` one also takes query parameters
export const secureJsonPost = (uri, params, data, options) => post(uri, params || {}, data, options, true);
export const anonymousGet = (uri, params, options) => get(uri, params, options, false);
export const anonymousPost = (uri, data, options) => post(uri, null, data, options, false);

/**
 * The login status (POST /login/status/v2): { loggedIn, mfaMode }. A 401 means no session and
 * resolves to not logged in; any other failure rejects.
 * @returns {Promise<{loggedIn: boolean, mfaMode: string}>}
 */
export async function loginStatus() {
  const { status, data } = await answered(post('/login/status/v2', null, new FormData(), null, true));
  if (status >= 300 && status !== 401) throw failure('/login/status/v2', status, data);
  const body = status === 200 && data ? data : {};
  return { loggedIn: body.status === 'LOGGED_IN', mfaMode: body.mfaMode || 'off' };
}

/**
 * Whether the visitor is logged in (POST /login/status/v2). Rejects when the middleware cannot
 * be reached or answers an error.
 * @returns {Promise<boolean>}
 */
export async function isLoggedIn() {
  if (document.querySelector('meta[property=securityDisabled]')) return false;
  return (await loginStatus()).loggedIn;
}

/**
 * Auto login (POST /login/auto) with the page's trigger parameters. Resolves to the middleware's
 * answer (a plain object), or null when it refused.
 * @param {FormData} form
 * @returns {Promise<Object|null>}
 */
export async function autoLogin(form) {
  const { status, data } = await answered(post('/login/auto', null, form, null, true));
  return status < 300 ? data : null;
}

/**
 * Single sign-on login with the token another site gave (POST /login/sso-login). Resolves to the
 * middleware's answer, or null when it refused.
 * @param {string} token
 * @returns {Promise<Object|null>}
 */
export async function ssoLogin(token) {
  const { status, data } = await answered(post('/login/sso-login', { token }, null, null, true));
  return status < 300 ? data : null;
}

/** Tells the middleware a new browser session started (POST /login/mark-new-browser-session). */
export async function markNewBrowserSession() {
  await answered(post('/login/mark-new-browser-session', null, null, null, true));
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
  const { status, data } = await answered(
    secureJsonPost('/login/soa-login', { j_username: username, j_password: password }),
  );
  return { status, data: data && typeof data === 'object' ? data : null };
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
  const { status, data } = await answered(
    anonymousPost('/profile/verify-email', { regEmail: email, userExistCheck: true }),
  );
  if (status >= 300 && status !== 400) throw failure('/profile/verify-email', status, data);
  const body = data && typeof data === 'object' ? data : {};
  return {
    ok: status === 200 && body.success === true,
    duplicateUser: body.additionalData?.duplicateUser === true || body.duplicateUser === true,
    code: typeof body.code === 'string' ? body.code : undefined,
  };
}

function readCookie(name) {
  const pair = document.cookie.split('; ').find((entry) => entry.startsWith(`${name}=`));
  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : '';
}

/**
 * GET on the rewards host that is called with the member's token: the `identity-key` header is
 * the value of the login cookie (api-config.js IDENTITY_COOKIE), and no cookie is sent. Only
 * `site-key` and `identity-key` are sent, so the call stays as simple as the service expects.
 * Rejects like every other call; with no token (not logged in, or the cookie is not readable by
 * the page) it rejects at once with status 401 and without a request.
 * @param {string} uri path below the identity host, e.g. `/rewards/customer/catalog-list`
 * @param {Object} [params] query string parameters
 * @param {{timeout?: number}} [options]
 * @returns {Promise<{status: number, data: *}>}
 */
export async function identityGet(uri, params, options = {}) {
  const token = readCookie(IDENTITY_COOKIE);
  if (!token) throw failure(uri, 401, null);
  return requestWithRetry({
    url: buildUrl(IDENTITY_ENDPOINT, uri, params),
    uri,
    method: 'GET',
    headers: { 'site-key': siteKey(), 'identity-key': token },
    timeout: options.timeout || DEFAULT_TIMEOUT,
    withCredentials: false,
  });
}
