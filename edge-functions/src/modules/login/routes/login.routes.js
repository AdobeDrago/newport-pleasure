/// <reference types="@fastly/js-compute" />

import * as response from "../../../shared/response/response.js";
import { readCookie, sessionCookies } from "../../../shared/cookies/cookies.js";
import {
  login,
  loginStatus,
  shapeStatus,
  validateLoginInput,
  validateSiteKey,
} from "../services/login.service.js";

// Accepts credentials in a JSON body so they never appear in the edge request URL
// (and therefore never in the access logs).
async function loginRoute(req) {
  let input;
  try {
    input = await req.json();
  } catch {
    return response.json(400, { error: "Request body must be valid JSON" });
  }

  const siteKey = req.headers.get("site-key");
  const error = validateLoginInput(siteKey, input);
  if (error) {
    return response.json(400, { error });
  }

  const upstream = await login(siteKey, input);

  const headers = new Headers({
    "Content-Type": upstream.headers.get("Content-Type") || "application/json",
    "Cache-Control": "no-store",
  });
  // one Set-Cookie header per cookie: the session cookie (aem-login-user) must reach the browser
  sessionCookies(upstream.headers).forEach((cookie) => headers.append("Set-Cookie", cookie));
  return new Response(upstream.body, { status: upstream.status, headers });
}

// Tells the page whether the visitor is logged in, from the session cookie of the request.
async function loginStatusRoute(req) {
  const siteKey = req.headers.get("site-key");
  const error = validateSiteKey(siteKey);
  if (error) {
    return response.json(400, { error });
  }

  const identity = readCookie(req.headers.get("Cookie"), "aem-login-user");
  const upstream = await loginStatus(siteKey, identity);

  let body = null;
  try {
    body = await upstream.json();
  } catch {
    // an unreadable answer is reported as unavailable below
  }
  const shaped = shapeStatus(upstream.status, body);
  if (!shaped) {
    return response.json(502, { error: "Login status is unavailable" });
  }
  return response.json(200, shaped);
}

export { loginRoute, loginStatusRoute };
