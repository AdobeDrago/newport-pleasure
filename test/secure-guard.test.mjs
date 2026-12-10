/* global globalThis */
import assert from 'node:assert/strict';
import test from 'node:test';
import requireLogin, { isSecurePath, loginUrl } from '../scripts/secure-guard.js';

const page = (pathname, hostname = 'www.newport-pleasure.com', search = '') => {
  const replaced = [];
  return {
    pathname, hostname, search, replaced, replace: (url) => replaced.push(url),
  };
};

// the edge function's answer to the status call; the page reads it through fetch
function answer(body, ok = true) {
  const calls = [];
  globalThis.window = { location: { hostname: 'www.newport-pleasure.com' } };
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (body instanceof Error) throw body;
    return { ok, status: ok ? 200 : 502, json: async () => body };
  };
  return calls;
}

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
  const calls = answer({ status: 'NOT_LOGGED_IN' });
  const location = page('/registration');
  assert.equal(await requireLogin(location), true);
  assert.equal(calls.length, 0);
  assert.deepEqual(location.replaced, []);
});

test('the preview and origin hosts, and the editor, are not guarded', async () => {
  const calls = answer({ status: 'NOT_LOGGED_IN' });
  const hosts = [
    'main--newport-pleasure--adobedrago.aem.page',
    'main--newport-pleasure--adobedrago.aem.live',
    'main--newport-pleasure--adobedrago.preview.da.live',
    'main--newport-pleasure--adobedrago.hlx.page',
  ];
  await Promise.all(hosts.map(async (host) => {
    const location = page('/secure/lounge', host);
    assert.equal(await requireLogin(location), true, host);
    assert.deepEqual(location.replaced, [], host);
  }));
  assert.equal(calls.length, 0);
});

test('a look-alike host is still guarded', async () => {
  answer({ status: 'NOT_LOGGED_IN' });
  const location = page('/secure', 'evil-aem.page.example.com');
  assert.equal(await requireLogin(location), false);
  assert.deepEqual(location.replaced, ['/?resource=%2Fsecure']);
});

test('a logged in visitor is let through', async () => {
  const calls = answer({ status: 'LOGGED_IN' });
  const location = page('/secure/lounge');
  assert.equal(await requireLogin(location), true);
  assert.deepEqual(calls, ['/login/status']);
  assert.deepEqual(location.replaced, []);
});

test('a visitor who is not logged in is sent to the login page', async () => {
  answer({ status: 'NOT_LOGGED_IN' });
  const location = page('/secure/lounge');
  assert.equal(await requireLogin(location), false);
  assert.deepEqual(location.replaced, ['/?resource=%2Fsecure%2Flounge']);
});

test('when the status cannot be found out, the visitor is sent to log in', async () => {
  answer(new Error('network'));
  const unreachable = page('/secure/lounge');
  assert.equal(await requireLogin(unreachable), false);
  assert.deepEqual(unreachable.replaced, ['/?resource=%2Fsecure%2Flounge']);

  answer({ error: 'unavailable' }, false);
  const failing = page('/secure');
  assert.equal(await requireLogin(failing), false);
  assert.deepEqual(failing.replaced, ['/?resource=%2Fsecure']);
});
