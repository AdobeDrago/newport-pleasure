/*
 * UGC API for the Lounge article blocks (content-toolbar, related-articles): like and
 * comment counts, and the like action. The comments block has its own API code.
 *
 * Two modes, picked by the page metadata `ugc-api` (mock on local and *.aem.page previews,
 * live everywhere else, when the setting is missing), as in rewards-api.js:
 *   mock - same response shapes as the live service, read from /mocks/*.json (a block can name
 *          its own file). Likes are kept for the browser session, so a reload
 *          shows them. `?ugc=reset` clears them.
 *   live - calls the brandsite-api middleware. `ugc-api-base` (page metadata) is its base URL.
 *          Only the anonymous reads are wired. Writes (like) need the signed-in
 *          session contract (secure.js), which is not built yet, so they throw in live mode.
 *
 * Live endpoints, as used by www.newport-pleasure.com (anonymous GET, response wrapped in `data`):
 *   /ugc/like-count { resourcePath } -> { likes }
 *   /ugc/comment-count { resourcePath, programId } -> { count }
 *   /ugc/like-count-article-list { resourceList } -> [{ resourcePath, likes }]
 *   /ugc/resource-list-comment-count { pagePath } -> [{ resourcePath, count }]
 * Request parameters for the two list counts were read from the live
 * site's script, not from Swagger: confirm them before switching a page to live.
 */

import { getMetadata } from './aem.js';

const MOCK_PATH = '/mocks';
const MOCK_STATE_KEY = 'ugc-mock-state';
const PREVIEW_HOST = /^(localhost|127\.0\.0\.1)$|\.(aem|hlx)\.page$/;
// AEM content root of the live site; its UGC records are keyed by these paths
const CONTENT_ROOT = '/content/newport/en';

function mode() {
  const setting = (getMetadata('ugc-api') || '').trim().toLowerCase();
  if (setting === 'live' || setting === 'mock') return setting;
  return PREVIEW_HOST.test(window.location.hostname) ? 'mock' : 'live';
}

/**
 * The live site's resource path for a page:
 * `/secure/lounge/x` -> `/content/newport/en/secure/lounge/x`.
 * @param {string} [path] Page path or URL; defaults to the current page
 * @returns {string}
 */
export function resourcePathFor(path = window.location.pathname) {
  let { pathname } = new URL(path, window.location.origin);
  pathname = pathname.replace(/\.html$/, '').replace(/\/$/, '');
  return pathname.startsWith(CONTENT_ROOT) ? pathname : `${CONTENT_ROOT}${pathname}`;
}

async function loadMock(file) {
  const url = file.startsWith('/') || /^https?:/.test(file) ? file : `${MOCK_PATH}/${file}`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`mock ${url} ${resp.status}`);
  const json = await resp.json();
  return json?.data ?? json;
}

async function getLive(path, params = {}) {
  const base = getMetadata('ugc-api-base') || window.location.origin;
  const url = new URL(path.replace(/^\//, ''), `${base.replace(/\/$/, '')}/`);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  });
  const resp = await fetch(url, { credentials: 'include' });
  if (!resp.ok) throw new Error(`${path} ${resp.status}`);
  const json = await resp.json();
  return json?.data ?? json;
}

function notWired(action) {
  return new Error(`${action} is not wired to the live service yet (needs the signed-in session).`);
}

/* mock session state: likes made in this browser session */

function readState() {
  try {
    if (new URLSearchParams(window.location.search).get('ugc') === 'reset') {
      sessionStorage.removeItem(MOCK_STATE_KEY);
    }
    return JSON.parse(sessionStorage.getItem(MOCK_STATE_KEY)) || {};
  } catch (e) {
    return {};
  }
}

let mockState = null;

function state() {
  if (!mockState) {
    mockState = {
      likes: {}, ...readState(),
    };
  }
  return mockState;
}

function saveState() {
  try {
    sessionStorage.setItem(MOCK_STATE_KEY, JSON.stringify(state()));
  } catch (e) {
    // storage unavailable: the change lasts until reload
  }
}

function toCount(value) {
  return Number(String(value ?? '').replace(/,/g, '')) || 0;
}

/* article counts */

async function mockStats() {
  const rows = await loadMock('ugc-article-stats.json');
  return Array.isArray(rows) ? rows : [];
}

/**
 * Like and comment counts for the current article, and whether the visitor liked it.
 * `views` is null unless known: the live site counts views for videos only, and no article
 * view endpoint is wired, so only mock rows with a `views` value show one.
 * @param {object} [options]
 * @param {string} [options.programId] UGC program id for the comment count
 * @returns {Promise<{likes: number, comments: number, views: number|null, liked: boolean}>}
 */
export async function articleStats({ programId } = {}) {
  const resourcePath = resourcePathFor();
  if (mode() === 'live') {
    const [like, comment] = await Promise.all([
      getLive('/ugc/like-count', { resourcePath }),
      getLive('/ugc/comment-count', programId ? { resourcePath, programId } : { resourcePath }),
    ]);
    // the live site keeps the visitor's likes in sessionStorage after login
    let liked = false;
    try {
      liked = JSON.parse(sessionStorage.getItem('userLikes') || '[]').includes(resourcePath);
    } catch (e) {
      // unreadable: show as not liked
    }
    return {
      likes: toCount(like?.likes), comments: toCount(comment?.count), views: null, liked,
    };
  }
  const row = (await mockStats()).find((r) => r.resourcePath === resourcePath) || {};
  const liked = Boolean(state().likes[resourcePath]);
  return {
    likes: toCount(row.likes) + (liked ? 1 : 0),
    comments: toCount(row.comments),
    views: row.views === undefined ? null : toCount(row.views),
    liked,
  };
}

/**
 * Like and comment counts for a list of articles (related-articles teasers).
 * @param {string[]} paths Page paths
 * @returns {Promise<Map<string, {likes: number, comments: number}>>} Keyed by the given path
 */
export async function articleListStats(paths) {
  const byResource = new Map(paths.map((p) => [resourcePathFor(p), p]));
  const result = new Map(paths.map((p) => [p, { likes: 0, comments: 0 }]));
  let likeRows;
  let commentRows;
  if (mode() === 'live') {
    [likeRows, commentRows] = await Promise.all([
      getLive('/ugc/like-count-article-list', { resourceList: [...byResource.keys()].join(',') }),
      getLive('/ugc/resource-list-comment-count', { pagePath: resourcePathFor() }),
    ]);
  } else {
    const rows = await mockStats();
    likeRows = rows;
    commentRows = rows.map((r) => ({ resourcePath: r.resourcePath, count: r.comments }));
  }
  (Array.isArray(likeRows) ? likeRows : []).forEach((r) => {
    const path = byResource.get(r.resourcePath);
    if (path) result.get(path).likes = toCount(r.likes);
  });
  (Array.isArray(commentRows) ? commentRows : []).forEach((r) => {
    const path = byResource.get(r.resourcePath);
    if (path) result.get(path).comments = toCount(r.count);
  });
  return result;
}

/**
 * Likes or unlikes the current article.
 * @param {boolean} like
 */
export async function likeArticle(like) {
  if (mode() === 'live') throw notWired('Liking an article');
  const key = resourcePathFor();
  if (like) state().likes[key] = true;
  else delete state().likes[key];
  saveState();
}
