/* global globalThis */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  anonymousGet, endpoint, isLoggedIn, secureGet, securePost, secureJsonPost,
  signIn, verifyEmail, loginStatus, identityGet,
} from '../scripts/api.js';

// A browser with the given page and a middleware that answers from `replies`, one per call
function browser(hostname, replies) {
  const calls = [];
  globalThis.window = { location: { hostname } };
  globalThis.document = {
    location: { pathname: '/secure/rewards' },
    head: { querySelector: () => null },
    querySelector: () => null,
  };
  globalThis.localStorage = { getItem: () => null };
  globalThis.FormData = class {
    constructor() { this.fields = {}; }

    set(key, value) { this.fields[key] = value; }
  };
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options });
    const [status, body] = replies.length > 1 ? replies.shift() : replies[0];
    return { ok: status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
  };
  return calls;
}

test('every host uses the one middleware address from api-config.js', () => {
  ['www.newport-pleasure.com', 'main--newport-pleasure--adobedrago.aem.live', 'localhost'].forEach((host) => {
    browser(host, [[200, {}]]);
    assert.equal(endpoint(), 'https://api-stage.newport-pleasure.com');
  });
});

test('every call carries the site key and the page path; only secure calls send the cookie', async () => {
  const calls = browser('www.newport-pleasure.com', [[200, { ok: true }]]);
  await secureGet('/profile/profile-info');
  await anonymousGet('/games/v2/get-games-by-brand', { gameId: 4 });
  assert.equal(calls[0].url, 'https://api-stage.newport-pleasure.com/profile/profile-info');
  assert.equal(calls[0].credentials, 'include');
  assert.equal(calls[1].url, 'https://api-stage.newport-pleasure.com/games/v2/get-games-by-brand?gameId=4');
  assert.equal(calls[1].credentials, 'omit');
  calls.forEach((call) => {
    assert.equal(call.headers['site-key'], 'newport');
    assert.equal(call.headers['x-aem-path'], '/secure/rewards');
  });
});

test('a block can name the AEM page its data belongs to', async () => {
  const calls = browser('www.newport-pleasure.com', [[200, {}]]);
  await secureGet('/x', null, { headers: { 'x-aem-path': '/secure/rewards/games/leaderboard' } });
  assert.equal(calls[0].headers['x-aem-path'], '/secure/rewards/games/leaderboard');
});

test('a plain object is sent as form data, or as JSON when query parameters come with it', async () => {
  const calls = browser('www.newport-pleasure.com', [[200, {}]]);
  await securePost('/a', { regEmail: 'a@b.com' });
  assert.deepEqual(calls[0].body.fields, { regEmail: 'a@b.com' });
  await secureJsonPost('/b', { j_username: 'u' }, { x: 1 });
  assert.equal(calls[1].url, 'https://api-stage.newport-pleasure.com/b?j_username=u');
  assert.equal(calls[1].body, '{"x":1}');
  assert.equal(calls[1].headers['Content-Type'], 'application/json');
});

test('a refused call rejects with the status and the answer', async () => {
  browser('www.newport-pleasure.com', [[400, { code: 'bad' }]]);
  await assert.rejects(secureGet('/x'), (error) => {
    assert.equal(error.response.status, 400);
    assert.deepEqual(error.response.data, { code: 'bad' });
    return true;
  });
});

test('a throttled answer is tried again', async () => {
  const calls = browser('www.newport-pleasure.com', [[500, 'THROTTLED'], [200, { ok: true }]]);
  const result = await secureGet('/x', null, { timeout: 10000 });
  assert.equal(calls.length, 2);
  assert.deepEqual(result.data, { ok: true });
});

test('isLoggedIn: LOGGED_IN is true, anything else and a 401 are false, a failure rejects', async () => {
  browser('www.newport-pleasure.com', [[200, { status: 'LOGGED_IN' }]]);
  assert.equal(await isLoggedIn(), true);
  browser('www.newport-pleasure.com', [[200, { status: 'NOT_LOGGED_IN' }]]);
  assert.equal(await isLoggedIn(), false);
  browser('www.newport-pleasure.com', [[401, '']]);
  assert.equal(await isLoggedIn(), false);
  browser('www.newport-pleasure.com', [[502, 'bad gateway']]);
  await assert.rejects(isLoggedIn());
});

test('every failure has the same shape: message `<uri> <status|network>`, status, response', async () => {
  browser('localhost', [[404, { code: 'x' }]]);
  await assert.rejects(secureGet('/a/b'), (e) => e.message === '/a/b 404' && e.status === 404
    && e.response.data.code === 'x');
  browser('localhost', [[200, {}]]);
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await assert.rejects(secureGet('/a/b'), (e) => e.message === '/a/b network'
    && e.status === undefined && e.response === undefined);
});

test('signIn resolves with a refused answer and rejects only without an answer', async () => {
  browser('localhost', [[200, { failed: true, code: 'incorrect-credentials' }]]);
  assert.deepEqual(await signIn('a@b.co', 'x'), { status: 200, data: { failed: true, code: 'incorrect-credentials' } });
  browser('localhost', [[403, 'forbidden']]);
  assert.deepEqual(await signIn('a@b.co', 'x'), { status: 403, data: null });
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await assert.rejects(signIn('a@b.co', 'x'));
});

test('verifyEmail: 400 resolves as refused, a server error rejects', async () => {
  const calls = browser('localhost', [[200, { success: true, additionalData: { duplicateUser: true } }]]);
  assert.deepEqual(await verifyEmail('a@b.co'), { ok: true, duplicateUser: true, code: undefined });
  assert.equal(calls[0].credentials, 'omit');
  browser('localhost', [[400, { code: 'invalid-email' }]]);
  assert.deepEqual(await verifyEmail('bad'), { ok: false, duplicateUser: false, code: 'invalid-email' });
  browser('localhost', [[500, 'boom']]);
  await assert.rejects(verifyEmail('a@b.co'));
});

test('loginStatus reads the mfa mode', async () => {
  browser('localhost', [[200, { status: 'LOGGED_IN', mfaMode: 'on' }]]);
  assert.deepEqual(await loginStatus(), { loggedIn: true, mfaMode: 'on' });
});

test('identityGet sends only site-key and the cookie token to the identity host, no cookies', async () => {
  const calls = browser('www.newport-pleasure.com', [[200, { lookupResult: {} }]]);
  globalThis.document.cookie = 'a=1; aem-user-login=tok%2Fen; b=2';
  const resp = await identityGet('/rewards/customer/catalog-list');
  assert.deepEqual(resp.data, { lookupResult: {} });
  assert.equal(calls[0].url, 'https://api-stage.raimktg.com/rewards/customer/catalog-list');
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].credentials, 'omit');
  assert.deepEqual(calls[0].headers, { 'site-key': 'newport', 'identity-key': 'tok/en' });
});

test('identityGet without the cookie rejects with 401 and makes no request', async () => {
  const calls = browser('www.newport-pleasure.com', [[200, {}]]);
  globalThis.document.cookie = 'a=1';
  await assert.rejects(identityGet('/rewards/customer/catalog-list'), (e) => e.status === 401);
  assert.equal(calls.length, 0);
});
