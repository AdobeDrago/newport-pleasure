/*
 * Session handling of the secure pages, ported from the AEM site's secureAuto.js: login status,
 * auto login, single sign-on (SSO) with the other brand sites, and the "mark new browser session"
 * call. It talks to the middleware directly (scripts/api.js sets the endpoint).
 *
 * `secureSession()` resolves to true when the page may be shown, and to false when the visitor
 * is on the way somewhere else (the login page, an SSO form, a reload).
 *
 * Not ported: the rewards-enrolled check of /secure/rewards/* (rewards-gate.js does it) and the
 * AEM author hosts (cms-*.raimktg.com, :4502).
 */

import { endpoint, siteKey, environment } from './api.js';

// A login is not possible on the preview and origin hosts (the session cookie is not first-party
// there), and authors must be able to open secure pages in them: the Document Authoring editor
// shows a page in an iframe on *.preview.da.live.
const UNGUARDED_HOSTS = /\.(aem\.(page|live)|hlx\.(page|live)|da\.live)$/;

const env = () => environment();

// Single sign-on runs through the host that all brand sites share, not the site's own endpoint
const SSO_HOSTS = {
  stage: 'https://api-stage.raimktg.com',
  prod: 'https://api.raimktg.com',
};
const ssoEndpoint = () => SSO_HOSTS[env()];

function log(message) {
  if (env() !== 'prod') console.log(message); // eslint-disable-line no-console
}

/* ---------- URL helpers ---------- */

function createUrlFrom(urlStr, options) {
  const hashAt = urlStr.indexOf('#');
  let path = hashAt !== -1 ? urlStr.substring(0, hashAt) : urlStr;
  const anchor = hashAt !== -1 ? urlStr.substring(hashAt) : '';
  const queryAt = path.indexOf('?');
  let up;
  if (queryAt === -1) {
    up = new URLSearchParams();
  } else {
    up = new URLSearchParams(path.substring(queryAt));
    path = path.substring(0, queryAt);
  }
  if (options) {
    if (options.retainWindowParams) {
      new URLSearchParams(window.location.search).forEach((value, key) => up.set(key, value));
    }
    if (options.addParams) {
      Object.keys(options.addParams).forEach((key) => up.set(key, options.addParams[key]));
    }
    if (options.removeParams) options.removeParams.forEach((key) => up.delete(key));
  }
  if (up.size > 0) {
    up.sort();
    return `${path}?${up.toString()}${anchor}`;
  }
  return `${path}${anchor}`;
}

function addLoginSuccess(urlStr) {
  return createUrlFrom(urlStr, {
    retainWindowParams: true,
    addParams: { loginsuccess: true, viasso: true },
    removeParams: ['j_reason', 'j_reason_code'],
  });
}

function allowedToRedirectTo(destUrl) {
  const sameLocation = document.location.href.includes(destUrl);
  const oneOfThem = ['wrongdevice.html', 'nooffers.html', 'noretailer.html', 'somethingwentwrong.html']
    .some((name) => destUrl.includes(name));
  return !(sameLocation && oneOfThem);
}

/** The login page address, with the page the visitor wanted as `resource`. */
export function buildLoginUrl(loginUrl, email) {
  const addParams = {};
  const { href, pathname, search, host } = document.location;
  const hash = href.split('#')[1] ? `#${href.split('#')[1]}` : '';
  if (!href.includes('content.logout.html')
    && (!href.includes('vusevapor') || !href.endsWith(`${host}/`))) {
    addParams.resource = `${pathname}${search}${hash}`;
  }
  if (email) addParams.username = email;
  return createUrlFrom(loginUrl, {
    retainWindowParams: true,
    addParams,
    removeParams: ['loginsuccess', 'viasso'],
  });
}

/* ---------- middleware calls ---------- */

function middleware(path, options = {}) {
  return fetch(`${endpoint()}${path}`, {
    method: 'POST',
    credentials: 'include',
    ...options,
    headers: { 'site-key': siteKey(), ...(options.headers || {}) },
  });
}

async function lookupLoginStatus() {
  let loggedIn = false;
  let mfaMode = 'off';
  const response = await middleware('/login/status/v2');
  if (response.ok) {
    const json = await response.json();
    const text = json.status.toLowerCase().replaceAll('"', '');
    mfaMode = json.mfaMode;
    log(`secure JS ${text} `);
    loggedIn = text === 'logged_in';
  } else {
    log('failed secure JS check');
  }
  return { loggedIn, mfaMode };
}

/* ---------- SSO: the browser goes to the middleware with a form, which comes back with a token ---------- */

