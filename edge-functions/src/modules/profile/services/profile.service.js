/// <reference types="@fastly/js-compute" />

import { API_BASE, AEM_ORIGIN as UPSTREAM_ORIGIN } from "../../../config/api.config.js";

// What the browser may ask for. Each entry is one middleware call; the browser never names an
// upstream path itself. `params` are the only values taken from the request body, and they are
// moved into the query string of the outbound request (the middleware reads them there), so
// they never appear in the edge request URL.
const CALLS = {
  "/profile/info": { upstream: "/profile/profile-info", method: "GET" },
  "/profile/text-subscription": { upstream: "/profile/text-subscription", method: "GET" },
  "/profile/communication-prefs": { upstream: "/profile/communication-prefs", method: "GET" },
  "/profile/tobacco-preferences": { upstream: "/profile/tobacco-preferences", method: "GET" },
  "/profile/mfa/status": { upstream: "/profile/mfa-enabled", method: "POST" },
  "/profile/mfa/start": { upstream: "/profile/mfa-start", method: "POST" },
  "/profile/mfa/verify": { upstream: "/profile/mfa-verify", method: "POST", params: ["code"] },
  "/profile/mfa/resend": { upstream: "/profile/mfa-resend-code", method: "POST" },
  // lower environments only: the middleware answers with the code instead of sending it
  "/profile/mfa/test-code": { upstream: "/profile/mfa-tester-show-code", method: "POST" },
  "/profile/avatar": { upstream: "/ugc/set-avatar", method: "POST", params: ["resourcePath"] },
};

const MAX_VALUE_LENGTH = 512;

// The call for a path of ours, or undefined.
function findCall(pathname) {
  return CALLS[pathname.toLowerCase()];
}

// The outbound URL of a call: the allowed params of the input, as query parameters. A param that
// is not a short string is an error (returned as a message); unknown params are dropped.
function buildUpstream(call, input) {
  const url = new URL(`${API_BASE}${call.upstream}`);
  const given = input && typeof input === "object" ? input : {};
  const bad = [];
  (call.params || []).forEach((name) => {
    const value = given[name];
    if (value === undefined || value === null) {
      return;
    }
    if (typeof value !== "string" || value.length > MAX_VALUE_LENGTH) {
      bad.push(name);
      return;
    }
    url.searchParams.set(name, value);
  });
  return bad.length ? { error: `Invalid ${bad.join(", ")}` } : { url };
}

// The identity cookie is HttpOnly, so the browser cannot send it as a header: the edge function
// passes on that one cookie from the request. The middleware also rejects (401) any call whose
// Origin/Referer is not the AEM site, so those are set here.
function callMiddleware(call, url, siteKey, identity) {
  return fetch(
    new Request(url, {
      method: call.method,
      headers: {
        "site-key": siteKey,
        Accept: "application/json",
        Cookie: `aem-login-user=${identity}`,
        Origin: UPSTREAM_ORIGIN,
        Referer: UPSTREAM_ORIGIN,
      },
    })
  );
}

export { buildUpstream, callMiddleware, findCall, CALLS };
