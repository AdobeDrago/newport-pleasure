/*
 * Comments block (Edge Delivery Services)
 *
 * Mirrors the live comments component: a compose box, a state filter, a sort menu and an
 * offset-paged list of top-level comments with "View More Comments"; each comment has a like
 * toggle and a Reply box, and its replies (two levels deep, five at a time) show under it.
 *
 * Live endpoints (kept in the code, currently switched off by MOCK_ONLY):
 *   GET  ugc/resource-comment-list?resourcePath&programId&sortBy&selectedStates&offset
 *        -> { comments, hasMoreComments }: a page of top-level comments and their replies
 *   GET  ugc/comment-count?resourcePath&programId -> { count }
 *   POST ugc/comment-add { content, programId, pagePath, resourcePath, parentId?, depth?,
 *        isTermsAccepted?, ... }
 *   POST ugc/like { likeState: like|unlike, pagePath, resourcePath, id }
 *   GET  profile/profile-info
 *   GET  ugc/comment-tnc-status?pagePath -> { showPopup }
 *   GET  common/isProgramPreModerated?programId -> boolean
 *
 * Terms & Conditions: when the block has a `terms` row, Share (on a comment or a reply) first
 * asks the visitor to accept them if they have not yet (as on the live site, the check only
 * runs where the component has the T&C panel). After posting, a pre-moderated program shows the
 * "pending review" notice; otherwise the comment goes straight into the list. In mock mode the
 * answers come from /mocks/comment-status.json, and `?comments-tnc=1|0` and
 * `?comments-moderation=pre|post` override them for previewing each state.
 *
 * The total comment count is sent to the page as COUNT_EVENT ({ count }), which the content
 * toolbar shows, as on the live site.
 *
 * Authoring (two-column table, key | value). All keys optional:
 *   | Comments     |                                                      |
 *   | resource     | /content/newport/en/secure/rewards/games/leaderboard (default: this page) |
 *   | program-id   | 475 (default 79, the Lounge's)                       |
 *   | sort         | most_recent                                          |
 *   | title        | Comments                                             |
 *   | guidelines   | /secure/submission-guidelines.html                   |
 *   | filters      | no (hides the state filter and sort, as on the leaderboard) |
 *   | show-replies | no (replies start collapsed, as on the leaderboard)  |
 *   | terms        | T&C text shown in the accept panel (turns the check on) |
 *   | terms-title  | Panel heading (default "Terms & Conditions")          |
 *   | terms-label  | Checkbox label (default "I agree")                    |
 *   | terms-submit | Panel button (default "Submit")                       |
 */

import { resourcePathFor } from '../../scripts/ugc-api.js';

const API_ORIGIN = 'https://api.newport-pleasure.com';
const SITE_ORIGIN = 'https://www.newport-pleasure.com';
const SITE_KEY = 'newport';
export const COUNT_EVENT = 'comments:count';

/** Local dev server or an *.aem.page preview. */
function isDevHost() {
  const { hostname } = window.location;
  return ['localhost', '127.0.0.1'].includes(hostname) || hostname.endsWith('.aem.page');
}

/**
 * Turns author-supplied values into safe API settings: only the known API origin is used
 * (any origin on dev/preview hosts), and mock data is never chosen outside dev/preview.
 */
function resolveApiConfig(authored = {}) {
  const dev = isDevHost();
  let api = API_ORIGIN;
  if (authored.api) {
    try {
      const url = new URL(authored.api, window.location.href);
      if (url.origin === API_ORIGIN || dev) api = url.origin;
    } catch (e) { /* keep default */ }
  }
  const mode = dev && (authored.mode || '').toLowerCase() !== 'live' ? 'mock' : 'live';
  const siteKey = dev && authored['site-key'] ? authored['site-key'] : SITE_KEY;
  return { api, mode, siteKey };
}

/** GET JSON from the Newport API with the site's credentials and headers. */
async function apiGet({ api, siteKey }, path, params = {}, aemPath = '') {
  const url = new URL(path, api);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const resp = await fetch(url, {
    credentials: 'include',
    headers: { 'site-key': siteKey, 'x-aem-path': aemPath },
  });
  if (!resp.ok) throw new Error(`${path} ${resp.status}`);
  return resp.json();
}

/**
 * POST JSON to the Newport API. The payload shape comes from the live comments component;
 * the transport (JSON body) has not been verified against the live endpoint yet.
 */
