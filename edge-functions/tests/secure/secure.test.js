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
import { isPage, loginRedirectUrl } from '../../src/modules/secure/services/secure.service.js';

describe('isPage', function () {
    it('treats paths without an extension and .html paths as pages', function () {
        ['/secure', '/secure/lounge', '/secure/', '/secure/lounge.html', '/secure/a.plain.html'].forEach((path) => {
            assert.equal(isPage(path), true, path);
        });
    });
    it('treats images and data files as other files', function () {
        ['/secure/media_1.png', '/secure/data.json', '/secure/file.pdf', '/secure/x.JPG'].forEach((path) => {
            assert.equal(isPage(path), false, path);
        });
    });
});

describe('loginRedirectUrl', function () {
    it('names the page to come back to', function () {
        assert.equal(
            loginRedirectUrl({ pathname: '/secure/lounge', search: '' }),
            '/?resource=%2Fsecure%2Flounge',
        );
    });
    it('keeps the query string, encoded', function () {
        assert.equal(
            loginRedirectUrl({ pathname: '/secure', search: '?tab=2&x=a b' }),
            '/?resource=%2Fsecure%3Ftab%3D2%26x%3Da%20b',
        );
    });
});
