// Single place to change upstream hosts when moving from staging to production.
// Edge Functions have no build-time env, so switch these values per release.
export const API_BASE = "https://api-stage.raimktg.com";
export const AEM_ORIGIN = "https://aem-stage.newport-pleasure.com/";
export const SITE_KEY = "camel";
export const LOGIN_URL = `${API_BASE}/login/soa-login`;
export const LOGIN_STATUS_URL = `${API_BASE}/login/status/v2`;
export const REGISTRATION_URL = `${API_BASE}/registration/login-page`;
