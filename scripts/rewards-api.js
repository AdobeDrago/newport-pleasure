/*
 * Rewards API for the rewards blocks (rewards-enroll, rewards-catalog, rewards-redeem).
 *
 * Two modes, picked by the page metadata `rewards-api` (mock on local and *.aem.page previews,
 * live everywhere else, when the setting is missing):
 *   mock - same response shapes as the live service, read from /mocks/rewards-*.json.
 *          Preview parameters: `?member=true|false` forces the membership state, `?points=1000`
 *          sets the points balance, `?enroll=error`, `?catalog=error` and `?redeem=error` make
 *          sign-up, the catalog or redeeming fail. A mock sign-up is remembered for the browser
 *          session, so a reload shows the member view. The visitor is a non-member on the enroll
 *          page (rewards-profile-info.json) and a member on every other page.
 *   live - calls the live service. `rewards-api-base` (page metadata) is its base URL.
 *
 * Live endpoints, as used by www.newport-pleasure.com:
 *   GET  profile/profile-info                                  -> { accountId, rewards: {
 *        enrolled } }
 *   GET  rewards/customer/profile?include=member_attributes   -> { lookupResult: { data: {
 *        balance, member_attributes } } } (members only)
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
  if (!resp.ok) throw new Error(`${path} ${resp.status}`);
  return resp.json();
}

function previewParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

// the balance, from the rewards profile (lookupResult.data.balance, as the live site reads it)
function balanceOf(profile) {
  const result = (profile?.data || profile)?.lookupResult;
  if (!result?.data) throw new Error(result?.errorMessage || DEFAULT_ERROR);
  return toPoints(result.data.balance);
}

async function readMembership() {
  if (mode() === 'live') {
    // as on the live site: the account profile says whether the visitor is enrolled, and only
    // members have a rewards profile with a balance
    const info = await callLive('profile/profile-info');
    if (!(info?.data || info)?.rewards?.enrolled) return { member: false, points: 0 };
    const profile = await callLive('rewards/customer/profile?include=member_attributes');
    return { member: true, points: balanceOf(profile) };
  }
  const [info, profile] = await Promise.all([
    loadMock('rewards-profile-info.json'),
    loadMock('rewards-profile.json'),
  ]);
  const forcedPoints = previewParam('points');
  // an empty ?points= keeps the mock file's balance (Number('') would be 0)
  let points = forcedPoints !== null && forcedPoints.trim() !== ''
    && Number.isFinite(Number(forcedPoints))
    ? Number(forcedPoints) : balanceOf(profile);
  try {
    // a mock redeem is remembered for the browser session, like a mock sign-up
    const spent = Number(sessionStorage.getItem(MOCK_POINTS_KEY)) || 0;
    points = Math.max(0, points - spent);
  } catch (e) {
    // storage unavailable: the balance resets on reload
  }
  const forced = previewParam('member');
  if (forced === 'true' || forced === 'false') return { member: forced === 'true', points };
  let remembered = false;
  try {
    remembered = sessionStorage.getItem(MOCK_MEMBER_KEY) === 'true';
  } catch (e) {
    // storage unavailable: fall back to the mock file
  }
  // Non-members only reach the enroll page on the live site, so previews show the sign-up view
  // there (as the mock file says) and a member everywhere else.
  const onEnrollPage = /\/rewards-enroll(\.html|\/)?$/.test(window.location.pathname);
  return { member: remembered || Boolean(info?.rewards?.enrolled) || !onEnrollPage, points };
}

// The header, the balance dropdown and the page's blocks all ask; they share one request,
// which is read again after a sign-up or a redeem.
let membershipRequest = null;

function forgetMembership() {
  membershipRequest = null;
}

/**
 * Whether the signed-in visitor is already a Rewards member, and their points balance.
 * @returns {Promise<{member: boolean, points: number}>}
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
 * @returns {Promise<Array<{id: string, title: string, points: number, image: string,
 *   startingAt: boolean, group: string}>>}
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
  if (!result?.success) throw new Error(result?.errorMessage || DEFAULT_ERROR);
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
  if (success) forgetMembership();
  if (success && mode() === 'mock') {
    try {
      sessionStorage.setItem(MOCK_MEMBER_KEY, 'true');
    } catch (e) {
      // storage unavailable: the member view only lasts until reload
    }
  }
  return {
    success,
    points: toPoints(result.points),
    memberId: result.external_customer_id || '',
    errorMessage: success ? '' : (result.errorMessage || DEFAULT_ERROR),
  };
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

/**
 * Redeems a reward value. On success the balance changes, so BALANCE_EVENT is fired on window.
 * @param {string} externalId
 * @param {{points?: number}} [options] Points the value costs (the mock balance subtracts them)
 * @returns {Promise<{success: boolean, errorCode: string, errorMessage: string}>}
 */
export async function redeem(externalId, { points = 0 } = {}) {
  const data = mode() === 'live'
    ? await callLive('rewards/customer/catalog/redeem', { method: 'POST', body: JSON.stringify({ externalId }) })
      .then((response) => response?.data || response)
    : await loadMock(previewParam('redeem') === 'error' ? 'rewards-redeem-error.json' : 'rewards-redeem.json');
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
  return {
    success,
    errorCode: success ? '' : String(result.errorCode ?? ''),
    errorMessage: success ? '' : (result.errorMessage || DEFAULT_ERROR),
  };
}
