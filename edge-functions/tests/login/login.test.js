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
import { validateLoginInput } from '../../src/modules/login/services/login.service.js';

describe('validateLoginInput', function () {
    it('accepts a known site-key with credentials', function () {
        const error = validateLoginInput('newport', { j_username: 'user', j_password: 'pass' });
        assert.equal(error, null);
    });
    it('rejects a missing site-key', function () {
        const error = validateLoginInput(null, { j_username: 'user', j_password: 'pass' });
        assert.equal(error, 'Missing or unknown site-key');
    });
    it('rejects an unknown site-key', function () {
        const error = validateLoginInput('unknown-brand', { j_username: 'user', j_password: 'pass' });
        assert.equal(error, 'Missing or unknown site-key');
    });
    it('rejects a missing j_username', function () {
        const error = validateLoginInput('newport', { j_password: 'pass' });
        assert.equal(error, 'j_username is required');
    });
    it('rejects an empty j_username', function () {
        const error = validateLoginInput('newport', { j_username: '', j_password: 'pass' });
        assert.equal(error, 'j_username is required');
    });
    it('rejects a missing j_password', function () {
        const error = validateLoginInput('newport', { j_username: 'user' });
        assert.equal(error, 'j_password is required');
    });
    it('rejects an empty j_password', function () {
        const error = validateLoginInput('newport', { j_username: 'user', j_password: '' });
        assert.equal(error, 'j_password is required');
    });
    it('rejects a null body', function () {
        const error = validateLoginInput('newport', null);
        assert.equal(error, 'j_username is required');
    });
});
