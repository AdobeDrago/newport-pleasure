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

import {
  REGISTRATION_URL as UPSTREAM,
  SITE_KEY as UPSTREAM_SITE_KEY,
  AEM_ORIGIN as UPSTREAM_ORIGIN,
} from "../../../config/api.config.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Returns an error message when the input is invalid, or null when it is valid.
// Values are not echoed back in error messages because they are personal data.
function validateRegistrationInput(regEmail, regFirstName) {
  if (typeof regEmail !== "string" || !EMAIL_PATTERN.test(regEmail)) {
    return "regEmail must be a valid email address";
  }
  if (typeof regFirstName !== "string" || regFirstName.length === 0) {
    return "regFirstName is required";
  }
  return null;
}

// Checks whether a user already exists via the upstream POST endpoint.
function checkExistingUser(regEmail, regFirstName) {
  const upstreamUrl = new URL(UPSTREAM);
  upstreamUrl.searchParams.set("regEmail", regEmail);
  upstreamUrl.searchParams.set("regFirstName", regFirstName);

  return fetch(
    new Request(upstreamUrl, {
      method: "POST",
      headers: {
        Accept: "*/*",
        "site-key": UPSTREAM_SITE_KEY,
        Origin: UPSTREAM_ORIGIN,
        Referer: UPSTREAM_ORIGIN,
      },
    })
  );
}

export { checkExistingUser, validateRegistrationInput };
