/*
Copyright 2025 Adobe. All rights reserved.
This file is licensed to you under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License. You may obtain a copy
of the License at http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under
the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
OF ANY KIND, either express or implied. See the License for the specific language
governing permissions and limitations under the License.
*/

import assert from 'assert';
import { readCookie, sessionCookies, toSiteCookie } from '../../src/shared/cookies/cookies.js';

const headersWith = (...cookies) => {
    const headers = new Headers();
    cookies.forEach((cookie) => headers.append('Set-Cookie', cookie));
    return headers;
};

describe('sessionCookies', function () {
    it('passes on the login cookie as its own line and nothing else', function () {
        const lines = sessionCookies(headersWith(
            'AWSALB=x; Expires=Tue, 15 Dec 2026 06:25:03 GMT; Path=/',
            'aem-login-user=tok; Max-Age=7776000; Path=/; HttpOnly; Secure; SameSite=Lax',
            'incap_ses_1_2=y; path=/; Domain=.raimktg.com',
        ));
        assert.equal(lines.length, 1);
        assert.match(lines[0], /^aem-login-user=tok;/);
    });
    it('matches the cookie name without regard to case', function () {
        assert.equal(sessionCookies(headersWith('AEM-Login-User=tok; Path=/')).length, 1);
    });
    it('gives nothing when the answer sets no session cookie', function () {
        assert.deepEqual(sessionCookies(headersWith('AWSALB=x; Path=/')), []);
        assert.deepEqual(sessionCookies(new Headers()), []);
    });
});

describe('toSiteCookie', function () {
    it('drops the Domain attribute so the cookie belongs to the site', function () {
        const cookie = toSiteCookie('aem-login-user=tok; Domain=.raimktg.com; Path=/; Max-Age=60; HttpOnly; Secure; SameSite=Lax');
        assert.doesNotMatch(cookie, /domain/i);
    });
    it('keeps an expiry the middleware sets', function () {
        const maxAge = toSiteCookie('aem-login-user=tok; Max-Age=60; Path=/');
        assert.match(maxAge, /Max-Age=60/);
        assert.doesNotMatch(maxAge, /7776000/);
        const expires = toSiteCookie('aem-login-user=tok; Expires=Tue, 15 Dec 2026 06:25:03 GMT; Path=/');
        assert.match(expires, /Expires=Tue, 15 Dec 2026 06:25:03 GMT/);
        assert.doesNotMatch(expires, /Max-Age/);
    });
    it('makes the cookie last 90 days when the middleware sets no expiry', function () {
        assert.match(toSiteCookie('aem-login-user=tok'), /Max-Age=7776000/);
    });
    it('adds the attributes an identity cookie needs when they are missing', function () {
        const cookie = toSiteCookie('aem-login-user=tok');
        ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax'].forEach((attribute) => {
            assert.ok(cookie.includes(attribute), attribute);
        });
    });
    it('does not repeat an attribute the middleware already sets', function () {
        const cookie = toSiteCookie('aem-login-user=tok; Path=/app; HttpOnly; Secure; SameSite=Strict; Max-Age=60');
        assert.equal(cookie, 'aem-login-user=tok; Path=/app; HttpOnly; Secure; SameSite=Strict; Max-Age=60');
    });
});

describe('readCookie', function () {
    it('finds a cookie among others', function () {
        const header = 'a=1; aem-login-user=tok-en=; b=2';
        assert.equal(readCookie(header, 'aem-login-user'), 'tok-en=');
    });
    it('does not match a cookie whose name only ends the same way', function () {
        assert.equal(readCookie('x-aem-login-user=nope', 'aem-login-user'), null);
    });
    it('gives null when the cookie or the header is missing', function () {
        assert.equal(readCookie('a=1', 'aem-login-user'), null);
        assert.equal(readCookie(null, 'aem-login-user'), null);
        assert.equal(readCookie('', 'aem-login-user'), null);
    });
});
