/*
 * Rewards API for the header, the rewards gate and the rewards blocks (rewards-status,
 * rewards-enroll, rewards-catalog, rewards-redeem).
 *
 * Two modes, picked by the page metadata `rewards-api` (mock on local and *.aem.page previews,
 * live everywhere else, when the setting is missing):
 *   mock - same response shapes as the live service, read from /mocks/rewards-*.json.
 *          Preview parameters: `?member=true|false` forces the membership state, `?points=1000`
 *          sets the points balance, `?enroll=error`, `?catalog=error` and `?redeem=error` make
 *          sign-up, the catalog or redeeming fail (`?redeem=points|stock|session|network` pick
 *          the redeem failure, `?redeem=claim` a success with claim details; see redeem();
 *          `?code=none` a digital item whose code is not fulfilled yet, `?sms=on|error` a
 *          member who already gets texts or a failing SMS sign-up).
 *          A mock sign-up is remembered for the browser
 *          session, so a reload shows the member view. The visitor is a non-member on the enroll
 *          page (rewards-profile-info.json) and a member on every other page.
 *   live - calls the live service. `rewards-api-base` (page metadata) is its base URL.
 *
 * Live endpoints, as used by www.newport-pleasure.com:
 *   GET  profile/profile-info                                  -> { accountId, rewards: {
 *        enrolled } }
 *   GET  rewards/customer/profile?include=member_attributes   -> { lookupResult: { data: {
 *        balance, top_tier_name, top_tier_expiration_date, member_attributes } } }
 *        (members only)
 *   POST rewards/customer/enroll                               -> { loyaltyResult: { success,
 *        points, external_customer_id, errorCode, errorMessage } }
 *   GET  rewards/data/reward/detail?catalogSuffixId=<id>       -> { lookupResult: { success,
 *        data: { id, name, points, external_id, optionsList: [{ value: { externalId,
 *        optionPoints, value, title } }], content: { tile_title, item_group,
 *        issuance_item_data: { image_url, description, short_description,
 *        short_legal_description, legal_description } } } } }
 *   POST rewards/customer/catalog/redeem { externalId }        -> { redeemResult: { success,
 *        errorCode, errorMessage } }
 *   GET  rewards/customer/catalog-list                         -> { lookupResult: { success,
 *        data: [{ id, name, points, image_url, content: { tile_title, item_variant,
 *        item_group, item_order, issuance_item_data: { image_url } } }] } }
 */

import { getMetadata } from './aem.js';

const MOCK_PATH = '/mocks';
const MOCK_MEMBER_KEY = 'rewards-mock-member';
const MOCK_POINTS_KEY = 'rewards-mock-points';
// fired on window after the balance changes (a redeem), so every balance on the page can refresh
export const BALANCE_EVENT = 'rewards:balance';
// fired on window when the visitor becomes a member (a sign-up). `detail` holds the new
// { member, points } at once, so the header and the balance can switch before the profile reloads.
export const MEMBERSHIP_EVENT = 'rewards:membership';
// the sign-up page, where rewards pages send visitors who are not members yet
export const ENROLL_PAGE = '/secure/rewards-enroll';
export const DEFAULT_ERROR = 'Something went wrong. Please try again later.';

// Mock data is only the default on local and preview hosts; a published page without the
// `rewards-api` setting talks to the live service rather than faking a sign-up.
const PREVIEW_HOST = /^(localhost|127\.0\.0\.1)$|\.(aem|hlx)\.page$/;

function mode() {
  const setting = (getMetadata('rewards-api') || '').trim().toLowerCase();
  if (setting === 'live' || setting === 'mock') return setting;
  return PREVIEW_HOST.test(window.location.hostname) ? 'mock' : 'live';
}

// the service sends points as numbers or as text, sometimes with thousands separators ("5,000")
function toPoints(value) {
  return Number(String(value ?? '').replace(/,/g, '')) || 0;
}

async function loadMock(file) {
  const resp = await fetch(`${MOCK_PATH}/${file}`);
  if (!resp.ok) throw new Error(`mock ${file} ${resp.status}`);
  return resp.json();
}

