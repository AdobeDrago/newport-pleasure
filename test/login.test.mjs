import assert from 'node:assert/strict';
import test from 'node:test';
import { describeFailure, loginOutcome, redirectUrl } from '../blocks/login/login.js';

const site = (search = '') => ({ origin: 'https://www.newport-pleasure.com', search });
const answer = (data, status = 200) => ({ status, data });

test('each failure code shows the live text', () => {
  assert.deepEqual(describeFailure('non-existing-user').paragraphs, ['Username does not exist.']);
  assert.deepEqual(describeFailure('incorrect-credentials').paragraphs, ['Username and password do not match.']);
  assert.deepEqual(
    describeFailure('credentials-mismatch').paragraphs,
    ['Username or password does not match our records. Please try again.'],
  );
  assert.deepEqual(describeFailure('validations-failed').paragraphs, ['Please fill out all the required fields.']);
});

test('a soft lock offers the password reset, a hard lock the phone number', () => {
  const soft = describeFailure('webaccess-softlocked');
  assert.equal(soft.reset, true);
  assert.match(soft.paragraphs[0], /Too many failed password attempts/);
  const hard = describeFailure('webaccess-hardlocked');
  assert.equal(hard.reset, undefined);
  assert.equal(hard.paragraphs[0], 'YOUR ACCOUNT HAS BEEN LOCKED.');
  assert.match(hard.paragraphs[1], /1-877-760-0778/);
});

test('unknown or missing codes get the generic text', () => {
  const generic = ['Something went wrong, please try again later.'];
  assert.deepEqual(describeFailure('unexpected-error').paragraphs, generic);
  assert.deepEqual(describeFailure('something-new').paragraphs, generic);
  assert.deepEqual(describeFailure(undefined).paragraphs, generic);
});

test('a refused sign-in is an error with its code', () => {
  const outcome = loginOutcome(answer({ failed: true, code: 'credentials-mismatch', redirectTo: '/' }), site());
  assert.deepEqual(outcome, { type: 'error', code: 'credentials-mismatch', dppStarted: false });
});

test('a technical failure is an error without a code', () => {
  const error = { type: 'error', dppStarted: false };
  assert.deepEqual(loginOutcome(answer(null, 500), site()), error);
  assert.deepEqual(loginOutcome(answer({ failed: false }, 401), site()), error);
  assert.deepEqual(loginOutcome(answer(null), site()), error);
});

test('a sign-in that needs a verification code is reported as such', () => {
  const data = {
    failed: false, mfa: true, mfaContact: 'x', mfaExample: 'y', redirectTo: '/secure.html',
  };
  const outcome = loginOutcome(answer(data), site());
  assert.deepEqual(outcome, {
    type: 'mfa', mfaContact: 'x', mfaExample: 'y', dppStarted: false,
  });
});

test('a successful sign-in goes to /secure, whatever page the middleware names', () => {
  assert.equal(loginOutcome(answer({ failed: false, redirectTo: '/rewards.html' }), site()).url, '/secure');
  assert.equal(loginOutcome(answer({ failed: false }), site()).url, '/secure');
});

test('the resource parameter wins over /secure', () => {
  const outcome = loginOutcome(answer({ failed: false, redirectTo: '/secure' }), site('?resource=/offers.html'));
  assert.equal(outcome.url, '/offers');
});

test('the redirect keeps the page parameters and drops the sign-in ones', () => {
  const url = redirectUrl('/secure?a=1#top', site('?utm_source=x&j_reason=bad&j_reason_code=y&resource=/z&regFlowToken=t'));
  assert.equal(url, '/secure?a=1&utm_source=x#top');
});

test('the redirect never leaves the site', () => {
  // eslint-disable-next-line no-script-url
  ['https://evil.example/', '//evil.example/x', 'javascript:alert(1)'].forEach((target) => {
    assert.equal(redirectUrl(target, site()), '/secure', target);
  });
  assert.equal(
    redirectUrl('https://www.newport-pleasure.com/offers.html', site()),
    '/offers',
  );
});

test('a DPP session start is passed on', () => {
  const started = (data) => loginOutcome(answer(data), site()).dppStarted;
  assert.equal(started({ failed: false, startedDppSession: true }), true);
  assert.equal(started({ failed: true, code: 'x', startedDppSession: true }), true);
  assert.equal(started({ failed: false, endedDppSession: true }), false);
});

test('a page address from the live site loses its .html', () => {
  assert.equal(redirectUrl('/secure/lounge.html', site()), '/secure/lounge');
  const outcome = loginOutcome(answer({ failed: false }), site('?resource=%2Fsecure%2Flounge.html'));
  assert.equal(outcome.url, '/secure/lounge');
});

test('the address after a sign-in carries no loginsuccess flag', () => {
  const urls = [
    redirectUrl('/secure', site()),
    redirectUrl('/secure/lounge.html', site('?a=1&resource=%2Fx')),
    loginOutcome(answer({ failed: false }), site('?resource=%2Fsecure%2Flounge')).url,
  ];
  urls.forEach((url) => assert.doesNotMatch(url, /loginsuccess/));
  assert.equal(urls[1], '/secure/lounge?a=1');
});
