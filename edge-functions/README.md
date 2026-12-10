# Newport edge functions

AEM Edge Functions (Fastly Compute) that proxy the login and registration APIs for the Newport Pleasure site.

| Route | Purpose |
|---|---|
| `POST /login` | JSON body `{ j_username, j_password }` plus a `site-key` header. Proxies to the upstream login API. Of the cookies it sets, only the session cookie `aem-login-user` is passed on (one `Set-Cookie` per cookie, without `Domain`, 90 days unless the API sets an expiry). |
| `POST /login/status` | `site-key` header; the visitor's `aem-login-user` cookie is passed on to the API (the page cannot read it). Answers `{ status: "LOGGED_IN" \| "NOT_LOGGED_IN" }`. The identity token the API also returns is not passed on. |
| `GET /secure`, `GET /secure/*` | The secure pages. Only a visitor whose `aem-login-user` cookie the login API accepts gets the page, fetched from the site origin (`EDS_ORIGIN`) and never cached. Anyone else gets a 302 to `/?resource=<page>` (a 401 for images and data files). The content is not read from the origin before the check. |
| `POST /registration/login-page` | Query parameters `regEmail` and `regFirstName`. Checks whether a user already exists. |

All responses are `Cache-Control: no-store`. Any other method or path returns 404.

## Structure

```
edge-functions/
├── fastly.toml                 # Compute package and local server config
├── config/
│   ├── cdn.yaml                # CDN origin selectors (routes paths to the function)
│   └── edgeFunctions.yaml      # Function provisioning
├── src/
│   ├── index.js                # Route table and request dispatch
│   ├── modules/<feature>/
│   │   ├── index.js            # The feature's routes: [{ method, path, handler }]
│   │   ├── routes/             # Request parsing, validation errors, response shaping
│   │   └── services/           # Business rules and upstream API calls
│   ├── shared/                 # logging (with URL redaction) and common responses
│   └── config/api.config.js    # Upstream hosts (staging today; switch per release)
└── tests/                      # Mirrors src/
```

## Adding an endpoint

1. Upstream call and rules: `src/modules/<feature>/services/<name>.service.js`.
2. Request handling: `src/modules/<feature>/routes/<name>.routes.js`.
3. Register it in `src/modules/<feature>/index.js`, and import its `routes` in `src/index.js` if the feature is new.
4. Add an `originSelectors` rule for the path in `config/cdn.yaml`, or the CDN never sends traffic to the function.
5. Add tests under `tests/<feature>/`.

## Commands

Requires the Adobe CLI with the AEM plugin (`aio`).

```
npm install
npm test                                  # mocha
aio aem edge-functions build
aio aem edge-functions serve              # http://127.0.0.1:7676
aio aem edge-functions deploy newport-edge-function
aio aem edge-functions tail-logs newport-edge-function
```

Example call:

```
curl -i -X POST http://127.0.0.1:7676/login \
  -H 'Content-Type: application/json' -H 'site-key: newport' \
  -d '{"j_username":"user@example.com","j_password":"..."}'
```

Local runs call the real staging API. The log level comes from the `LOG_LEVEL` config store entry in `fastly.toml`.

On the local server only, calls from the AEM dev server (`http://localhost:3000`, `http://127.0.0.1:3000`) are allowed cross-origin, with credentials (`src/shared/cors`). Deployed, the blocks call the function same-origin and no CORS headers are sent.
