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

// On the site the blocks call the function same-origin, so no CORS headers are needed.
// Only the local AEM dev server (`aem up`) calls it from another origin.
const LOCAL_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"];

// Headers that let the local dev server call the function, or null for any other origin.
// Credentials are allowed because the login answer sets cookies.
function localCorsHeaders(origin) {
  if (!LOCAL_ORIGINS.includes(origin)) {
    return null;
  }
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, site-key",
    Vary: "Origin",
  };
}

export { localCorsHeaders };
