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
import { localCorsHeaders } from '../../src/shared/cors/cors.js';

describe('localCorsHeaders', function () {
    it('allows the local AEM dev server with credentials', function () {
        const headers = localCorsHeaders('http://localhost:3000');
        assert.equal(headers['Access-Control-Allow-Origin'], 'http://localhost:3000');
        assert.equal(headers['Access-Control-Allow-Credentials'], 'true');
        assert.match(headers['Access-Control-Allow-Headers'], /site-key/);
    });
    it('allows 127.0.0.1 as well', function () {
        const headers = localCorsHeaders('http://127.0.0.1:3000');
        assert.equal(headers['Access-Control-Allow-Origin'], 'http://127.0.0.1:3000');
    });
    it('gives nothing to any other origin', function () {
        assert.equal(localCorsHeaders('https://www.newport-pleasure.com'), null);
        assert.equal(localCorsHeaders('http://localhost:3001'), null);
        assert.equal(localCorsHeaders(null), null);
    });
});
