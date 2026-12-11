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

import { env } from "fastly:env";
import * as response from "./shared/response/response.js";
import { localCorsHeaders } from "./shared/cors/cors.js";
import { log } from "./shared/logging/log.js";
import { routes as loginRoutes } from "./modules/login/index.js";
import { routes as registrationRoutes } from "./modules/registration/index.js";
import { routes as profileRoutes } from "./modules/profile/index.js";
import { routes as secureRoutes } from "./modules/secure/index.js";
import { findRoute } from "./shared/routing/routes.js";

// Every path listed here also needs an originSelectors rule in config/cdn.yaml.
const routes = [
  ...loginRoutes,
  ...registrationRoutes,
  ...profileRoutes,
  ...secureRoutes,
];

addEventListener("fetch", (event) => event.respondWith(handleRequest(event)));

// The Fastly local server reports "localhost"; CORS is only ever opened up there.
const isLocalServer = () => env("FASTLY_HOSTNAME") === "localhost";

async function handleRequest(event) {
  const req = event.request;
  const route = findRoute(routes, req.method, new URL(req.url).pathname);
  const cors = isLocalServer() ? localCorsHeaders(req.headers.get("Origin")) : null;

  if (cors && req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  let finalResponse;

  try {
    finalResponse = route ? await route.handler(req, event.client) : response.notFound();
  } catch (err) {
    console.log(err);
    finalResponse = response.error();
  }

  if (cors) {
    Object.entries(cors).forEach(([name, value]) => finalResponse.headers.set(name, value));
  }

  // Log the request and response
  log(req, finalResponse);

  return finalResponse;
}

