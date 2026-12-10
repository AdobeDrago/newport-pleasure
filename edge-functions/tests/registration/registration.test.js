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
import { validateRegistrationInput } from '../../src/modules/registration/services/registration.service.js';
import { redactUrl } from '../../src/shared/logging/redact.js';

describe('validateRegistrationInput', function () {
    it('accepts a valid email and first name', function () {
        const error = validateRegistrationInput('srinivas.muvvala@gmail.com', 'Srinivas');
        assert.equal(error, null);
    });
    it('rejects a missing regEmail', function () {
        const error = validateRegistrationInput(null, 'Srinivas');
        assert.equal(error, 'regEmail must be a valid email address');
    });
    it('rejects a regEmail without @', function () {
        const error = validateRegistrationInput('srinivas.gmail.com', 'Srinivas');
        assert.equal(error, 'regEmail must be a valid email address');
    });
    it('rejects a regEmail with spaces', function () {
        const error = validateRegistrationInput('srinivas m@gmail.com', 'Srinivas');
        assert.equal(error, 'regEmail must be a valid email address');
    });
    it('rejects a missing regFirstName', function () {
        const error = validateRegistrationInput('srinivas.muvvala@gmail.com', null);
        assert.equal(error, 'regFirstName is required');
    });
    it('rejects an empty regFirstName', function () {
        const error = validateRegistrationInput('srinivas.muvvala@gmail.com', '');
        assert.equal(error, 'regFirstName is required');
    });
});

describe('redactUrl', function () {
    it('redacts regEmail and regFirstName values', function () {
        const url = redactUrl('https://edge.example/registration/login-page?regEmail=a%40b.com&regFirstName=Srinivas');
        assert.equal(url, 'https://edge.example/registration/login-page?regEmail=REDACTED&regFirstName=REDACTED');
    });
    it('redacts j_username and j_password values', function () {
        const url = redactUrl('https://edge.example/login?j_username=user&j_password=secret');
        assert.equal(url, 'https://edge.example/login?j_username=REDACTED&j_password=REDACTED');
    });
    it('returns a URL with no query string unchanged', function () {
        const url = redactUrl('https://edge.example/login');
        assert.equal(url, 'https://edge.example/login');
    });
});
