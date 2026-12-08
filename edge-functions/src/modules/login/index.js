import { loginRoute } from "./routes/login.routes.js";

export const routes = [
  { method: "POST", path: "/login", handler: loginRoute },
];
