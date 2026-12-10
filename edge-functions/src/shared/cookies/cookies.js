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

// Cookies of the middleware's answer that belong to the visitor's session on the site.
// The middleware also sets load balancer and bot protection cookies for its own host; those
// must not land on the site's domain.
const SESSION_COOKIES = ["aem-login-user"];
const NINETY_DAYS = 90 * 24 * 60 * 60;

// Makes a cookie of the middleware's host valid for the site: the Domain attribute goes (the
// browser then keeps it for the site's own host), and a missing attribute that matters for an
// identity cookie is added. An expiry the middleware sets is kept; without one the cookie lasts
// 90 days, as on the live site.
function toSiteCookie(setCookie) {
  const [pair, ...attributes] = setCookie.split(";").map((part) => part.trim()).filter(Boolean);
  const kept = attributes.filter((attribute) => !/^domain=/i.test(attribute));
  const has = (pattern) => kept.some((attribute) => pattern.test(attribute));
  if (!has(/^path=/i)) kept.push("Path=/");
  if (!has(/^(max-age|expires)=/i)) kept.push(`Max-Age=${NINETY_DAYS}`);
  if (!has(/^httponly$/i)) kept.push("HttpOnly");
  if (!has(/^secure$/i)) kept.push("Secure");
  if (!has(/^samesite=/i)) kept.push("SameSite=Lax");
  return [pair, ...kept].join("; ");
}

// The Set-Cookie lines to send to the browser, one per cookie. Headers.get("Set-Cookie") would
// join them into a single line that browsers cannot read.
function sessionCookies(upstreamHeaders) {
  return upstreamHeaders
    .getSetCookie()
    .filter((setCookie) => SESSION_COOKIES.includes(setCookie.split("=")[0].trim().toLowerCase()))
    .map(toSiteCookie);
}

// The value of one cookie in a request's Cookie header, or null when it is not there.
function readCookie(cookieHeader, name) {
  const pair = (cookieHeader || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return pair ? pair.slice(name.length + 1) : null;
}

export { sessionCookies, toSiteCookie, readCookie };