async function callLive(path, options = {}) {
  const base = getMetadata('rewards-api-base') || window.location.origin;
  const { headers = {}, ...rest } = options;
  // like the live site's client, a request without a body sends no Content-Type, so a GET
  // stays a simple cross-origin request; caller headers are added, not swapped in
  const resp = await fetch(new URL(path, `${base.replace(/\/$/, '')}/`), {
    credentials: 'include',
    ...rest,
    headers: { ...(rest.body ? { 'Content-Type': 'application/json' } : {}), ...headers },
  });
  if (!resp.ok) {
    const error = new Error(`${path} ${resp.status}`);
    error.status = resp.status;
    throw error;
  }
  return resp.json();
}

function previewParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

// the rewards profile's data (lookupResult.data, as the live site reads it)
function profileData(profile) {
  const result = (profile?.data || profile)?.lookupResult;
  if (!result?.data) throw new Error(result?.errorMessage || DEFAULT_ERROR);
  return result.data;
}

// the member's tier, as the live site reads it (top_tier_name, top_tier_expiration_date)
function tierOf(data) {
  const name = String(data.top_tier_name ?? '').trim();
  const expires = data.top_tier_expiration_date ? new Date(data.top_tier_expiration_date) : null;
  if (!name) return null;
  return { name, expires: expires && !Number.isNaN(expires.getTime()) ? expires : null };
}

function memberOf(profile) {
  const data = profileData(profile);
  return { member: true, points: toPoints(data.balance), tier: tierOf(data) };
}

async function readMembership() {
  if (mode() === 'live') {
    // as on the live site: the account profile says whether the visitor is enrolled, and only
    // members have a rewards profile with a balance
    const info = await callLive('profile/profile-info');
    if (!(info?.data || info)?.rewards?.enrolled) return { member: false, points: 0, tier: null };
    return memberOf(await callLive('rewards/customer/profile?include=member_attributes'));
  }
  const [info, profile] = await Promise.all([
    loadMock('rewards-profile-info.json'),
    loadMock('rewards-profile.json'),
  ]);
  const mock = memberOf(profile);
  const forcedPoints = previewParam('points');
  // an empty ?points= keeps the mock file's balance (Number('') would be 0)
  let points = forcedPoints !== null && forcedPoints.trim() !== ''
    && Number.isFinite(Number(forcedPoints))
    ? Number(forcedPoints) : mock.points;
  try {
    // a mock redeem is remembered for the browser session, like a mock sign-up
    const spent = Number(sessionStorage.getItem(MOCK_POINTS_KEY)) || 0;
    points = Math.max(0, points - spent);
  } catch (e) {
    // storage unavailable: the balance resets on reload
  }
  let remembered = false;
  try {
    remembered = sessionStorage.getItem(MOCK_MEMBER_KEY) === 'true';
  } catch (e) {
    // storage unavailable: fall back to the mock file
  }
  const result = (member) => ({
    member, points: member ? points : 0, tier: member ? mock.tier : null,
  });
  // a mock sign-up wins over ?member=false, so the gate's way back never loops to the sign-up page
  if (remembered) return result(true);
  const forced = previewParam('member');
  if (forced === 'true' || forced === 'false') return result(forced === 'true');
  // Non-members only reach the enroll page on the live site, so previews show the sign-up view
  // there (as the mock file says) and a member everywhere else.
  const onEnrollPage = /\/rewards-enroll(\.html|\/)?$/.test(window.location.pathname);
  return result(Boolean(info?.rewards?.enrolled) || !onEnrollPage);
}

// The header, the balance dropdown and the page's blocks all ask; they share one request,
// which is read again after a sign-up or a redeem.
let membershipRequest = null;

function forgetMembership() {
  membershipRequest = null;
}

/**
 * Whether the signed-in visitor is already a Rewards member, their points balance and tier.
 * @returns {Promise<{member: boolean, points: number,
 *   tier: {name: string, expires: Date|null}|null}>}
 */
export function membership() {
  if (!membershipRequest) {
    membershipRequest = readMembership().catch((e) => {
      forgetMembership();
      throw e;
    });
  }
  return membershipRequest;
}

