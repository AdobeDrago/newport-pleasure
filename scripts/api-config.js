/*
 * The one place that names the middleware. Every call in the site goes through scripts/api.js,
 * which reads these values; nothing else holds a middleware address.
 *
 * Only the stage middleware is used for now. To switch to production, change the two addresses
 * below (production: https://api.newport-pleasure.com and https://api.raimktg.com).
 */

/** Base URL of the brandsite middleware (no trailing slash). */
export const API_ENDPOINT = 'https://api-stage.newport-pleasure.com';

/** Host that all brand sites share for single sign-on (used by session.js). */
export const SSO_ENDPOINT = 'https://api-stage.raimktg.com';

/** Sent as the `site-key` header with every call. */
export const SITE_KEY = 'newport';
