/// <reference types="@fastly/js-compute" />

import * as response from "../../../shared/response/response.js";
import { readCookie } from "../../../shared/cookies/cookies.js";
import { validateSiteKey } from "../../login/services/login.service.js";
import { buildUpstream, callMiddleware, findCall } from "../services/profile.service.js";

// One route for every profile call (see CALLS in the service). The visitor must carry the session
// cookie; the answer of the middleware is passed on as it is, with its status, so the page can
// read the failure codes (a refused code, a locked account) itself. Nothing is cached.
async function profileRoute(req) {
  const call = findCall(new URL(req.url).pathname);
  if (!call) {
    return response.notFound();
  }

  const siteKey = req.headers.get("site-key");
  const siteKeyError = validateSiteKey(siteKey);
  if (siteKeyError) {
    return response.json(400, { error: siteKeyError });
  }

  const identity = readCookie(req.headers.get("Cookie"), "aem-login-user");
  if (!identity) {
    return response.json(401, { error: "Not logged in" });
  }

  let input = {};
  try {
    const text = await req.text();
    input = text ? JSON.parse(text) : {};
  } catch {
    return response.json(400, { error: "Request body must be valid JSON" });
  }

  const upstream = buildUpstream(call, input);
  if (upstream.error) {
    return response.json(400, { error: upstream.error });
  }

  const answer = await callMiddleware(call, upstream.url, siteKey, identity);
  return new Response(answer.body, {
    status: answer.status,
    headers: {
      "Content-Type": answer.headers.get("Content-Type") || "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export { profileRoute };
