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
import { findRoute } from '../../src/shared/routing/routes.js';

const handler = () => {};
const table = [
    { method: 'POST', path: '/login', handler },
    { method: 'GET', path: '/secure', handler: 'page' },
    { method: 'GET', path: '/secure/*', handler: 'below' },
];

describe('findRoute', function () {
    it('matches an exact path and the method', function () {
        assert.equal(findRoute(table, 'POST', '/login').path, '/login');
        assert.equal(findRoute(table, 'GET', '/login'), undefined);
    });
    it('matches everything below a path that ends in /*', function () {
        assert.equal(findRoute(table, 'GET', '/secure/lounge').handler, 'below');
        assert.equal(findRoute(table, 'GET', '/secure/a/b.plain.html').handler, 'below');
        assert.equal(findRoute(table, 'GET', '/secure/').handler, 'below');
    });
    it('does not let /* match the path itself, or a path that only starts the same', function () {
        assert.equal(findRoute(table, 'GET', '/secure').handler, 'page');
        assert.equal(findRoute(table, 'GET', '/secured'), undefined);
        assert.equal(findRoute(table, 'GET', '/secure-ish/x'), undefined);
    });
    it('ignores case, so a different spelling cannot get around a rule', function () {
        assert.equal(findRoute(table, 'GET', '/Secure/Lounge').handler, 'below');
        assert.equal(findRoute(table, 'GET', '/SECURE').handler, 'page');
    });
});
