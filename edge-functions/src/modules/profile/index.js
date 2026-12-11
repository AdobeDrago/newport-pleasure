import { profileRoute } from "./routes/profile.routes.js";
import { CALLS } from "./services/profile.service.js";

// Every call is a POST (like /login/status), so the body can carry the values.
export const routes = Object.keys(CALLS).map((path) => ({
  method: "POST",
  path,
  handler: profileRoute,
}));