function ensureAbsolute(url) {
  if (url.includes('http://') || url.includes('https://')) return url;
  return new URL(url, document.location.origin).href;
}

function buildSsoForm(actionUrl, params) {
  const form = document.createElement('form');
  form.action = `${ssoEndpoint()}${actionUrl}`;
  form.method = 'POST';
  Object.keys(params).forEach((name) => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = params[name];
    form.append(input);
  });
  form.id = 'sso-form';
  form.style.cssText = 'position:absolute;top:-1px;left:-1px;width:1px;height:1px';
  document.body.append(form);
  return form;
}

function removeParamFromUrl(up, name) {
  up.delete(name);
  let url = document.location.pathname;
  if (up.size > 0) url += `?${up.toString()}`;
  window.history.replaceState(null, document.title, url);
}

// The middleware sends the visitor back with ssoToken, ssoEmail or ssoNone
function readSsoAnswer(result) {
  const up = new URLSearchParams(document.location.search);
  const token = up.get('ssoToken');
  const email = up.get('ssoEmail');
  const none = up.get('ssoNone');
  if (token) {
    result.token = token;
    removeParamFromUrl(up, 'ssoToken');
  } else if (email) {
    result.email = email;
    removeParamFromUrl(up, 'ssoEmail');
  } else if (none) {
    result.unknown = true;
    removeParamFromUrl(up, 'ssoNone');
  } else {
    return true; // no answer yet
  }
  return false;
}

/** Asks the middleware, through a form, whether the visitor is logged in on another site. */
function checkSsoLoginStatus(mfaMode) {
  const result = { shouldContinue: true };
  try {
    if (readSsoAnswer(result)) {
      const form = buildSsoForm('/login/status-sso-view', {
        hostSiteCode: siteKey(),
        returnUrl: document.location.href,
        mfaMode,
      });
      result.shouldContinue = false;
      form.submit();
    } else {
      result.shouldContinue = false;
    }
  } catch (e) {
    console.log(`Failed to check SSO status: ${e.message}`); // eslint-disable-line no-console
  }
  return result;
}

/** Shares this login with the other sites. */
export function ssoStoreIdentity(token, returnUrl, mfaMode) {
  try {
    buildSsoForm('/login/sso-identity-view', {
      token,
      hostSiteCode: siteKey(),
      returnUrl: ensureAbsolute(returnUrl),
      mfaMode,
    }).submit();
  } catch (e) {
    document.location.href = returnUrl;
  }
}

/** Logs the visitor out of the other sites as well. */
export function ssoLogout(token, returnUrl) {
  try {
    buildSsoForm('/logout/sso-identity-view', { returnUrl: ensureAbsolute(returnUrl), token }).submit();
  } catch (e) {
    document.location.href = returnUrl;
  }
}

/* ---------- page state ---------- */

function showPleaseWait() {
  const panel = document.querySelector('.please-wait-container');
  if (!panel) return;
  panel.style.display = 'flex';
  if (!panel.dataset.initialized) {
    panel.dataset.initialized = 'true';
    panel.addEventListener('click', (e) => e.preventDefault());
  }
}

function hidePleaseWait() {
  const panel = document.querySelector('.please-wait-container');
  if (panel) panel.style.display = 'none';
}

function showBody() {
  document.body.classList.add('logged-in');
}

/* ---------- auto login (partner links, DPP sessions) ---------- */

function getCookieValue(name) {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? match[1] : null;
}

