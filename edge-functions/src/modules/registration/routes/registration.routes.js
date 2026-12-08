/// <reference types="@fastly/js-compute" />

import * as response from "../../../shared/response/response.js";
import { checkExistingUser, validateRegistrationInput } from "../services/registration.service.js";

// Both values arrive as query parameters. Responses depend on the person, so they are
// never cached or stored by the CDN.
async function registrationLoginPageRoute(req) {
  const url = new URL(req.url);
  const regEmail = url.searchParams.get("regEmail");
  const regFirstName = url.searchParams.get("regFirstName");

  const error = validateRegistrationInput(regEmail, regFirstName);
  if (error) {
    return response.json(400, { error });
  }

  const upstream = await checkExistingUser(regEmail, regFirstName);

  const headers = { "Cache-Control": "no-store" };
  const contentType = upstream.headers.get("Content-Type");
  if (contentType) {
    headers["Content-Type"] = contentType;
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

export { registrationLoginPageRoute };