async function apiPost({ api, siteKey }, path, body = {}, aemPath = '') {
  const resp = await fetch(new URL(path, api), {
    method: 'POST',
    credentials: 'include',
    headers: { 'site-key': siteKey, 'x-aem-path': aemPath, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!resp.ok) throw new Error(`${path} ${resp.status}`);
  return resp.json();
}

// Temporary: always use /mocks/*.json and never call the API.
// The API code paths below are kept intact; set this to false to use them again.
const MOCK_ONLY = true;

// without a resource row the comments belong to this page (its live AEM path), and the
// program is the Lounge's (79), as on the live lounge articles; the leaderboard names its own
const DEFAULTS = {
  resource: '',
  'program-id': '79',
  sort: 'most_recent',
  'mock-path': '/mocks',
  guidelines: '/secure/submission-guidelines.html',
  title: '',
  filters: 'yes',
  'show-replies': 'yes',
  terms: '',
  'terms-title': 'Terms & Conditions',
  'terms-label': 'I agree',
  'terms-submit': 'Submit',
};

const PAGE_SIZE = 10;
const MAX_LENGTH = 140;
// as on the live component: replies go two levels deep, five show at a time
const MAX_DEPTH = 2;
const REPLY_BATCH = 5;
const DEFAULT_AVATAR = '/content/dam/newport/website/profile/AEM_PROFILE-AVATARS_BIG-GREEN.png.thumb.png';
// the live site's thank-you message, shown while a comment waits for moderation
const THANK_YOU = 'Thanks for dropping us a comment! Check back later...';
const POSTED = 'Your comment has been posted.';
const LOAD_MARGIN = '400px';
const LIKES_KEY = 'userLikes';
const LABELS = {
  reply: 'Reply',
  showReplies: 'Show replies {0}',
  hideReplies: 'Hide Replies',
  moreReplies: 'View More Replies',
  moreComments: 'View More Comments',
  remaining: '{0} characters remaining',
};

const SORTS = [
  ['most_recent', 'Most Recent'],
  ['most_replied', 'Most Replied'],
  ['most_liked', 'Most Liked'],
];

const STATE_CODES = ('AL,AK,AR,AZ,CA,CO,CT,DC,DE,FL,GA,HI,IA,ID,IL,IN,KS,KY,LA,MA,MD,ME,MI,MN,MO,MS,'
  + 'MT,NC,NE,NH,NJ,NM,NV,NY,ND,OH,OK,OR,PA,RI,SC,SD,TN,TX,UT,VT,VA,WA,WI,WV,WY').split(',');
const STATE_NAMES = ('Alabama,Alaska,Arkansas,Arizona,California,Colorado,Connecticut,Washington D.C,'
  + 'Delaware,Florida,Georgia,Hawaii,Iowa,Idaho,Illinois,Indiana,Kansas,Kentucky,Louisiana,'
  + 'Massachusetts,Maryland,Maine,Michigan,Minnesota,Missouri,Mississippi,Montana,North Carolina,'
  + 'Nebraska,New Hampshire,New Jersey,New Mexico,Nevada,New York,North Dakota,Ohio,Oklahoma,'
  + 'Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,'
  + 'Virginia,Washington,Wisconsin,West Virginia,Wyoming').split(',');
const STATES = STATE_CODES.map((code, i) => [code, STATE_NAMES[i]]);

function readConfig(block) {
  const cfg = { ...DEFAULTS };
  [...block.children].forEach((row) => {
    const [k, v] = [...row.children].map((c) => c.textContent.trim());
    if (k) cfg[k.toLowerCase()] = v;
  });
  if (!cfg.resource) cfg.resource = resourcePathFor();
  return cfg;
}

const isOff = (value) => /^(no|false|off|0)$/i.test(String(value || '').trim());

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Comment text as plain text. The service may send entities ("&amp;") or markup; decoding
 * through a textarea never runs or loads anything, and the result is only ever set as text.
 */
export function plainText(value) {
  const decoder = document.createElement('textarea');
  decoder.innerHTML = String(value ?? '').replace(/<[^>]*>/g, '');
  return decoder.value;
}

/**
 * What a visitor's comment is sent as: plain text without markup, control characters or
 * emoji (the live component strips emoji too), with runs of spaces collapsed, up to the
 * character limit.
 */
export function cleanInput(value) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]|\uFE0F|\u200D/gu, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, MAX_LENGTH);
}

// Avatars live on the main site; accept only http(s) URLs.
function avatarUrl(path) {
  const fallback = new URL(DEFAULT_AVATAR, SITE_ORIGIN).href;
  try {
    const url = new URL(path || DEFAULT_AVATAR, SITE_ORIGIN);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : fallback;
  } catch (e) {
    return fallback;
  }
}

function avatarImage(path) {
  const img = el('img', 'comments-avatar');
  img.alt = '';
  img.width = 46;
  img.height = 46;
  img.loading = 'lazy';
  img.src = avatarUrl(path);
  img.addEventListener('error', () => {
    const fallback = avatarUrl(DEFAULT_AVATAR);
    if (img.src !== fallback) img.src = fallback;
  }, { once: true });
  return img;
}

