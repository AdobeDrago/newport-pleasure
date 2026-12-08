import { registrationLoginPageRoute } from "./routes/registration.routes.js";

export const routes = [
  { method: "POST", path: "/registration/login-page", handler: registrationLoginPageRoute },
];
