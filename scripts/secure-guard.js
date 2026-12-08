/*
 * Guard of the secure pages (/secure and everything below it): a visitor who is not logged in
 * is sent to the login page, which brings them back to the same page after signing in
 * (the `resource` parameter, as on the live site).
 * This only decides what the browser shows: the pages themselves are public content.
 */

import { isLoggedIn } from './login-api.js';

const SECURE_PATH = '/secure';
const LOGIN_PAGE = '/';
// no edge function answers on the preview and origin hosts, so a login is not possible there
const UNGUARDED_HOSTS = /\.aem\.(page|live)$/;

/**
 * Whether the path is a secure page.
 * @param {string} pathname
 * @returns {boolean}
 */
export function isSecurePath(pathname) {
  return pathname === SECURE_PATH || pathname.startsWith(`${SECURE_PATH}/`);
}

/**
 * The login page address that returns to the given page after signing in.
 * @param {{pathname: string, search: string}} location
 * @returns {string}
 */
export function loginUrl({ pathname, search }) {
  return `${LOGIN_PAGE}?resource=${encodeURIComponent(`${pathname}${search}`)}`;
}

/**
 * Lets a logged in visitor through; sends anyone else to the login page. When the status
 * cannot be found out, the visitor is sent to log in as well.
 * @param {Location} [location]
 * @returns {Promise<boolean>} true when the page may be shown
 */
export default async function requireLogin(location = window.location) {
  if (!isSecurePath(location.pathname) || UNGUARDED_HOSTS.test(location.hostname)) return true;
  let loggedIn = false;
  try {
    loggedIn = await isLoggedIn();
  } catch (e) {
    // fail closed: the login page is where the visitor can recover
  }
  if (!loggedIn) location.replace(loginUrl(location));
  return loggedIn;
}
