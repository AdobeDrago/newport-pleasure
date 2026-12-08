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

// A route path matches the request path exactly, or, when it ends in "/*", everything below it.
// Matching ignores case, so "/Secure/lounge" cannot get around a rule for "/secure/*".
function matches(routePath, pathname) {
  const route = routePath.toLowerCase();
  const path = pathname.toLowerCase();
  return route.endsWith("/*") ? path.startsWith(route.slice(0, -1)) : route === path;
}

function findRoute(routeTable, method, pathname) {
  return routeTable.find((route) => route.method === method && matches(route.path, pathname));
}

export { findRoute };
