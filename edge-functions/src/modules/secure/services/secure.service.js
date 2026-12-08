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

import { EDS_ORIGIN, SECURE_SITE_KEY } from "../../../config/api.config.js";
import { loginStatus, shapeStatus } from "../../login/services/login.service.js";

// A page gets a redirect to the login page; anything else (images, data files) gets a 401.
function isPage(pathname) {
  return !/\.[a-z0-9]+$/i.test(pathname) || /\.html$/i.test(pathname);
}

// The login page, which brings the visitor back to this page after signing in.
function loginRedirectUrl({ pathname, search }) {
  return `/?resource=${encodeURIComponent(`${pathname}${search}`)}`;
}

// Whether the identity cookie belongs to a logged in visitor. When that cannot be found out the
// answer is no: a visitor is only let in when the login API says so.
async function isLoggedIn(identity) {
  if (!identity) {
    return false;
  }
  try {
    const upstream = await loginStatus(SECURE_SITE_KEY, identity);
    let body = null;
    try {
      body = await upstream.json();
    } catch {
      // an unreadable answer counts as not logged in
    }
    return shapeStatus(upstream.status, body)?.status === "LOGGED_IN";
  } catch {
    return false;
  }
}

// The page itself, from the site's origin. The visitor's cookies are not passed on.
function fetchContent({ pathname, search }, method, accept) {
  const headers = accept ? { Accept: accept } : {};
  return fetch(new Request(`${EDS_ORIGIN}${pathname}${search}`, { method, headers }));
}

export { fetchContent, isLoggedIn, isPage, loginRedirectUrl };
