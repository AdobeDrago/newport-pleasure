/* global globalThis */
import assert from 'node:assert/strict';
import test from 'node:test';
import requireLogin, { isSecurePath, loginUrl } from '../scripts/secure-guard.js';

// A page, with what the session code touches: location, storage, cookies and the DOM
const page = (pathname, hostname = 'www.newport-pleasure.com', search = '') => {
  const assigned = [];
  const location = {
    pathname,
    hostname,
    search,
    host: hostname,
    href: `https://${hostname}${pathname}${search}`,
    origin: `https://${hostname}`,
    replaced: assigned,
    assign: (url) => assigned.push(url),
    replace: (url) => assigned.push(url),
    reload: () => assigned.push('reload'),
  };
  return location;
};

const storage = () => {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
};

// Sets up the browser and the middleware's answer to the status call. Returns the calls made.
function browser(location, body, { ok = true } = {}) {
  const calls = [];
  const submitted = [];
  globalThis.window = { location, history: { replaceState() {} } };
  globalThis.document = {
    location,
    cookie: '',
    title: '',
    head: { querySelector: () => null },
    body: { classList: { add() {} }, append() {} },
    querySelector: () => null,
    createElement: () => ({ style: {}, append() {}, submit() { submitted.push('sso'); } }),
  };
  globalThis.localStorage = storage();
  globalThis.sessionStorage = storage();
  globalThis.FormData = class { set() {} };
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, siteKey: options.headers?.['site-key'], credentials: options.credentials });
    if (body instanceof Error) throw body;
    return { ok, status: ok ? 200 : 502, text: async () => JSON.stringify(body) };
  };
  return { calls, submitted };
}

const statusCalls = (calls) => calls.filter((call) => call.url.includes('/login/status/v2'));

test('/secure and everything below it is secure, nothing else', () => {
  ['/secure', '/secure/lounge', '/secure/a/b'].forEach((path) => assert.equal(isSecurePath(path), true, path));
  ['/', '/secured', '/secure-ish', '/registration', '/insecure/secure'].forEach((path) => {
    assert.equal(isSecurePath(path), false, path);
  });
});

test('the login page address brings the visitor back to the page', () => {
  assert.equal(loginUrl({ pathname: '/secure/lounge', search: '' }), '/?resource=%2Fsecure%2Flounge');
  assert.equal(
    loginUrl({ pathname: '/secure', search: '?tab=2' }),
    '/?resource=%2Fsecure%3Ftab%3D2',
  );
});

test('a page that is not secure is shown without asking', async () => {
  const location = page('/registration');
  const { calls } = browser(location, { status: 'NOT_LOGGED_IN' });
  assert.equal(await requireLogin(location), true);
  assert.equal(calls.length, 0);
  assert.deepEqual(location.replaced, []);
});

test('the preview and origin hosts, and the editor, are not guarded', async () => {
  const hosts = [
    'main--newport-pleasure--adobedrago.aem.page',
    'main--newport-pleasure--adobedrago.aem.live',
    'main--newport-pleasure--adobedrago.preview.da.live',
    'main--newport-pleasure--adobedrago.hlx.page',
  ];
  await Promise.all(hosts.map(async (host) => {
    const location = page('/secure/lounge', host);
    const { calls } = browser(location, { status: 'NOT_LOGGED_IN' });
    assert.equal(await requireLogin(location), true, host);
    assert.deepEqual(location.replaced, [], host);
    assert.equal(calls.length, 0, host);
  }));
});

test('a look-alike host is still guarded', async () => {
  const location = page('/secure', 'evil-aem.page.example.com');
  browser(location, { status: 'NOT_LOGGED_IN' });
  assert.equal(await requireLogin(location), false);
  assert.equal(location.replaced.length, 1);
  assert.match(location.replaced[0], /^\/\?resource=%2Fsecure/);
});

test('a logged in visitor is let through', async () => {
  const location = page('/secure/lounge');
  const { calls } = browser(location, { status: 'LOGGED_IN', mfaMode: 'off' });
  assert.equal(await requireLogin(location), true);
  // the middleware is called directly, with the site key and the session cookie
  const [status] = statusCalls(calls);
  assert.equal(status.url, 'https://api-stage.newport-pleasure.com/login/status/v2');
  assert.equal(status.siteKey, 'newport');
  assert.equal(status.credentials, 'include');
  assert.deepEqual(location.replaced, []);
});

test('a visitor who is not logged in is sent to the login page', async () => {
  const location = page('/secure/lounge');
  browser(location, { status: 'NOT_LOGGED_IN', mfaMode: 'off' });
  assert.equal(await requireLogin(location), false);
  assert.equal(location.replaced.length, 1);
  assert.match(location.replaced[0], /^\/\?.*resource=%2Fsecure%2Flounge/);
});

test('when the status cannot be found out, the visitor is sent to log in', async () => {
  const unreachable = page('/secure/lounge');
  browser(unreachable, new Error('network'));
  assert.equal(await requireLogin(unreachable), false);
  assert.deepEqual(unreachable.replaced, ['/?resource=%2Fsecure%2Flounge']);

  const failing = page('/secure');
  browser(failing, { error: 'unavailable' }, { ok: false });
  assert.equal(await requireLogin(failing), false);
  assert.equal(failing.replaced.length, 1);
  assert.match(failing.replaced[0], /^\/\?.*resource=%2Fsecure/);
});
