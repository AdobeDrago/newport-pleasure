/*
 * UGC API for the Lounge article blocks (article-header, poll, comments, related-articles):
 * comments, likes, views and poll results.
 *
 * Two modes, picked by the page metadata `ugc-api` (mock on local and *.aem.page previews,
 * live everywhere else, when the setting is missing), as in rewards-api.js:
 *   mock - same response shapes as the live service, read from /mocks/*.json (a block can name
 *          its own file, e.g. the comments block's `source` row). Votes, likes and new comments
 *          are kept for the browser session, so a reload shows them. `?ugc=reset` clears them.
 *   live - calls the brandsite-api middleware. `ugc-api-base` (page metadata) is its base URL.
 *          Only the anonymous reads are wired. Writes (vote, like, comment) need the signed-in
 *          session contract (secure.js), which is not built yet, so they throw in live mode.
 *
 * Live endpoints, as used by www.newport-pleasure.com (anonymous GET, response wrapped in `data`):
 *   /ugc/like-count { resourcePath } -> { likes }
 *   /ugc/comment-count { resourcePath, programId } -> { count }
 *   /ugc/resource-comment-list { resourcePath, programId, sortBy, selectedStates, offset,
 *     displayCount, isFetchPinnedOnly } -> [comment] or { comments, hasMoreComments }
 *   /ugc/poll-action-count { action, choices, resourcePath } -> { pollResults, totalVote }
 *   /ugc/like-count-article-list { resourceList } -> [{ resourcePath, likes }]
 *   /ugc/resource-list-comment-count { pagePath } -> [{ resourcePath, count }]
 * A comment is { id, parentId, depth, content, likes, dateCreated, fullName, location,
 * avatarPath, isPinned }. Request parameters for the two list counts were read from the live
 * site's script, not from Swagger: confirm them before switching a page to live.
 */

import { getMetadata } from './aem.js';

const MOCK_PATH = '/mocks';
const MOCK_STATE_KEY = 'ugc-mock-state';
const PREVIEW_HOST = /^(localhost|127\.0\.0\.1)$|\.(aem|hlx)\.page$/;
// AEM content root of the live site; its UGC records are keyed by these paths
const CONTENT_ROOT = '/content/newport/en';
const POLL_ACTION = 'article-poll-item-vote';

export const DEFAULT_ERROR = 'Something went wrong. Please try again later.';

function mode() {
  const setting = (getMetadata('ugc-api') || '').trim().toLowerCase();
  if (setting === 'live' || setting === 'mock') return setting;
  return PREVIEW_HOST.test(window.location.hostname) ? 'mock' : 'live';
}

