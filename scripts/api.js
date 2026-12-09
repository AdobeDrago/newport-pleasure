/*
 * Shared client for the brandsite API (the middleware), called straight from the browser.
 * Port of the AEM site's api.js: every call carries the `site-key` and `x-aem-path` headers,
 * "secure" calls also send the session cookie, and a 500 answer of THROTTLED or INT_HTTP_TIMEOUT
 * is retried until the timeout.
 *
 * Settings (page metadata, as the AEM site had them in <meta property=...>):
 *   brandsite-api-endpoint  base URL of the middleware (default: by host, see defaultEndpoint)
 *   brandsite-api-site-key  the site's key (default: newport)
 * For local work, localStorage `containerEndpoint` overrides the endpoint.
 *
 * The AEM site's endpoint is api-stage.newport-pleasure.com / api.newport-pleasure.com, on the same
 * registrable domain as the site, so its session cookie is first-party on the live domain. On
 * *.aem.live it is a cross-site cookie (SameSite=None; Secure, and the browser must allow it).
 * The middleware must allow this site's origins with credentials (CORS, and its CSRF check on
 * Origin).
 */

// aem.js is not imported here: it sets up the page when loaded, and this module is also used by
// code that only needs the API
function getMetadata(name) {
  const meta = document.head.querySelector(`meta[name="${name}"]`);
  return (meta && meta.content) || '';
}

const SITE_KEY = 'newport';
const DEFAULT_TIMEOUT = 30000;

const ENDPOINTS = {
  stage: 'https://api-stage.newport-pleasure.com',
  prod: 'https://api.newport-pleasure.com',
};
const PROD_HOSTS = /^(www\.)?newport-pleasure\.com$/;

/** The environment this page runs in: `prod` on the live domain, `stage` everywhere else. */
export function environment(hostname = window.location.hostname) {
  return PROD_HOSTS.test(hostname) ? 'prod' : 'stage';
}

function defaultEndpoint() {
  return ENDPOINTS[environment()];
}

function readEndpoint() {
  let url = null;
  try {
    url = localStorage.getItem('containerEndpoint');
  } catch (e) {
    // storage can be blocked
  }
  url = url || getMetadata('brandsite-api-endpoint') || defaultEndpoint();
  return url.replace(/\/+$/, '');
}

/** The middleware's base URL, without a trailing slash. */
export function endpoint() {
  return readEndpoint();
}

/** The site-key sent with every call. */
export function siteKey() {
  return getMetadata('brandsite-api-site-key') || SITE_KEY;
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

// One attempt. Resolves { status, data } for a 2xx answer. Rejects with an Error carrying
// `response: { status, data }` for any other answer, and without `response` when no answer came.
async function send(config) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeout);
  if (config.signal) config.signal.addEventListener('abort', () => controller.abort());
  try {
    const resp = await fetch(config.url, {
      method: config.method,
      headers: config.headers,
      body: config.body,
      credentials: config.withCredentials ? 'include' : 'omit',
      signal: controller.signal,
    });
    const data = await readBody(resp);
    if (!resp.ok) {
      const error = new Error(`${config.method} ${config.url} ${resp.status}`);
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
  const base = readEndpoint();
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
 * Whether the visitor is logged in (POST /login/status/v2). Listeners are told when the answer
 * changes between two calls. Rejects when the middleware cannot be reached or answers an error.
 * @returns {Promise<boolean>}
 */
export async function isLoggedIn() {
  let loggedIn = false;
  if (!document.querySelector('meta[property=securityDisabled]')) {
    let response;
    try {
      response = await post('/login/status/v2', null, new FormData(), null, true);
    } catch (error) {
      // the middleware may answer 401 for a visitor without a session
      if (!error.response || error.response.status !== 401) throw error;
    }
    if (response && response.status === 200 && response.data.status === 'LOGGED_IN') loggedIn = true;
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

/** Calls `listener(loggedIn)` when the login state changes. */
export function registerLoginStateListener(listener) {
  loginStateListeners.push(listener);
}
