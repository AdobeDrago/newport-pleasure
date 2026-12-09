/* global globalThis */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  anonymousGet, endpoint, environment, isLoggedIn, secureGet, securePost, secureJsonPost,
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

test('the live domain uses the production middleware, every other host the stage one', () => {
  assert.equal(environment('www.newport-pleasure.com'), 'prod');
  assert.equal(environment('newport-pleasure.com'), 'prod');
  assert.equal(environment('main--newport-pleasure--adobedrago.aem.live'), 'stage');
  assert.equal(environment('aem-stage.newport-pleasure.com'), 'stage');
  browser('aem-stage.newport-pleasure.com', [[200, {}]]);
  assert.equal(endpoint(), 'https://api-stage.newport-pleasure.com');
});

test('every call carries the site key and the page path; only secure calls send the cookie', async () => {
  const calls = browser('www.newport-pleasure.com', [[200, { ok: true }]]);
  await secureGet('/profile/profile-info');
  await anonymousGet('/games/v2/get-games-by-brand', { gameId: 4 });
  assert.equal(calls[0].url, 'https://api.newport-pleasure.com/profile/profile-info');
  assert.equal(calls[0].credentials, 'include');
  assert.equal(calls[1].url, 'https://api.newport-pleasure.com/games/v2/get-games-by-brand?gameId=4');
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
  assert.equal(calls[1].url, 'https://api.newport-pleasure.com/b?j_username=u');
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