// The API sends UTC ("2026-12-04 17:08:23"); show it in the reader's local time like the live page.
export function formatDate(value) {
  const date = new Date(`${String(value).replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return { text: '', iso: '' };
  const text = date.toLocaleString('en-US', {
    year: '2-digit', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }).replace(',', '');
  return { text, iso: date.toISOString() };
}

function stateOf(comment) {
  return String(comment.location || '').split(',').pop().trim()
    .toUpperCase();
}

// Same label rule as the live page: preferred (or first) name + last initial.
function profileName(p) {
  const first = String(p.preferredName || p.firstName || '').trim();
  const last = String(p.lastName || '').trim().charAt(0);
  return [first, last && `${last}.`].filter(Boolean).join(' ') || 'You';
}

function profileLocation(p) {
  return [p.city, p.state].map((v) => String(v || '').trim()).filter(Boolean).join(', ');
}

const likeLabel = (n) => `Like. ${n} ${n === 1 ? 'like' : 'likes'}`;
const remaining = (n) => LABELS.remaining.replace('{0}', n);

/** The visitor's likes, kept as the live site keeps them: "resource#commentId". */
function readLikes() {
  try {
    const list = JSON.parse(localStorage.getItem(LIKES_KEY) || '[]');
    return new Set(Array.isArray(list) ? list : []);
  } catch (e) {
    return new Set();
  }
}

function saveLikes(likes) {
  try {
    localStorage.setItem(LIKES_KEY, JSON.stringify([...likes]));
  } catch (e) { /* storage unavailable: the like lasts until reload */ }
}

// A toggle button + panel that closes on outside click or Escape.
function makeMenu(cls, label) {
  const wrap = el('div', `comments-menu ${cls}`);
  const toggle = el('button', 'comments-toggle', label);
  toggle.type = 'button';
  toggle.setAttribute('aria-haspopup', 'true');
  toggle.setAttribute('aria-expanded', 'false');
  const panel = el('div', 'comments-panel');
  panel.hidden = true;
  wrap.append(toggle, panel);

  const close = () => {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  };
  toggle.addEventListener('click', () => {
    const opening = panel.hidden;
    document.dispatchEvent(new CustomEvent('comments:close-menus'));
    panel.hidden = !opening;
    toggle.setAttribute('aria-expanded', String(opening));
  });
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) close(); });
  document.addEventListener('comments:close-menus', close);
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { close(); toggle.focus(); }
  });
  return {
    wrap, toggle, panel, close,
  };
}

function stateLabel(codes) {
  if (!codes.length) return 'All States';
  if (codes.length === 1) return STATES.find(([c]) => c === codes[0])?.[1] || codes[0];
  return `${codes.length} States`;
}

function buildStateMenu(onApply) {
  const menu = makeMenu('comments-state', 'All States');
  const form = el('form', 'comments-state-form');
  const list = el('ul', 'comments-state-list');
  const apply = el('button', 'comments-apply', 'Apply');
  apply.type = 'submit';
  form.append(list, apply);
  menu.panel.append(form);

  let working = new Set();
  let applied = [];

  const rows = [['ALL', 'All States'], ...STATES].map(([code, name]) => {
    const li = el('li');
    const label = el('label');
    const input = el('input');
    input.type = 'checkbox';
    input.value = code;
    label.append(input, el('span', '', name));
    li.append(label);
    list.append(li);
    return input;
  });

  const sync = () => rows.forEach((input) => {
    input.checked = input.value === 'ALL' ? working.size === 0 : working.has(input.value);
  });

  list.addEventListener('change', (e) => {
    const { value, checked } = e.target;
    if (value === 'ALL') working = new Set();
    else if (checked) working.add(value);
    else working.delete(value);
    sync();
  });

  menu.toggle.addEventListener('click', () => {
    working = new Set(applied); // discard unapplied changes when reopening
    sync();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    applied = [...working];
    menu.toggle.textContent = stateLabel(applied);
    menu.close();
    onApply(applied);
  });

  sync();
  const label = el('span', 'comments-filter-label', 'State');
  const wrap = el('div', 'comments-filter');
  wrap.append(label, menu.wrap);
  return wrap;
}

function buildSortMenu(initial, onSelect) {
  const current = SORTS.find(([v]) => v === initial) || SORTS[0];
  const menu = makeMenu('comments-sort', current[1]);
  const list = el('ul', 'comments-sort-list');
  const buttons = SORTS.map(([value, text]) => {
    const li = el('li');
    const button = el('button', '', text);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(value === current[0]));
    button.addEventListener('click', () => {
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      menu.toggle.textContent = text;
      menu.close();
      onSelect(value);
    });
    li.append(button);
    list.append(li);
    return button;
  });
  menu.panel.append(list);
  return menu.wrap;
}

/**
 * The Terms & Conditions panel, as a modal dialog. `ask()` opens it and resolves to true when
 * the visitor accepts, false when they cancel or close it.
 */
function buildTerms(cfg) {
  const dialog = el('dialog', 'comments-terms');
  dialog.setAttribute('aria-labelledby', 'comments-terms-title');
  const form = el('form', 'comments-terms-form');
  form.method = 'dialog';
  const title = el('h2', 'comments-terms-title', cfg['terms-title']);
  title.id = 'comments-terms-title';
  const text = el('div', 'comments-terms-text');
  cfg.terms.split(/\n{2,}/).forEach((para) => text.append(el('p', '', para.trim())));

  const check = el('label', 'comments-terms-check');
  const input = el('input', 'comments-terms-input');
  input.type = 'checkbox';
  check.append(input, el('span', '', cfg['terms-label']));
  const submit = el('button', 'comments-terms-submit', cfg['terms-submit']);
  submit.type = 'submit';
  submit.value = 'accept';
  submit.disabled = true;
  const cancel = el('button', 'comments-terms-cancel', 'Cancel');
  cancel.type = 'submit';
  cancel.value = 'cancel';
  form.append(title, text, check, submit, cancel);
  dialog.append(form);

  input.addEventListener('change', () => { submit.disabled = !input.checked; });

  function ask() {
    input.checked = false;
    submit.disabled = true;
    dialog.returnValue = '';
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'accept'), { once: true });
      dialog.showModal();
    });
  }
  return { dialog, ask };
}

/**
 * A compose box: the visitor's name, a textarea with its character count, Share and the
 * submission guidelines. Used for a new comment and for each reply. `submit(text)` resolves to
 * true when the text was taken (the box then empties), false to keep it.
 */
function buildCompose(profile, cfg, submit, { reply = false } = {}) {
  const section = el(reply ? 'div' : 'section', `comments-compose${reply ? ' comments-compose-reply' : ''}`);
  const user = el('div', 'comments-compose-user');
  user.append(avatarImage(profile.avatarPath || DEFAULT_AVATAR));
  user.append(el('span', 'comments-name', profileName(profile)));
  const where = profileLocation(profile);
  if (where) user.append(el('span', 'comments-location', where));

  const form = el('form', 'comments-form');
  const textarea = el('textarea', 'comments-input');
  textarea.name = 'body';
  textarea.maxLength = MAX_LENGTH;
  textarea.placeholder = 'Write a comment...';
  textarea.setAttribute('aria-label', reply ? 'Write a reply...' : 'Write a comment...');
  const counter = el('p', 'comments-counter', remaining(MAX_LENGTH));
  counter.setAttribute('aria-live', 'polite');
  const share = el('button', 'comments-share', 'Share');
  share.type = 'submit';
  share.disabled = true;
  const guidelines = el('a', 'comments-guidelines', 'Submission Guidelines');
  guidelines.href = cfg.guidelines;
  guidelines.target = '_blank';
  guidelines.rel = 'noopener';
  form.append(textarea, counter, share, guidelines);

  const sync = () => {
    counter.textContent = remaining(MAX_LENGTH - textarea.value.length);
    share.disabled = !cleanInput(textarea.value);
  };
  textarea.addEventListener('input', sync);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = cleanInput(textarea.value);
    if (!text || share.disabled) return;
    share.disabled = true;
    const ok = await submit(text);
    if (ok) {
      textarea.value = '';
      sync();
    } else {
      share.disabled = false;
    }
  });

  section.append(user, form);
  return { section, textarea };
}

export default function decorate(block) {
  const cfg = readConfig(block);
  const resolved = resolveApiConfig(cfg);
  const { api, siteKey } = resolved;
  const mode = MOCK_ONLY ? 'mock' : resolved.mode;
  const aemPath = window.location.pathname.replace(/\.html$/, '');
  const live = { api, siteKey };
  const resourcePath = `${cfg.resource}/jcr:content`;
  const showRepliesFirst = !isOff(cfg['show-replies']);

  let sort = SORTS.some(([v]) => v === cfg.sort) ? cfg.sort : SORTS[0][0];
  let states = [];
  let page = 0;
  let busy = false;
  let generation = 0;
  let mockStore = null;
  let total = null;
  let profile = null;
  let commentStatus = { showTncPopup: false, preModerated: true };
  let terms = null;
  const likes = readLikes();

  async function mockComments() {
    if (!mockStore) {
      const resp = await fetch(`${cfg['mock-path']}/comments.json`);
      if (!resp.ok) throw new Error(`mock comments ${resp.status}`);
      mockStore = [...((await resp.json()).comments || [])];
    }
    return mockStore;
  }

  /**
   * A page of top-level comments and their replies. Same query the live page sends: sortBy,
   * selectedStates ("all" or lowercase codes) and an offset of whole pages of top-level comments.
   */
  async function fetchPage(index) {
    const from = index * PAGE_SIZE;
    if (mode === 'mock') {
      const key = { most_liked: 'likes', most_replied: 'childCount' }[sort];
      const all = await mockComments();
      const top = all.filter((c) => !c.depth)
        .filter((c) => !states.length || states.includes(stateOf(c)))
        .sort((a, b) => (key ? (b[key] || 0) - (a[key] || 0) : 0)
          || String(b.dateCreated).localeCompare(String(a.dateCreated)));
      const pageTop = top.slice(from, from + PAGE_SIZE);
      const ids = new Set(pageTop.map((c) => c.id));
      // the replies of these comments, and their replies
      const replies = [];
      all.filter((c) => c.depth).sort((a, b) => a.depth - b.depth).forEach((c) => {
        if (ids.has(c.parentId)) { replies.push(c); ids.add(c.id); }
      });
      return { comments: [...pageTop, ...replies], hasMoreComments: from + PAGE_SIZE < top.length };
    }
    return apiGet(live, '/ugc/resource-comment-list', {
      resourcePath: cfg.resource,
      programId: cfg['program-id'],
      sortBy: sort,
      selectedStates: states.length ? states.map((s) => s.toLowerCase()).join(',') : 'all',
      offset: from,
    }, aemPath);
  }

  /** The total number of approved comments on the page. */
  async function fetchCount() {
    if (mode === 'mock') return (await mockComments()).length;
    const data = await apiGet(live, '/ugc/comment-count', {
      resourcePath: cfg.resource, programId: cfg['program-id'],
    }, aemPath);
    return Number((data?.data || data)?.count) || 0;
  }

  async function loadProfile() {
    try {
      if (mode === 'mock') {
        const resp = await fetch(`${cfg['mock-path']}/profile.json`);
        return resp.ok ? await resp.json() : null;
      }
      const data = await apiGet(live, '/profile/profile-info', {}, aemPath);
      return data?.data || data;
    } catch (e) {
      return null; // signed out: no compose box, replies or likes
    }
  }

  /**
   * Whether the visitor still has to accept the T&C, and whether new comments wait for
   * moderation. Mock: /mocks/comment-status.json, with URL overrides for previewing.
   * Live: comment-tnc-status (only where the block has the T&C panel, as on the live site)
   * and isProgramPreModerated; when either cannot be read, comments are treated as pending.
   */
  async function loadCommentStatus() {
    const result = { showTncPopup: false, preModerated: true };
    if (mode === 'mock') {
      try {
        const resp = await fetch(`${cfg['mock-path']}/comment-status.json`);
        if (resp.ok) Object.assign(result, await resp.json());
      } catch (e) { /* keep the defaults */ }
      const params = new URLSearchParams(window.location.search);
      if (params.has('comments-tnc')) result.showTncPopup = params.get('comments-tnc') === '1';
      if (params.has('comments-moderation')) result.preModerated = params.get('comments-moderation') !== 'post';
    } else {
      const [tnc, moderated] = await Promise.allSettled([
        cfg.terms ? apiGet(live, '/ugc/comment-tnc-status', { pagePath: cfg.resource }, aemPath) : null,
        apiGet(live, '/common/isProgramPreModerated', { programId: cfg['program-id'] }, aemPath),
      ]);
      if (tnc.status === 'fulfilled' && tnc.value) {
        result.showTncPopup = Boolean((tnc.value.data || tnc.value).showPopup);
      }
      if (moderated.status === 'fulfilled') {
        const value = moderated.value?.data ?? moderated.value;
        result.preModerated = value !== false && value !== 'false';
      }
    }
    return {
      showTncPopup: Boolean(result.showTncPopup),
      preModerated: Boolean(result.preModerated),
    };
  }

  /**
   * Posts a comment or a reply. Resolves to { pending: true } when it waits for moderation,
   * or { pending: false, comment } when it is published straight away.
   */
  async function postComment(content, { parent, termsAccepted }) {
    const parentId = parent ? parent.id : 0;
    const depth = parent ? (Number(parent.depth) || 0) + 1 : 0;
    const mine = {
      id: Date.now(),
      fullName: profileName(profile),
      preferredFullName: profileName(profile),
      location: profileLocation(profile).toUpperCase(),
      avatarPath: profile.avatarPath || DEFAULT_AVATAR,
      content,
      dateCreated: new Date().toISOString().slice(0, 19).replace('T', ' '),
      likes: 0,
      childCount: 0,
      parentId,
      depth,
    };
    if (mode === 'mock') {
      if (commentStatus.preModerated) return { pending: true };
      const store = await mockComments();
      store.unshift(mine);
      if (parent) parent.childCount = (Number(parent.childCount) || 0) + 1;
      return { pending: false, comment: mine };
    }
    const payload = {
      content,
      category: '',
      isBadgeEnabled: false,
      programId: cfg['program-id'],
      pagePath: cfg.resource,
      resourcePath,
      depth,
      eventNotificationEnabled: false,
      galleryEventNotificationEnabled: false,
      isPhotoCommentAllowed: false,
    };
    if (parent) payload.parentId = parentId;
    if (termsAccepted) payload.isTermsAccepted = true;
    const saved = await apiPost(live, '/ugc/comment-add', payload, aemPath);
    const data = saved?.data || saved;
    if (commentStatus.preModerated) return { pending: true };
    return { pending: false, comment: { ...mine, ...(data && typeof data === 'object' ? data : {}) } };
  }

  /** Likes or unlikes a comment: the count changes at once and goes back if the service fails. */
  async function toggleLike(button, comment) {
    const key = `${cfg.resource}#${comment.id}`;
    const liked = button.getAttribute('aria-pressed') !== 'true';
    const count = button.querySelector('.comments-like-count');
    const show = (on, n) => {
      button.setAttribute('aria-pressed', String(on));
      button.classList.toggle('comments-likes-liked', on);
      count.textContent = String(n);
      button.setAttribute('aria-label', likeLabel(n));
    };
    const before = Number(count.textContent) || 0;
    const after = Math.max(0, before + (liked ? 1 : -1));
    show(liked, after);
    try {
      if (mode !== 'mock') {
        await apiPost(live, '/ugc/like', {
          likeState: liked ? 'like' : 'unlike', pagePath: cfg.resource, resourcePath, id: comment.id,
        }, aemPath);
      }
      comment.likes = after;
      if (liked) likes.add(key); else likes.delete(key);
      saveLikes(likes);
    } catch (e) {
      show(!liked, before);
    }
  }

  block.textContent = '';
  if (cfg.title) block.append(el('h2', 'comments-title', cfg.title));

  const composeSlot = el('div', 'comments-compose-slot');
  const notice = el('p', 'comments-notice');
  notice.setAttribute('aria-live', 'polite');
  const toolbar = el('div', 'comments-toolbar');
  const list = el('ul', 'comments-list');
  const status = el('p', 'comments-status');
  status.setAttribute('aria-live', 'polite');
  const more = el('button', 'comments-more', LABELS.moreComments);
  more.type = 'button';
  more.hidden = true;
  let replyLookup = new Map();

  // the count goes on the body too (as on the live site), for blocks that render later
  function setTotal(count) {
    total = count;
    list.setAttribute('aria-label', `Comments: ${count}`);
    document.body.dataset.commentCount = String(count);
    document.dispatchEvent(new CustomEvent(COUNT_EVENT, { detail: { count } }));
  }

  function showNotice(target, text, type) {
    target.textContent = text;
    target.className = `comments-notice${type ? ` comments-notice-${type}` : ''}`;
  }

  /** Asks for the T&C when they are still to be accepted; false when the visitor declines. */
  async function acceptTerms() {
    if (!terms || !commentStatus.showTncPopup) return { ok: true, termsAccepted: false };
    if (!(await terms.ask())) return { ok: false };
    return { ok: true, termsAccepted: true };
  }

  // eslint-disable-next-line no-use-before-define
  const renderComment = (c) => buildComment(c);

  /** Shows a comment's replies, five more at a time from `start`. */
  function renderReplies(container, parent, { start = 0 } = {}) {
    const replies = replyLookup.get(parent.id) || [];
    const listEl = container.querySelector(':scope > .comments-replies');
    const button = container.querySelector(':scope > .comments-replies-more');
    replies.slice(start, start + REPLY_BATCH).forEach((r) => listEl.append(renderComment(r)));
    const shown = Math.min(replies.length, start + REPLY_BATCH);
    button.hidden = shown >= replies.length;
    button.dataset.shown = String(shown);
  }

  function setRepliesOpen(item, open) {
    const toggle = item.querySelector(':scope > .comments-body .comments-replies-toggle');
    const listEl = item.querySelector(':scope > .comments-replies');
    const moreButton = item.querySelector(':scope > .comments-replies-more');
    if (!toggle) return;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? LABELS.hideReplies : toggle.dataset.showLabel;
    listEl.hidden = !open;
    const all = (replyLookup.get(Number(item.dataset.id)) || []).length;
    moreButton.hidden = !open || (Number(moreButton.dataset.shown) || 0) >= all;
  }

  function repliesToggle(item, comment) {
    const count = (replyLookup.get(comment.id) || []).length;
    let toggle = item.querySelector(':scope > .comments-body .comments-replies-toggle');
    if (!count) { toggle?.remove(); return; }
    const label = LABELS.showReplies.replace('{0}', count);
    if (!toggle) {
      toggle = el('button', 'comments-reply comments-replies-toggle');
      toggle.type = 'button';
      toggle.setAttribute('aria-controls', item.querySelector(':scope > .comments-replies').id);
      toggle.addEventListener('click', () => {
        setRepliesOpen(item, toggle.getAttribute('aria-expanded') !== 'true');
      });
      item.querySelector(':scope > .comments-body .comments-actions').append(toggle);
    }
    toggle.dataset.showLabel = label;
    toggle.textContent = toggle.getAttribute('aria-expanded') === 'true' ? LABELS.hideReplies : label;
  }

  /** Opens (or closes) the Reply box of a comment. */
  function toggleReplyBox(item, comment, button) {
    const slot = item.querySelector(':scope > .comments-reply-slot');
    if (slot.querySelector('.comments-compose-reply')) {
      slot.replaceChildren();
      button.setAttribute('aria-expanded', 'false');
      return;
    }
    const replyNotice = el('p', 'comments-notice');
    replyNotice.setAttribute('aria-live', 'polite');
    const { section, textarea } = buildCompose(profile, cfg, async (text) => {
      showNotice(replyNotice, '');
      const accepted = await acceptTerms();
      if (!accepted.ok) return false;
      try {
        const result = await postComment(text, {
          parent: comment, termsAccepted: accepted.termsAccepted,
        });
        if (accepted.termsAccepted) commentStatus.showTncPopup = false;
        if (result.pending) {
          // as on the live site: the reply box gives way to the thank-you message
          slot.replaceChildren(replyNotice);
          showNotice(replyNotice, THANK_YOU, 'pending');
          button.setAttribute('aria-expanded', 'false');
          button.focus();
          return true;
        }
        const replies = replyLookup.get(comment.id) || [];
        replies.unshift(result.comment);
        replyLookup.set(comment.id, replies);
        item.querySelector(':scope > .comments-replies').prepend(renderComment(result.comment));
        repliesToggle(item, comment);
        setRepliesOpen(item, true);
        slot.replaceChildren(replyNotice);
        showNotice(replyNotice, POSTED, 'posted');
        button.setAttribute('aria-expanded', 'false');
        button.focus();
        setTotal((total || 0) + 1);
        return true;
      } catch (e) {
        showNotice(replyNotice, 'We could not post your reply. Please try again.', 'error');
        return false;
      }
    }, { reply: true });
    slot.replaceChildren(section, replyNotice);
    button.setAttribute('aria-expanded', 'true');
    textarea.focus();
  }

  function buildComment(c) {
    const item = el('li', `comments-item${c.depth ? ' comments-item-reply' : ''}`);
    item.dataset.id = c.id;
    item.dataset.depth = c.depth || 0;
    const body = el('div', 'comments-body');
    const head = el('div', 'comments-head');
    head.append(el('strong', 'comments-name', plainText(c.preferredFullName || c.fullName || 'Anonymous')));
    if (c.location) head.append(el('span', 'comments-location', plainText(c.location)));

    const when = formatDate(c.dateCreated);
    const time = el('time', 'comments-date', when.text);
    if (when.iso) time.setAttribute('datetime', when.iso);

    // the like toggle: the thumb and the count, as on the live page
    const count = Number(c.likes) || 0;
    const liked = likes.has(`${cfg.resource}#${c.id}`);
    const like = el('button', `comments-likes${liked ? ' comments-likes-liked' : ''}`);
    like.type = 'button';
    like.setAttribute('aria-pressed', String(liked));
    like.setAttribute('aria-label', likeLabel(count));
    const icon = el('span', 'comments-like-icon');
    icon.setAttribute('aria-hidden', 'true');
    like.append(icon, el('span', 'comments-like-count', String(count)));
    if (profile) like.addEventListener('click', () => toggleLike(like, c));
    else like.disabled = true;

    const meta = el('div', 'comments-actions');
    meta.append(like);
    if (profile && (Number(c.depth) || 0) < MAX_DEPTH) {
      const reply = el('button', 'comments-reply', LABELS.reply);
      reply.type = 'button';
      reply.setAttribute('aria-expanded', 'false');
      reply.addEventListener('click', () => toggleReplyBox(item, c, reply));
      meta.append(reply);
    }

    body.append(head, time, el('p', 'comments-text', plainText(c.content)), meta);
    item.append(avatarImage(c.avatarPath), body);

    if ((Number(c.depth) || 0) < MAX_DEPTH) {
      const slot = el('div', 'comments-reply-slot');
      const replies = el('ul', 'comments-replies');
      replies.id = `comments-replies-${c.id}`;
      const moreReplies = el('button', 'comments-replies-more', LABELS.moreReplies);
      moreReplies.type = 'button';
      moreReplies.hidden = true;
      moreReplies.addEventListener('click', () => {
        renderReplies(item, c, { start: Number(moreReplies.dataset.shown) || 0 });
      });
      item.append(slot, replies, moreReplies);
      renderReplies(item, c);
      repliesToggle(item, c);
      setRepliesOpen(item, showRepliesFirst);
    }
    return item;
  }

  async function load() {
    if (busy) return;
    busy = true;
    const mine = generation;
    more.hidden = true;
    status.textContent = 'Loading comments…';
    try {
      const data = await fetchPage(page);
      if (mine !== generation) return; // filters changed while this was in flight
      // the service answers { comments, hasMoreComments } or, on some programs, a plain array
      const items = (Array.isArray(data) ? data : data?.comments) || [];
      const top = items.filter((c) => !Number(c.depth) && !Number(c.parentId));
      items.filter((c) => Number(c.depth) || Number(c.parentId)).forEach((c) => {
        const siblings = replyLookup.get(c.parentId) || [];
        if (!siblings.some((s) => s.id === c.id)) siblings.push(c);
        replyLookup.set(c.parentId, siblings);
      });
      // a comment posted since the last page moves the offsets on: skip any already shown
      top.filter((c) => !list.querySelector(`:scope > .comments-item[data-id="${CSS.escape(String(c.id))}"]`))
        .forEach((c) => list.append(renderComment(c)));
      page += 1;
      const loaded = list.children.length;
      let hasMore = typeof data?.hasMoreComments === 'boolean'
        ? data.hasMoreComments : top.length >= PAGE_SIZE;
      // with the total known, View More stops once every comment is on the page
      if (total !== null && !states.length && typeof data?.hasMoreComments !== 'boolean') {
        hasMore = hasMore && loaded < total;
      }
      more.hidden = !hasMore || !top.length;
      status.textContent = loaded ? '' : 'No comments found.';
    } catch (e) {
      if (mine !== generation) return;
      status.textContent = 'Comments are unavailable right now.';
      more.hidden = page !== 0;
      more.textContent = page === 0 ? 'Try Again' : LABELS.moreComments;
    } finally {
      busy = false;
    }
  }

  function reload() {
    generation += 1;
    busy = false;
    page = 0;
    replyLookup = new Map();
    list.replaceChildren();
    more.textContent = LABELS.moreComments;
    load();
  }

  if (!isOff(cfg.filters)) {
    toolbar.append(
      buildStateMenu((codes) => { states = codes; reload(); }),
      buildSortMenu(sort, (value) => { sort = value; reload(); }),
    );
  }
  more.addEventListener('click', () => {
    more.textContent = LABELS.moreComments;
    load();
  });
  block.append(composeSlot, notice, toolbar, list, status, more);

  // the total shows on page load (in the article header or toolbar), before the list loads
  const counted = fetchCount().then((count) => setTotal(count)).catch(() => null);

  async function init() {
    const [signedIn, statusAnswer] = await Promise.all([
      loadProfile(), loadCommentStatus(), counted,
    ]);
    profile = signedIn;
    commentStatus = statusAnswer;
    terms = cfg.terms ? buildTerms(cfg) : null;
    if (terms) block.append(terms.dialog);
    if (profile) {
      composeSlot.append(buildCompose(profile, cfg, async (text) => {
        showNotice(notice, '');
        const accepted = await acceptTerms();
        if (!accepted.ok) return false; // cancelled: keep the text
        try {
          const result = await postComment(text, { termsAccepted: accepted.termsAccepted });
          if (accepted.termsAccepted) commentStatus.showTncPopup = false;
          if (result.pending) {
            showNotice(notice, THANK_YOU, 'pending');
          } else {
            list.prepend(renderComment(result.comment));
            showNotice(notice, POSTED, 'posted');
            setTotal((total || 0) + 1);
          }
          return true;
        } catch (e) {
          showNotice(notice, 'We could not post your comment. Please try again.', 'error');
          return false;
        }
      }).section);
    }
    load();
  }

  // Below-the-fold content: fetch only when the block is about to be seen.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        init();
      }
    }, { rootMargin: LOAD_MARGIN });
    observer.observe(block);
  } else {
    init();
  }
}
