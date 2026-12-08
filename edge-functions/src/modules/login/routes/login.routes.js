/// <reference types="@fastly/js-compute" />

import * as response from "../../../shared/response/response.js";
import { login, validateLoginInput } from "../services/login.service.js";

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

  const headers = {
    "Content-Type": upstream.headers.get("Content-Type") || "application/json",
    "Cache-Control": "no-store",
  };
  const setCookie = upstream.headers.get("Set-Cookie");
  if (setCookie) {
    headers["Set-Cookie"] = setCookie;
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

export { loginRoute };
