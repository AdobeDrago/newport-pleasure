// Single place to change upstream hosts when moving from staging to production.
// Edge Functions have no build-time env, so switch these values per release.
export const API_BASE = "https://api-stage.raimktg.com";
export const AEM_ORIGIN = "https://aem-stage.newport-pleasure.com/";
export const SITE_KEY = "camel";
export const LOGIN_URL = `${API_BASE}/login/soa-login`;
export const LOGIN_STATUS_URL = `${API_BASE}/login/status/v2`;
export const REGISTRATION_URL = `${API_BASE}/registration/login-page`;

// Where the pages of the site are served from. The secure pages are fetched from here once the
// visitor is known to be logged in. Switch to the .aem.live origin per release, like the hosts above.
export const EDS_ORIGIN = "https://main--newport-pleasure--adobedrago.aem.page";
// The site-key of this site, for the calls the function makes by itself (the login calls get it
// from the browser).
export const SECURE_SITE_KEY = "newport";