/** Whether the blocks use the mock data (local and preview hosts, or `ugc-api: mock`). */
export function isMock() {
  return mode() === 'mock';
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

/* mock session state: votes, likes and comments made in this browser session */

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
      votes: {}, likes: {}, comments: [], ...readState(),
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
 * @returns {Promise<{likes: number, comments: number, liked: boolean}>}
 */
export async function articleStats() {
  const resourcePath = resourcePathFor();
  if (mode() === 'live') {
    const [like, comment] = await Promise.all([
      getLive('/ugc/like-count', { resourcePath }),
      getLive('/ugc/comment-count', { resourcePath }),
    ]);
    // the live site keeps the visitor's likes in sessionStorage after login
    let liked = false;
    try {
      liked = JSON.parse(sessionStorage.getItem('userLikes') || '[]').includes(resourcePath);
    } catch (e) {
      // unreadable: show as not liked
    }
    return { likes: toCount(like?.likes), comments: toCount(comment?.count), liked };
  }
  const row = (await mockStats()).find((r) => r.resourcePath === resourcePath) || {};
  const liked = Boolean(state().likes[resourcePath]);
  const added = state().comments.filter((c) => c.resourcePath === resourcePath).length;
  return {
    likes: toCount(row.likes) + (liked ? 1 : 0),
    comments: toCount(row.comments) + added,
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

/* comments */

function normalizeComment(c) {
  return {
    id: String(c.id),
    parentId: c.parentId ? String(c.parentId) : '',
    depth: Number(c.depth) || 0,
    content: String(c.content ?? ''),
    likes: toCount(c.likes),
    dateCreated: c.dateCreated || '',
    fullName: c.preferredFullName || c.fullName || '',
    location: c.location || '',
    avatarPath: c.avatarPath || '',
    isPinned: Boolean(c.isPinned),
    isLiked: Boolean(c.isLiked),
  };
}

function commentTime(c) {
  // the service sends "2026-11-28 14:05:00" in UTC
  const t = typeof c.dateCreated === 'string' && !c.dateCreated.includes('T')
    ? Date.parse(`${c.dateCreated.replace(' ', 'T')}Z`)
    : Date.parse(c.dateCreated);
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Parses the comment's timestamp.
 * @param {{dateCreated: string}} comment
 * @returns {Date|null}
 */
export function commentDate(comment) {
  const t = commentTime(comment);
  return t ? new Date(t) : null;
}

/**
 * A page of top-level comments with their replies, plus the pinned comments.
 * @param {object} options
 * @param {string} [options.source] Mock JSON file for the comments (mock mode only)
 * @param {string} [options.programId] UGC program id
 * @param {'most_recent'|'most_replied'|'most_liked'} [options.sortBy]
 * @param {string} [options.stateCode] Two-letter state to filter by; empty for all states
 * @param {number} [options.offset] Top-level comments to skip
 * @param {number} [options.displayCount] Top-level comments per page
 * @returns {Promise<{comments: object[], pinned: object[], hasMore: boolean}>} Flat lists
 *   (replies carry parentId and depth)
 */
export async function comments({
  source, programId, sortBy = 'most_recent', stateCode = '', offset = 0, displayCount = 10,
} = {}) {
  const resourcePath = resourcePathFor();
  if (mode() === 'live') {
    const params = {
      resourcePath,
      programId,
      sortBy,
      offset,
      displayCount,
      selectedStates: stateCode ? stateCode.toLowerCase() : 'all',
    };
    const [page, pinned] = await Promise.all([
      getLive('/ugc/resource-comment-list', params),
      offset ? [] : getLive('/ugc/resource-comment-list', { ...params, offset: 0, isFetchPinnedOnly: true }),
    ]);
    const list = (Array.isArray(page) ? page : page?.comments) || [];
    return {
      comments: list.map(normalizeComment),
      pinned: (Array.isArray(pinned) ? pinned : []).map(normalizeComment),
      hasMore: typeof page?.hasMoreComments === 'boolean'
        ? page.hasMoreComments
        : list.filter((c) => !Number(c.depth)).length >= displayCount,
    };
  }

  // mock: the file holds every comment; sort, filter and page here as the service would
  const rows = await loadMock(source || 'comments.json');
  const added = state().comments.filter((c) => c.resourcePath === resourcePath);
  const all = [...(Array.isArray(rows) ? rows : []), ...added].map((c) => {
    const n = normalizeComment(c);
    if (state().likes[`${resourcePath}#${n.id}`]) {
      n.isLiked = true;
      n.likes += 1;
    }
    return n;
  });
  const replyCount = (id) => all.filter((c) => c.parentId === id).length;
  const sorters = {
    most_recent: (a, b) => commentTime(b) - commentTime(a),
    most_liked: (a, b) => b.likes - a.likes || commentTime(b) - commentTime(a),
    most_replied: (a, b) => replyCount(b.id) - replyCount(a.id) || commentTime(b) - commentTime(a),
  };
  const inState = (c) => !stateCode || c.location.trim().toUpperCase().endsWith(`, ${stateCode.toUpperCase()}`);
  const top = all
    .filter((c) => c.depth === 0 && !c.isPinned && inState(c))
    .sort(sorters[sortBy] || sorters.most_recent);
  const pageTop = top.slice(offset, offset + displayCount);
  const withReplies = (list) => {
    const out = [];
    const addReplies = (parent) => {
      all.filter((c) => c.parentId === parent.id)
        .sort((a, b) => commentTime(a) - commentTime(b))
        .forEach((reply) => {
          out.push(reply);
          addReplies(reply);
        });
    };
    list.forEach((c) => {
      out.push(c);
      addReplies(c);
    });
    return out;
  };
  return {
    comments: withReplies(pageTop),
    pinned: offset ? [] : withReplies(all.filter((c) => c.depth === 0 && c.isPinned)),
    hasMore: offset + displayCount < top.length,
  };
}

/**
 * Posts a comment or a reply as the signed-in visitor.
 * @param {object} options
 * @param {string} options.content Comment text
 * @param {object} [options.parent] Comment being replied to
 * @param {{fullName: string, location: string, avatarPath: string}} options.author
 * @returns {Promise<object>} The new comment
 */
export async function addComment({ content, parent, author }) {
  if (mode() === 'live') throw notWired('Posting a comment');
  const now = new Date().toISOString();
  const comment = {
    id: `mock-${Date.now()}`,
    parentId: parent ? parent.id : '',
    depth: parent ? parent.depth + 1 : 0,
    content,
    likes: 0,
    dateCreated: now,
    fullName: author.fullName,
    location: author.location,
    avatarPath: author.avatarPath || '',
    resourcePath: resourcePathFor(),
  };
  state().comments.push(comment);
  saveState();
  return normalizeComment(comment);
}

/**
 * Likes or unlikes a comment.
 * @param {string} id Comment id
 * @param {boolean} like
 */
export async function likeComment(id, like) {
  if (mode() === 'live') throw notWired('Liking a comment');
  const key = `${resourcePathFor()}#${id}`;
  if (like) state().likes[key] = true;
  else delete state().likes[key];
  saveState();
}

/* polls */

// the service keys poll answers by their lower-case text, as "answer a|answer b|"
function choicesKey(answers) {
  return answers.map((a) => `${a.toLowerCase().trim()}|`).join('');
}

/**
 * The visitor's earlier answer to a poll question, if any (mock mode; live needs the session).
 * @param {string} question
 * @returns {string} The answer, or an empty string
 */
export function previousVote(question) {
  if (mode() === 'live') return '';
  return state().votes[`${resourcePathFor()}#${question}`] || '';
}

/**
 * Results for a poll question.
 * @param {string[]} answers Every answer of the question
 * @returns {Promise<{percentages: Object<string, number>, totalVotes: number}>} Percentages
 *   keyed by the answer text as given
 */
export async function pollResults(answers) {
  const choices = choicesKey(answers);
  let data;
  if (mode() === 'live') {
    data = await getLive('/ugc/poll-action-count', { action: POLL_ACTION, choices, resourcePath: `${resourcePathFor()}/jcr:content` });
  } else {
    const rows = await loadMock('ugc-poll-results.json');
    data = (Array.isArray(rows) ? rows : []).find((r) => r.choices === choices);
    if (!data) throw new Error(`no mock poll results for "${choices}"`);
  }
  const results = Object.fromEntries(Object.entries(data?.pollResults || {})
    .map(([key, value]) => [key.toLowerCase().trim(), toCount(value)]));
  return {
    percentages: Object.fromEntries(answers.map((a) => [a, results[a.toLowerCase().trim()] || 0])),
    totalVotes: toCount(data?.totalVote),
  };
}

/**
 * Records the visitor's answer to a poll question.
 * @param {string} question
 * @param {string} answer
 */
export async function vote(question, answer) {
  if (mode() === 'live') throw notWired('Voting');
  state().votes[`${resourcePathFor()}#${question}`] = answer;
  saveState();
}
