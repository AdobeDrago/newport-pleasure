/*
 * Rewards gate: the rewards pages (/secure/rewards/...) are for Rewards members. A signed-in
 * visitor who has not enrolled is sent to the sign-up page, with the page they asked for as
 * `?return=`, so rewards-enroll can take them straight back once they are a member.
 *
 * scripts.js loads this only on rewards pages. Page metadata `rewards-gate: off` opens a page to
 * everyone. When membership cannot be read (the rewards service is down), the page stays open
 * and its blocks show their own error messages instead of a sign-up the visitor may not need.
 */

import { getMetadata } from './aem.js';
import { membership, returnPath, ENROLL_PAGE } from './rewards-api.js';

// local previews serve pages under /content
const PREFIX = /^\/content(?=\/)/;

/** Whether this page is one of the gated rewards pages. */
export function isGatedPage(pathname = window.location.pathname) {
  const path = pathname.replace(PREFIX, '').replace(/\.html$/, '');
  return /^\/secure\/rewards(\/|$)/.test(path)
    && (getMetadata('rewards-gate') || '').trim().toLowerCase() !== 'off';
}

/** Sends a visitor who is not a member yet to the sign-up page. */
export default async function gateRewardsPage() {
  if (!isGatedPage()) return;
  let state;
  try {
    state = await membership();
  } catch (e) {
    return;
  }
  if (state.member) return;
  const { pathname, search, hash } = window.location;
  const back = returnPath(`${pathname}${search}${hash}`);
  const prefix = (pathname.match(PREFIX) || [''])[0];
  const target = new URL(`${prefix}${ENROLL_PAGE}`, window.location.origin);
  if (back) target.searchParams.set('return', back);
  // replace: the back button skips the rewards page the visitor could not see
  window.location.replace(target.href);
}
