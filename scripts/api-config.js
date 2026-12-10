/*
 * The one place that names the middleware. Every call in the site goes through scripts/api.js,
 * which reads these values; nothing else holds a middleware address.
 *
 * Only the stage middleware is used for now. To switch to production, change the two addresses
 * below (production: https://api.newport-pleasure.com and https://api.raimktg.com; the identity
 * host above moves the same way).
 */

/** Base URL of the brandsite middleware (no trailing slash). */
export const API_ENDPOINT = 'https://api-stage.newport-pleasure.com';

/** Host that all brand sites share for single sign-on (used by session.js). */
export const SSO_ENDPOINT = 'https://api-stage.raimktg.com';

/**
 * Host of the rewards service that answers to the member's token (`identity-key` header) instead
 * of the session cookie. Used through identityGet() in api.js.
 */
export const IDENTITY_ENDPOINT = 'https://api-stage.raimktg.com';

/** Cookie that holds the member's token, set at login. It is sent as the `identity-key` header. */
export const IDENTITY_COOKIE = 'aem-user-login';

/** Sent as the `site-key` header with every call. */
export const SITE_KEY = 'newport';
