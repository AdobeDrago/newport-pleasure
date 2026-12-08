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

import * as response from "../../../shared/response/response.js";
import { readCookie } from "../../../shared/cookies/cookies.js";
import {
  fetchContent,
  isLoggedIn,
  isPage,
  loginRedirectUrl,
} from "../services/secure.service.js";

// Serves a secure page only to a logged in visitor. Anyone else never receives the content:
// pages answer with a redirect to the login page, other files with a 401.
async function secureRoute(req) {
  const url = new URL(req.url);
  const identity = readCookie(req.headers.get("Cookie"), "aem-login-user");

  if (!(await isLoggedIn(identity))) {
    if (!isPage(url.pathname)) {
      return response.json(401, { error: "Login required" });
    }
    return new Response(null, {
      status: 302,
      headers: { Location: loginRedirectUrl(url), "Cache-Control": "no-store" },
    });
  }

  const upstream = await fetchContent(url, req.method, req.headers.get("Accept"));
  // The page depends on who asks: it must never be cached or stored for anyone else.
  const headers = new Headers({
    "Content-Type": upstream.headers.get("Content-Type") || "text/html; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex",
  });
  return new Response(upstream.body, { status: upstream.status, headers });
}

export { secureRoute };
