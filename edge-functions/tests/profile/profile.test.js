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
import { buildUpstream, findCall, CALLS } from '../../src/modules/profile/services/profile.service.js';
import { routes } from '../../src/modules/profile/index.js';

describe('findCall', function () {
    it('finds a call by its path, ignoring case', function () {
        assert.equal(findCall('/profile/info').upstream, '/profile/profile-info');
        assert.equal(findCall('/Profile/MFA/Verify').upstream, '/profile/mfa-verify');
    });
    it('does not find a path that is not listed', function () {
        assert.equal(findCall('/profile/profile-update'), undefined);
        assert.equal(findCall('/profile/info/extra'), undefined);
    });
});

describe('buildUpstream', function () {
    it('moves an allowed param into the query string, encoded', function () {
        const { url } = buildUpstream(findCall('/profile/mfa/verify'), { code: 'AB 12&x' });
        assert.equal(url.pathname, '/profile/mfa-verify');
        assert.equal(url.searchParams.get('code'), 'AB 12&x');
    });
    it('drops params the call does not allow', function () {
        const { url } = buildUpstream(findCall('/profile/mfa/start'), { code: '1', other: '2' });
        assert.equal(url.search, '');
    });
    it('does not send an absent param', function () {
        const { url } = buildUpstream(findCall('/profile/mfa/verify'), {});
        assert.equal(url.search, '');
    });
    it('rejects a param that is not a short string', function () {
        assert.deepEqual(buildUpstream(findCall('/profile/mfa/verify'), { code: 12 }), { error: 'Invalid code' });
        assert.deepEqual(
            buildUpstream(findCall('/profile/avatar'), { resourcePath: 'x'.repeat(513) }),
            { error: 'Invalid resourcePath' },
        );
    });
    it('treats a missing or non-object body as no input', function () {
        assert.equal(buildUpstream(findCall('/profile/info'), null).url.search, '');
        assert.equal(buildUpstream(findCall('/profile/info'), 'text').url.search, '');
    });
});

describe('profile routes', function () {
    it('has a POST route for every call', function () {
        assert.deepEqual(routes.map((r) => r.path), Object.keys(CALLS));
        assert.ok(routes.every((r) => r.method === 'POST'));
    });
});