/**
 * The rewards catalog, in display order: highest `item_order` first, then cheapest, then by name.
 * Like the live site, only rewards with an `item_variant` are listed.
 * A reward with no `item_variant` has no value left to redeem (out of stock) and is left out.
 * @returns {Promise<Array<{id: string, title: string, points: number, image: string,
 *   startingAt: boolean, group: string, description: string}>>}
 */
export async function catalog() {
  let data;
  if (mode() === 'live') {
    data = await callLive('rewards/customer/catalog-list');
    // the live site's client wraps responses in `data`
    data = data?.data || data;
  } else {
    data = await loadMock(previewParam('catalog') === 'error' ? 'rewards-catalog-error.json' : 'rewards-catalog.json');
  }
  const result = data?.lookupResult;
  if (!result?.success) {
    // the service's own message is fit to show (as on the live site); anything else is not
    const error = new Error(result?.errorMessage || DEFAULT_ERROR);
    error.userMessage = result?.errorMessage || DEFAULT_ERROR;
    throw error;
  }
  return (result.data || [])
    .filter((item) => String(item?.content?.item_variant ?? '').trim())
    .map((item) => ({
      id: String(item.id),
      title: item.content.tile_title || item.name || '',
      points: toPoints(item.points),
      image: item.content.issuance_item_data?.image_url || item.image_url || '',
      // a reward with several point levels shows "Starting at"
      startingAt: String(item.content.item_variant).includes(','),
      group: item.content.item_group || '',
      // the reward's short description, when the catalog carries it (rich text)
      description: item.content.issuance_item_data?.short_description || '',
      order: Number(item.content.item_order) || 0,
    }))
    .sort((a, b) => b.order - a.order || a.points - b.points || a.title.localeCompare(b.title))
    .map(({ order, ...item }) => item);
}

/**
 * Enrolls the visitor in Rewards.
 * @returns {Promise<{success: boolean, points: number, memberId: string, errorMessage: string}>}
 */
export async function enroll() {
  let data;
  if (mode() === 'live') {
    data = await callLive('rewards/customer/enroll', { method: 'POST' });
  } else {
    data = await loadMock(previewParam('enroll') === 'error' ? 'rewards-enroll-error.json' : 'rewards-enroll.json');
  }
  const result = (data && data.loyaltyResult) || {};
  const success = Boolean(result.success);
  if (success && mode() === 'mock') {
    try {
      sessionStorage.setItem(MOCK_MEMBER_KEY, 'true');
    } catch (e) {
      // storage unavailable: the member view only lasts until reload
    }
  }
  if (success) {
    // the session's membership is read again on the next ask; until then the sign-up's points
    // stand in for the balance, as on the live site (loyaltyResult.points)
    forgetMembership();
    const points = toPoints(result.points);
    window.dispatchEvent(new CustomEvent(MEMBERSHIP_EVENT, { detail: { member: true, points } }));
  }
  return {
    success,
    points: toPoints(result.points),
    memberId: result.external_customer_id || '',
    errorMessage: success ? '' : (result.errorMessage || DEFAULT_ERROR),
  };
}

/**
 * A page of this site to come back to after signing up: a same-origin /secure/ path from the
 * gate's `?return=`, never the sign-up page itself. Preview-only parameters (`member`) are
 * dropped so the way back cannot send a new member to the sign-up page again.
 * @param {string|null} value
 * @returns {string|null} path, search and hash, or null when the address is not safe
 */
