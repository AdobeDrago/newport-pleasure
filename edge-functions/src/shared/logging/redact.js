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

// Query parameters whose values are credentials or personal data and must not be logged.
const SENSITIVE_PARAMS = ["j_username", "j_password", "regEmail", "regFirstName"];

// Returns the URL with sensitive query parameter values replaced by "REDACTED".
function redactUrl(rawUrl) {
  const url = new URL(rawUrl);
  for (const name of SENSITIVE_PARAMS) {
    if (url.searchParams.has(name)) {
      url.searchParams.set(name, "REDACTED");
    }
  }
  return url.toString();
}

export { redactUrl };
