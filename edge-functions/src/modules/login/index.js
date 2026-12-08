import { loginRoute, loginStatusRoute } from "./routes/login.routes.js";

export const routes = [
  { method: "POST", path: "/login", handler: loginRoute },
  { method: "POST", path: "/login/status", handler: loginStatusRoute },
];