export function returnPath(value) {
  if (!value) return null;
  let url;
  try {
    url = new URL(value, window.location.origin);
  } catch (e) {
    return null;
  }
  const path = url.pathname.replace(/^\/content(?=\/)/, '');
  if (url.origin !== window.location.origin || !/^\/secure(\/|$)/.test(path)
    || path.replace(/\.html$/, '').replace(/\/$/, '') === ENROLL_PAGE) return null;
  url.searchParams.delete('member');
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Whether the blocks use the mock data (local and preview hosts, or `rewards-api: mock`). */
export function isMock() {
  return mode() === 'mock';
}

/**
 * One reward, with its values (a coupon or gift card can come in several values).
 * @param {string} id Catalog id of the reward
 * @returns {Promise<{id: string, title: string, name: string, points: number, externalId: string,
 *   group: string, image: string, description: string, shortDescription: string,
 *   shortLegalDescription: string, legalDescription: string,
 *   options: Array<{externalId: string, points: number, label: string, text: string}>}>}
 */
export async function reward(id) {
  const data = mode() === 'live'
    ? await callLive(`rewards/data/reward/detail?catalogSuffixId=${encodeURIComponent(id)}`)
      .then((response) => response?.data || response)
    : await loadMock(`rewards-reward-${encodeURIComponent(id)}.json`);
  const result = data?.lookupResult;
  if (!result?.success || !result.data) throw new Error(result?.errorMessage || DEFAULT_ERROR);
  const item = result.data;
  const content = item.content || {};
  const issued = content.issuance_item_data || {};
  return {
    id: String(item.id ?? id),
    title: content.tile_title || item.name || '',
    name: item.name || content.tile_title || '',
    points: toPoints(item.points),
    externalId: item.external_id || '',
    group: content.item_group || '',
    image: issued.image_url || item.image_url || '',
    description: issued.description || '',
    shortDescription: issued.short_description || '',
    shortLegalDescription: issued.short_legal_description || '',
    legalDescription: issued.legal_description || '',
    options: (item.optionsList || []).map(({ value = {} }) => {
      // "$1.00 Off Single Pack of Newport Cigarettes"; the amount is left out when missing
      const amount = value.value ?? '';
      const label = `${String(amount).trim() ? `$${amount} ` : ''}${value.title || ''}`.trim();
      return {
        externalId: value.externalId || '',
        points: toPoints(value.optionPoints),
        label,
        // "550 PTS - $1.00 Off …": the points as the service sends them, as in the live dropdown
        text: `${value.optionPoints ?? toPoints(value.optionPoints)} PTS - ${label}`,
      };
    }),
  };
}

/*
 * Why a redeem failed, from the service's error code (the live site's error list,
 * /content/dam/loyaltyplus/error-messages/newport.json) or from the request itself:
 *   points   - not enough points (381, 382, 607)
 *   stock    - the reward or value cannot be had now: inactive, out of coupons, not found or a
 *              redemption limit reached (110, 120, 121, 751, 608, 609, 610)
 *   session  - the sign-in has expired (HTTP 401 or 403)
 *   network  - no answer: the request may or may not have reached the service
 *   server   - anything else the service refused or failed with
 */
const REDEEM_ERRORS = {
  points: ['381', '382', '607'],
  stock: ['110', '120', '121', '608', '609', '610', '751'],
};

function redeemErrorKind(code) {
  return Object.keys(REDEEM_ERRORS).find((kind) => REDEEM_ERRORS[kind].includes(code)) || 'server';
}

function requestErrorKind(error) {
  if (error?.status === 401 || error?.status === 403) return 'session';
  // fetch rejects with a TypeError when the connection drops or no answer comes back; a gateway
  // that gave up waiting (502, 504) leaves it just as open whether the redeem went through
  if (error instanceof TypeError || !error?.status || [502, 504].includes(error.status)) return 'network';
  return 'server';
}

/*
 * Details a redeem answer may carry. The live site's answer carries none today: a digital item's
 * code is read from the fulfilments (fulfilledCode), a mobile coupon is in the coupon wallet
 * (openCouponWallet). These show when the service does send them, under any of these names.
 */
const CLAIM_FIELDS = {
  code: ['code', 'promoCode', 'voucherCode', 'couponCode'],
  email: ['email', 'emailAddress'],
  confirmation: ['confirmationNumber', 'transactionId', 'redemptionId'],
};

function claimOf(data) {
  if (!data || typeof data !== 'object') return {};
  return Object.fromEntries(Object.entries(CLAIM_FIELDS).map(([key, names]) => {
    const name = names.find((n) => data[n] !== undefined && String(data[n]).trim());
    return [key, name ? String(data[name]).trim() : ''];
  }).filter(([, value]) => value));
}

// preview parameters for the failure kinds that never come back from a mock file
const MOCK_REQUEST_ERRORS = {
  session: () => Object.assign(new Error('mock session expired'), { status: 401 }),
  network: () => new TypeError('mock network drop'),
};
// ?redeem= value -> mock file
const MOCK_REDEEM_FILES = {
  error: 'rewards-redeem-error.json',
  points: 'rewards-redeem-points.json',
  stock: 'rewards-redeem-stock.json',
  claim: 'rewards-redeem-claim.json',
};

// The pack code service is not part of the live endpoints listed above, so only the mock mode
// answers; a live call fails and the panel shows the default error.
function liveCodeUnavailable() {
  throw new Error('pack code service is not available');
}

/**
 * Redeems a pack code (12 letters and digits). On success the balance changes, so BALANCE_EVENT
 * is fired on window. Mock preview parameter: `?code=error` makes it fail.
 * @param {string} code
 * @returns {Promise<{success: boolean, points: number, errorMessage: string}>}
 */
export async function redeemCode(code) {
  if (mode() === 'live') liveCodeUnavailable(code);
  const data = await loadMock(previewParam('code') === 'error' ? 'rewards-code-redeem-error.json' : 'rewards-code-redeem.json');
  const result = data?.codeResult || {};
  const success = Boolean(result.success);
  const points = toPoints(result.points);
  if (success) {
    try {
      const spent = Number(sessionStorage.getItem(MOCK_POINTS_KEY)) || 0;
      sessionStorage.setItem(MOCK_POINTS_KEY, String(spent - points));
    } catch (e) {
      // storage unavailable: the mock balance stays as it is
    }
    forgetMembership();
    window.dispatchEvent(new CustomEvent(BALANCE_EVENT));
  }
  return { success, points, errorMessage: success ? '' : (result.errorMessage || DEFAULT_ERROR) };
}

/**
 * How many offers are available to the member: the number on the bell's Available Offers popup
 * and on the Coupons link. The offers service is not part of the live endpoints listed above
 * yet, so only the mock mode answers (mocks/rewards-offers.json; `?offers=5` sets the count in
 * a preview); a live call fails and the header shows no count. When the live endpoint is known,
 * only this function changes: the header keeps asking for `{ count }`.
 * @returns {Promise<{count: number}>}
 */
export async function availableOffers() {
  if (mode() === 'live') throw new Error('offers service is not available');
  const forced = previewParam('offers');
  if (forced !== null && forced.trim() !== '' && Number.isFinite(Number(forced))) {
    return { count: Math.max(0, Math.floor(Number(forced))) };
  }
  const data = await loadMock('rewards-offers.json');
  return { count: Math.max(0, Math.floor(Number(data?.offersResult?.count) || 0)) };
}

/**
 * Reads the code from a photo of a pack (camera scan).
 * @param {Blob} image
 * @returns {Promise<{success: boolean, code: string}>}
 */
export async function scanCode(image) {
  if (mode() === 'live') liveCodeUnavailable(image);
  const data = await loadMock('rewards-code-scan.json');
  const result = data?.scanResult || {};
  return { success: Boolean(result.success), code: String(result.code ?? '') };
}

/**
 * Redeems a reward value: one request for every reward type, as on the live site (the service
 * fulfils it by type). It never rejects: a failure says why in `kind`. When points may have
 * changed (a success, or a request that got no answer) the balance is read again on the next
 * ask and BALANCE_EVENT is fired on window.
 *
 * Previews: `?redeem=error|points|stock|session|network|claim` picks the answer.
 * @param {string} externalId
 * @param {{points?: number}} [options] Points the value costs (the mock balance subtracts them)
 * @returns {Promise<{success: boolean, kind: string, errorCode: string, errorMessage: string,
 *   claim: {code?: string, email?: string, confirmation?: string}}>}
 */
export async function redeem(externalId, { points = 0 } = {}) {
  let data;
  try {
    if (mode() === 'live') {
      data = await callLive('rewards/customer/catalog/redeem', { method: 'POST', body: JSON.stringify({ externalId }) })
        .then((response) => response?.data || response);
    } else {
      const preview = previewParam('redeem');
      if (MOCK_REQUEST_ERRORS[preview]) throw MOCK_REQUEST_ERRORS[preview]();
      data = await loadMock(MOCK_REDEEM_FILES[preview] || 'rewards-redeem.json');
    }
  } catch (e) {
    const kind = requestErrorKind(e);
    if (kind === 'network') {
      // the redeem may have gone through: let every balance on the page read it again
      forgetMembership();
      window.dispatchEvent(new CustomEvent(BALANCE_EVENT));
    }
    return {
      success: false, kind, errorCode: '', errorMessage: '', claim: {},
    };
  }
  const result = data?.redeemResult || {};
  const success = Boolean(result.success);
  if (success) {
    if (mode() === 'mock') {
      try {
        const spent = Number(sessionStorage.getItem(MOCK_POINTS_KEY)) || 0;
        sessionStorage.setItem(MOCK_POINTS_KEY, String(spent + (Number(points) || 0)));
      } catch (e) {
        // storage unavailable: the mock balance stays as it is
      }
    }
    forgetMembership();
    window.dispatchEvent(new CustomEvent(BALANCE_EVENT));
  }
  const errorCode = success ? '' : String(result.errorCode ?? '');
  return {
    success,
    kind: success ? '' : redeemErrorKind(errorCode),
    errorCode,
    errorMessage: success ? '' : (result.errorMessage || DEFAULT_ERROR),
    claim: success ? claimOf(result.data) : {},
  };
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const isoDate = (date) => date.toISOString().split('T')[0];

/**
 * The code of a reward just redeemed (a digital gift card's e-code), read the way the live site's
 * redemption history reads it: GET rewards/customer/fullfillment-list?afterDate&beforeDate ->
 * { lookupResult: { data: [{ status, reward: { id, external_id }, event: { created_at },
 * fulfillments: [{ detail: { codes: [...] | code } }] }] } }. Fulfilment can lag the redeem, so
 * the list is read a few times before giving up.
 * @param {{rewardId: string, externalId: string, since: Date}} redeemed
 * @param {{tries?: number, delay?: number}} [options]
 * @returns {Promise<string>} the code, or '' when there is none (yet)
 */
export async function fulfilledCode(
  { rewardId, externalId, since },
  { tries = 3, delay = 2000 } = {},
) {
  // a minute of slack for the difference between this clock and the service's
  const from = new Date(since.getTime() - 60000);
  const tomorrow = new Date(Date.now() + 86400000);
  // the list is asked from the day before (UTC dates; the service may read them in US time,
  // where an evening redeem is still the day before); created_at then does the exact cut
  const fromDay = new Date(from.getTime() - 86400000);
  const read = () => (mode() === 'live'
    ? callLive(`rewards/customer/fullfillment-list?afterDate=${isoDate(fromDay)}&beforeDate=${isoDate(tomorrow)}`)
      .then((response) => response?.data || response)
    : loadMock(previewParam('code') === 'none' ? 'rewards-fulfillment-list-empty.json' : 'rewards-fulfillment-list.json'));
  const codeIn = (data) => {
    const entries = (data?.lookupResult?.data || [])
      .filter((entry) => String(entry?.reward?.external_id ?? '') === externalId
        || String(entry?.reward?.id ?? '') === rewardId)
      // the mock list is not dated like a live one
      .filter((entry) => mode() !== 'live' || new Date(entry?.event?.created_at) >= from)
      .sort((x, y) => new Date(y?.event?.created_at) - new Date(x?.event?.created_at));
    const detail = entries[0]?.fulfillments?.[0]?.detail || {};
    return String(detail.codes?.[0] ?? detail.code ?? '').trim();
  };
  // one read at a time, a few seconds apart, until the code is there
  for (let attempt = 0; attempt < tries; attempt += 1) {
    /* eslint-disable no-await-in-loop */
    if (attempt) await wait(delay);
    const code = await read().then(codeIn).catch(() => '');
    /* eslint-enable no-await-in-loop */
    if (code) return code;
  }
  return '';
}

/**
 * Whether the member already gets texts (GET profile/text-subscription -> true | false), as the
 * live site's SMS sign-up asks. Previews: `?sms=on` for a member who does.
 * @returns {Promise<boolean>}
 */
export async function textSubscription() {
  if (mode() !== 'live') return previewParam('sms') === 'on';
  const data = await callLive('profile/text-subscription');
  return (data?.data ?? data) === true;
}

/**
 * Signs the member up for texts at this number (POST profile/sms-optin { phone } -> { success }),
 * as the live site's SMS sign-up does. Previews: `?sms=error` makes it fail.
 * @param {string} phone xxx-xxx-xxxx
 * @returns {Promise<boolean>} whether the sign-up went through
 */
export async function smsOptIn(phone) {
  if (mode() !== 'live') {
    await wait(300);
    return previewParam('sms') !== 'error';
  }
  const data = await callLive('profile/sms-optin', {
    method: 'POST',
    body: JSON.stringify({ phone, isBadgeEnabled: false, category: '' }),
  });
  return (data?.data ?? data)?.success === true;
}

/**
 * Opens the member's mobile coupons (where a coupon's barcode is shown in store), as the live
 * site's Coupons page does: POST offers/spa-claim -> { url }, then a form post to that address.
 * On previews it goes to the Coupons page. Resolves false when the address could not be had.
 * @param {string} [fallback] page to go to on previews
 * @returns {Promise<boolean>}
 */
export async function openCouponWallet(fallback = '/secure/coupons') {
  if (mode() !== 'live') {
    window.location.assign(fallback);
    return true;
  }
  let url;
  try {
    const data = await callLive('offers/spa-claim', { method: 'POST' });
    url = (data?.data ?? data)?.url;
  } catch (e) {
    return false;
  }
  if (!url || !/^https:\/\//i.test(url)) return false;
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = url;
  const source = document.createElement('input');
  source.type = 'hidden';
  source.name = 'source';
  source.value = window.location.hostname;
  form.append(source);
  document.body.append(form);
  form.submit();
  return true;
}

/*
 * Points history (rewards-history). Two reads, as the live site's Activity Log and Redemption
 * History make them:
 *   GET rewards/customer/event-list -> { lookupResult: { success, data: [{ event_type, event_id,
 *       detail, display_detail, points, status, originated_at }] } }; like the live site, only
 *       completed events (status 2) are listed
 *   GET rewards/customer/fullfillment-list?afterDate&beforeDate -> { lookupResult: { data: [{
 *       status, reward: { id, itemGroup }, event: { created_at, detail, points } }] } }: the
 *       redemptions, with their fulfilment status
 * A redemption shows once: a spending event and a fulfilment of the same points within a day are
 * the same redemption. A failed fulfilment list still shows the events (without statuses).
 * Previews: `?history=empty|error`; mock dates are given in days before today (`days_ago`).
 */
const COMPLETED_EVENT = 2;
const DAY_MS = 86400000;
const FULFILMENT_STATUS = {
  fulfilled: ['complete', 'completed', 'fulfilled', 'delivered', 'success'],
  canceled: ['canceled', 'cancelled', 'failed', 'refunded', 'void', 'voided', 'rejected', 'declined'],
};

function fulfilmentStatus(value) {
  const status = String(value || '').trim().toLowerCase();
  return Object.keys(FULFILMENT_STATUS).find((key) => FULFILMENT_STATUS[key].includes(status))
    || 'pending';
}

// mock entries give their date as days before today, so the date filters have something to show
function mockDate(entry, field) {
  if (entry?.days_ago === undefined) return entry?.[field];
  return new Date(Date.now() - Number(entry.days_ago) * DAY_MS).toISOString();
}

/**
 * The member's points activity, newest first.
 * @param {{since: string}} options first day to read redemptions from (YYYY-MM-DD)
 * @returns {Promise<Array<{id: string, date: Date, description: string,
 *   type: 'earned'|'redeemed'|'deducted'|'activity', points: number,
 *   status: ''|'pending'|'fulfilled'|'canceled'}>>}
 *   rejects (with `userMessage` when the service says why) when the activity cannot be read
 */
export async function pointsHistory({ since }) {
  const preview = mode() === 'live' ? '' : previewParam('history');
  const tomorrow = isoDate(new Date(Date.now() + DAY_MS));
  const [eventsData, fulfilmentsData] = await Promise.allSettled(mode() === 'live'
    ? [
      callLive('rewards/customer/event-list').then((r) => r?.data || r),
      callLive(`rewards/customer/fullfillment-list?afterDate=${since}&beforeDate=${tomorrow}`).then((r) => r?.data || r),
    ]
    : [
      preview === 'error' ? Promise.reject(new Error('mock history error'))
        : loadMock(preview === 'empty' ? 'rewards-event-list-empty.json' : 'rewards-event-list.json'),
      loadMock(preview === 'empty' ? 'rewards-fulfillment-list-empty.json' : 'rewards-history-fulfillments.json'),
    ]);
  if (eventsData.status === 'rejected') throw eventsData.reason;
  const result = eventsData.value?.lookupResult;
  if (!result?.success) {
    const error = new Error(result?.errorMessage || DEFAULT_ERROR);
    if (result?.errorMessage) error.userMessage = result.errorMessage;
    throw error;
  }
  const events = (result.data || [])
    .filter((e) => Number(e?.status) === COMPLETED_EVENT)
    .map((e, i) => {
      // toPoints keeps the sign: a redemption or a deduction is negative
      const points = toPoints(e.points);
      // as on the live site: a code entry shows its code
      const description = e.event_type === 'code_entry' && e.event_id
        ? `${e.display_detail || e.detail || ''}: ${e.event_id}` : (e.detail || e.display_detail || '');
      // points spent on a reward are a redemption; other negative points (an expiry, an
      // adjustment) a deduction, unless a fulfilment below shows they were a redemption
      let type = 'activity';
      if (points > 0) type = 'earned';
      else if (points < 0) type = /redeem|redemption|catalog/i.test(e.event_type || '') ? 'redeemed' : 'deducted';
      return {
        id: `e${i}`, date: new Date(mockDate(e, 'originated_at')), description, type, points, status: '',
      };
    })
    .filter((row) => !Number.isNaN(row.date.getTime()));

  const fulfilments = fulfilmentsData.status === 'fulfilled'
    ? (fulfilmentsData.value?.lookupResult?.data || []) : [];
  const redemptions = fulfilments.map((f, i) => ({
    id: `f${i}`,
    date: new Date(mockDate(f, 'created_at') ?? f?.event?.created_at),
    description: f?.event?.detail || f?.reward?.name || '',
    type: 'redeemed',
    points: -Math.abs(toPoints(f?.event?.points)),
    status: fulfilmentStatus(f?.status),
  })).filter((row) => !Number.isNaN(row.date.getTime()));

  // a spending event and its fulfilment are one redemption: the fulfilment's status and, when the
  // event has none, its description. A fulfilment without points pairs with the closest spending
  // event of that day; when there is none it is left out (it has no points to show).
  const rows = [...events];
  const unpaired = (row, redemption) => ['redeemed', 'deducted'].includes(row.type) && !row.status
    && Math.abs(row.date - redemption.date) <= DAY_MS;
  const closest = (a, b, redemption) => (
    Math.abs(a.date - redemption.date) <= Math.abs(b.date - redemption.date) ? a : b);
  redemptions.forEach((redemption) => {
    const candidates = rows.filter((row) => unpaired(row, redemption));
    const match = redemption.points
      ? candidates.find((row) => row.points === redemption.points)
      : candidates.reduce((best, row) => (best ? closest(best, row, redemption) : row), null);
    if (match) {
      match.type = 'redeemed';
      match.status = redemption.status;
      if (!match.description) match.description = redemption.description;
    } else if (redemption.points) rows.push(redemption);
  });
  return rows.sort((a, b) => b.date - a.date);
}