function setCookie(name, value, options = {}) {
  const settings = { ...options };
  if (settings.expires instanceof Date) settings.expires = settings.expires.toUTCString();
  let cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}`;
  Object.keys(settings).forEach((key) => {
    cookie += `; ${key}`;
    if (settings[key] !== true) cookie += `=${settings[key]}`;
  });
  document.cookie = cookie;
}

const AUTO_PARAMS = ['action', 'partner', 'dpptoken', 'pid', 'utm_source', 'RBDSCode', 'ssoRequest', 'token'];

function hasAutoLoginTrigger() {
  const up = new URLSearchParams(window.location.search);
  const param = AUTO_PARAMS.find((name) => up.get(name));
  if (param) log(`Found auto login url param: ${param}`);
  return sessionStorage.getItem('hasAutoControlCookies') === 'true'
    || getCookieValue('dppSession') === 'Y'
    || !!param
    || document.location.href.includes('/dpp/sso2.html');
}

/** Resolves to false when the page is reloading or redirecting. */
async function doAutoLogIn() {
  let shouldContinue = true;
  // stop the auto login from fighting with login
  localStorage.setItem('auto-processing', 'yes');
  if (hasAutoLoginTrigger()) {
    const up = new URLSearchParams(window.location.search);
    up.set('hostPage', window.location.pathname);
    const body = new FormData();
    up.forEach((value, key) => body.set(key, value));
    const response = await middleware('/login/auto', { body });
    if (response.ok) {
      const json = await response.json();
      if (json.controlCookiesCleared) sessionStorage.removeItem('hasAutoControlCookies');
      if (json.startedDppSession) setCookie('dppSession', 'Y', { path: '/' });
      if (json.endedDppSession) {
        setCookie('dppSession', 'N', { path: '/', expires: new Date(0).toUTCString() });
      }
      if (!json.noPageReload) {
        shouldContinue = false;
        window.location.reload();
      } else if (json.redirectTo && allowedToRedirectTo(json.redirectTo)) {
        shouldContinue = false;
        window.location.assign(json.redirectTo);
      } else {
        localStorage.removeItem('auto-processing');
      }
    }
  } else {
    localStorage.removeItem('auto-processing');
  }
  return shouldContinue;
}

/* ---------- the session ---------- */

/**
 * @param {Object} [options]
 * @param {string} [options.loginPage] the login page path (default `/`)
 * @param {boolean} [options.secure] whether this page needs a login
 * @returns {Promise<boolean>} true when the page may be shown
 */
export default async function secureSession({ loginPage = '/', secure = true } = {}) {
  if (UNGUARDED_HOSTS.test(window.location.hostname)) return true;

  const loginUrl = buildLoginUrl(loginPage);
  const loginPath = loginUrl.split('?')[0];
  const onLoginPage = loginPath === window.location.pathname;

  // single sign-on: the visitor is logged in on another site
  async function ssoLoggedIn(token) {
    log(`sso logged in called: ${token}`);
    const { loggedIn } = await lookupLoginStatus();
    if (loggedIn) {
      showBody();
      if (!onLoginPage) hidePleaseWait();
      return true;
    }
    const response = await middleware(`/login/sso-login?token=${encodeURIComponent(token)}`);
    if (!response.ok) return false;
    if (window.resourceCache) await window.resourceCache.handleEvent('logout');
    sessionStorage.setItem('loginInteractionSent', 'true');
    const json = await response.json();
    if (!json.noPageReload) {
      window.location.assign(addLoginSuccess(window.location.href));
    } else if (json.redirectTo) {
      window.location.assign(addLoginSuccess(json.redirectTo));
    } else {
      window.history.replaceState(null, document.title, addLoginSuccess(window.location.href));
      showBody();
      hidePleaseWait();
      return true;
    }
    return false;
  }

  function ssoNotLoggedIn(email) {
    log(`sso not logged in called: ${email}`);
    const url = buildLoginUrl(loginPage, email);
    if (!onLoginPage) {
      log(`Failure in secure JS, bouncing to login page ${url}`);
      window.location.assign(url);
      return false;
    }
    showBody();
    hidePleaseWait();
    return true;
  }

  // Resolves to true when the page may be shown
  async function checkSsoStatus(securePath, mfaMode) {
    // coming back from a logout: do not sign in again on this landing
    if (sessionStorage.getItem('fromLogout')) {
      sessionStorage.removeItem('fromLogout');
      showBody();
      hidePleaseWait();
      return true;
    }
    try {
      showPleaseWait();
      const result = checkSsoLoginStatus(mfaMode);
      if (result.unknown) {
        log('SSO Status was unknown');
        showBody();
        hidePleaseWait();
        return true;
      }
      if (result.token) return ssoLoggedIn(result.token);
      // as on the AEM site: a secure page does not wait for the SSO form, it goes to the login page
      if (securePath) return ssoNotLoggedIn(result.email);
      return false; // the SSO form is on its way
    } catch (e) {
      log(`SSO Status failed due to exception ${e.message}`);
      return false;
    }
  }

  if (!await doAutoLogIn()) {
    log('Auto login has redirected or reloaded');
    return false;
  }

  const { loggedIn, mfaMode } = await lookupLoginStatus();
  if (!sessionStorage.getItem('loginInteractionSent') && loggedIn) {
    await middleware('/login/mark-new-browser-session');
    sessionStorage.setItem('loginInteractionSent', 'true');
  }

  if (secure) {
    if (loggedIn) {
      showBody();
      return true;
    }
    log('Failure in secure JS, checking sso');
    return checkSsoStatus(true, mfaMode);
  }
  if (onLoginPage && !loggedIn) return checkSsoStatus(false, mfaMode);
  showBody();
  hidePleaseWait();
  return true;
}
