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

/// <reference types="@fastly/js-compute" />

import { LOGIN_URL as UPSTREAM, AEM_ORIGIN as UPSTREAM_ORIGIN } from "../../../config/api.config.js";

const SITE_KEYS = new Set([
  "camel",
  "camel-snus",
  "cougar",
  "grizzly",
  "grizzlymo",
  "kodiak",
  "levi-garrett",
  "lucky-strike",
  "myglo",
  "nas",
  "newport",
  "pallmall",
  "sensa",
  "velo",
  "vuse",
  "vuse-connect",
]);

// Returns an error message when the input is invalid, or null when it is valid.
// The password is never echoed back in error messages.
function validateLoginInput(siteKey, input) {
  if (!SITE_KEYS.has(siteKey)) {
    return "Missing or unknown site-key";
  }
  if (typeof input?.j_username !== "string" || input.j_username.length === 0) {
    return "j_username is required";
  }
  if (typeof input?.j_password !== "string" || input.j_password.length === 0) {
    return "j_password is required";
  }
  return null;
}

// The upstream API requires credentials in the query string, so they are moved there
// only for the outbound request and never appear in the edge request URL.
// It also rejects (401) any call whose Origin/Referer is not the AEM site.
function login(siteKey, { j_username, j_password }) {
  const upstreamUrl = new URL(UPSTREAM);
  upstreamUrl.searchParams.set("j_username", j_username);
  upstreamUrl.searchParams.set("j_password", j_password);

  return fetch(
    new Request(upstreamUrl, {
      method: "POST",
      headers: {
        "site-key": siteKey,
        Accept: "application/json",
        Origin: UPSTREAM_ORIGIN,
        Referer: UPSTREAM_ORIGIN,
      },
    })
  );
}

export { login, validateLoginInput };
