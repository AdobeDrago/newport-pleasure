/*
 * Comments block (Edge Delivery Services)
 *
 * Mirrors the live comments component: a compose box, a state filter, a sort menu and an
 * offset-paged list of top-level comments with "View More Comments".
 *
 * Live endpoints (kept in the code, currently switched off by MOCK_ONLY):
 *   GET  ugc/resource-comment-list?resourcePath&programId&sortBy&selectedStates&offset
 *   POST ugc/comment-add { content, programId, pagePath, resourcePath, isTermsAccepted?, ... }
 *   GET  profile/profile-info
 *   GET  ugc/comment-tnc-status?pagePath -> { showPopup }       (not wired yet: part 2)
 *   GET  common/isProgramPreModerated?programId -> boolean      (not wired yet: part 2)
 *
 * Terms & Conditions: when the block has a `terms` row, Share first asks the visitor to accept
 * them if they have not yet (as on the live site, the check only runs where the component has
 * the T&C panel). After posting, a pre-moderated program shows the "pending review" notice;
 * otherwise the comment goes straight into the list. In mock mode both answers come from
 * /mocks/comment-status.json, and `?comments-tnc=1|0` and `?comments-moderation=pre|post`
 * override them for previewing each state.
 *
 * Authoring (two-column table, key | value). All keys optional:
 *   | Comments     |                                                      |
 *   | resource     | /content/newport/en/secure/rewards/games/leaderboard |
 *   | program-id   | 475                                                  |
 *   | sort         | most_recent                                          |
 *   | title        | Comments                                             |
 *   | guidelines   | /secure/submission-guidelines.html                   |
 *   | terms        | T&C text shown in the accept panel (turns the check on) |
 *   | terms-title  | Panel heading (default "Terms & Conditions")          |
 *   | terms-label  | Checkbox label (default "I agree")                    |
 *   | terms-submit | Panel button (default "Submit")                       |
 */

const API_ORIGIN = 'https://api.newport-pleasure.com';
const SITE_ORIGIN = 'https://www.newport-pleasure.com';
const SITE_KEY = 'newport';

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

const DEFAULTS = {
  resource: '/content/newport/en/secure/rewards/games/leaderboard',
  'program-id': '475',
  sort: 'most_recent',
  'mock-path': '/mocks',
  guidelines: '/secure/submission-guidelines.html',
  title: '',
  terms: '',
  'terms-title': 'Terms & Conditions',
  'terms-label': 'I agree',
  'terms-submit': 'Submit',
};

const PAGE_SIZE = 10;
const MAX_LENGTH = 140;
const DEFAULT_AVATAR = '/content/dam/newport/website/profile/AEM_PROFILE-AVATARS_BIG-GREEN.png.thumb.png';
// the live site's thank-you message, shown while a comment waits for moderation
const THANK_YOU = 'Thanks for dropping us a comment! Check back later...';
const LOAD_MARGIN = '400px';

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
  return cfg;
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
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

function renderComment(c) {
  const item = el('li', 'comments-item');
  const body = el('div', 'comments-body');
  const head = el('div', 'comments-head');
  head.append(el('strong', 'comments-name', c.preferredFullName || c.fullName || 'Anonymous'));
  if (c.location) head.append(el('span', 'comments-location', c.location));

  const when = formatDate(c.dateCreated);
  const time = el('time', 'comments-date', when.text);
  if (when.iso) time.setAttribute('datetime', when.iso);

  const likes = Number(c.likes) || 0;
  const count = el('p', 'comments-likes', String(likes));
  count.setAttribute('aria-label', `${likes} ${likes === 1 ? 'like' : 'likes'}`);
  // "1 • Reply", as on the live page; replying is not wired yet (static look only)
  const reply = el('button', 'comments-reply', 'Reply');
  reply.type = 'button';
  const meta = el('div', 'comments-actions');
  meta.append(count, reply);

  body.append(head, time, el('p', 'comments-text', c.content || ''), meta);
  item.append(avatarImage(c.avatarPath), body);
  return item;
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

function buildCompose(profile, cfg, submit) {
  const section = el('section', 'comments-compose');
  const user = el('div', 'comments-compose-user');
  user.append(avatarImage(DEFAULT_AVATAR));
  user.append(el('span', 'comments-name', profileName(profile)));
  const where = profileLocation(profile);
  if (where) user.append(el('span', 'comments-location', where));

  const form = el('form', 'comments-form');
  const textarea = el('textarea', 'comments-input');
  textarea.name = 'body';
  textarea.maxLength = MAX_LENGTH;
  textarea.placeholder = 'Write a comment...';
  textarea.setAttribute('aria-label', 'Write a comment...');
  const counter = el('p', 'comments-counter', `${MAX_LENGTH} characters remaining`);
  const share = el('button', 'comments-share', 'Share');
  share.type = 'submit';
  share.disabled = true;
  const guidelines = el('a', 'comments-guidelines', 'Submission Guidelines');
  guidelines.href = cfg.guidelines;
  form.append(textarea, counter, share, guidelines);

  textarea.addEventListener('input', () => {
    counter.textContent = `${MAX_LENGTH - textarea.value.length} characters remaining`;
    share.disabled = !textarea.value.trim();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = textarea.value.trim();
    if (!text || share.disabled) return;
    share.disabled = true;
    const ok = await submit(text);
    if (ok) {
      textarea.value = '';
      counter.textContent = `${MAX_LENGTH} characters remaining`;
    } else {
      share.disabled = false;
    }
  });

  section.append(user, form);
  return section;
}

export default function decorate(block) {
  const cfg = readConfig(block);
  const resolved = resolveApiConfig(cfg);
  const { api, siteKey } = resolved;
  const mode = MOCK_ONLY ? 'mock' : resolved.mode;
  const aemPath = window.location.pathname.replace(/\.html$/, '');
  const live = { api, siteKey };

  let sort = SORTS.some(([v]) => v === cfg.sort) ? cfg.sort : SORTS[0][0];
  let states = [];
  let offset = 0;
  let busy = false;
  let generation = 0;
  let mockStore = null;

  async function mockComments() {
    if (!mockStore) {
      const resp = await fetch(`${cfg['mock-path']}/comments.json`);
      if (!resp.ok) throw new Error(`mock comments ${resp.status}`);
      mockStore = [...((await resp.json()).comments || [])];
    }
    return mockStore;
  }

  // Same query the live page sends: sortBy, selectedStates ("all" or lowercase codes), offset.
  async function fetchPage(from) {
    if (mode === 'mock') {
      const key = { most_liked: 'likes', most_replied: 'childCount' }[sort];
      const all = (await mockComments())
        .filter((c) => !states.length || states.includes(stateOf(c)))
        .sort((a, b) => (key ? (b[key] || 0) - (a[key] || 0) : 0)
          || String(b.dateCreated).localeCompare(String(a.dateCreated)));
      return {
        comments: all.slice(from, from + PAGE_SIZE),
        hasMoreComments: from + PAGE_SIZE < all.length,
      };
    }
    return apiGet(live, '/ugc/resource-comment-list', {
      resourcePath: cfg.resource,
      programId: cfg['program-id'],
      sortBy: sort,
      selectedStates: states.length ? states.map((s) => s.toLowerCase()).join(',') : 'all',
      offset: from,
    }, aemPath);
  }

  async function loadProfile() {
    try {
      if (mode === 'mock') {
        const resp = await fetch(`${cfg['mock-path']}/profile.json`);
        return resp.ok ? await resp.json() : null;
      }
      return await apiGet(live, '/profile/profile-info', {}, aemPath);
    } catch (e) {
      return null; // signed out: no compose box
    }
  }

  /**
   * Whether the visitor still has to accept the T&C, and whether new comments wait for
   * moderation. Mock: /mocks/comment-status.json, with URL overrides for previewing.
   * Live: not wired yet (part 2), so no T&C prompt and every comment is treated as pending.
   */
  async function loadCommentStatus() {
    const status = { showTncPopup: false, preModerated: true };
    if (mode === 'mock') {
      try {
        const resp = await fetch(`${cfg['mock-path']}/comment-status.json`);
        if (resp.ok) Object.assign(status, await resp.json());
      } catch (e) { /* keep the defaults */ }
      const params = new URLSearchParams(window.location.search);
      if (params.has('comments-tnc')) status.showTncPopup = params.get('comments-tnc') === '1';
      if (params.has('comments-moderation')) status.preModerated = params.get('comments-moderation') !== 'post';
    }
    return {
      showTncPopup: Boolean(status.showTncPopup),
      preModerated: Boolean(status.preModerated),
    };
  }

  /**
   * Posts a comment. Resolves to { pending: true } when it waits for moderation, or
   * { pending: false, comment } when it is published straight away.
   */
  async function postComment(content, profile, { termsAccepted, preModerated }) {
    if (mode === 'mock') {
      if (preModerated) return { pending: true };
      const store = await mockComments();
      store.unshift({
        id: Date.now(),
        fullName: profileName(profile),
        preferredFullName: profileName(profile),
        location: profileLocation(profile).toUpperCase(),
        avatarPath: DEFAULT_AVATAR,
        content,
        dateCreated: new Date().toISOString().slice(0, 19).replace('T', ' '),
        likes: 0,
        childCount: 0,
        parentId: 0,
        depth: 0,
      });
      return { pending: false, comment: store[0] };
    }
    const payload = {
      content,
      category: '',
      isBadgeEnabled: false,
      programId: cfg['program-id'],
      pagePath: cfg.resource,
      resourcePath: `${cfg.resource}/jcr:content`,
      eventNotificationEnabled: false,
      galleryEventNotificationEnabled: false,
      isPhotoCommentAllowed: false,
    };
    if (termsAccepted) payload.isTermsAccepted = true;
    const saved = await apiPost(live, '/ugc/comment-add', payload, aemPath);
    return preModerated ? { pending: true } : { pending: false, comment: saved?.data || saved };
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
  const more = el('button', 'comments-more', 'View More Comments');
  more.type = 'button';
  more.hidden = true;

  async function load() {
    if (busy) return;
    busy = true;
    const mine = generation;
    more.hidden = true;
    status.textContent = 'Loading comments…';
    try {
      const data = await fetchPage(offset);
      if (mine !== generation) return; // filters changed while this was in flight
      // the service answers { comments, hasMoreComments } or, on some programs, a plain array
      const page = (Array.isArray(data) ? data : data?.comments) || [];
      const hasMore = typeof data?.hasMoreComments === 'boolean'
        ? data.hasMoreComments : page.length >= PAGE_SIZE;
      page.filter((c) => !c.parentId).forEach((c) => list.append(renderComment(c)));
      offset += page.length;
      more.hidden = !hasMore || !page.length;
      status.textContent = list.children.length ? '' : 'No comments found.';
    } catch (e) {
      if (mine !== generation) return;
      status.textContent = 'Comments are unavailable right now.';
      more.hidden = offset !== 0;
      more.textContent = offset === 0 ? 'Try Again' : 'View More Comments';
    } finally {
      busy = false;
    }
  }

  function reload() {
    generation += 1;
    busy = false;
    offset = 0;
    list.replaceChildren();
    more.textContent = 'View More Comments';
    load();
  }

  toolbar.append(
    buildStateMenu((codes) => { states = codes; reload(); }),
    buildSortMenu(sort, (value) => { sort = value; reload(); }),
  );
  more.addEventListener('click', () => {
    more.textContent = 'View More Comments';
    load();
  });
  block.append(composeSlot, notice, toolbar, list, status, more);

  function showNotice(text, type) {
    notice.textContent = text;
    notice.className = `comments-notice${type ? ` comments-notice-${type}` : ''}`;
  }

  async function init() {
    const [profile, commentStatus] = await Promise.all([loadProfile(), loadCommentStatus()]);
    const terms = cfg.terms ? buildTerms(cfg) : null;
    if (terms) block.append(terms.dialog);
    if (profile) {
      composeSlot.append(buildCompose(profile, cfg, async (text) => {
        showNotice('');
        let termsAccepted = false;
        if (terms && commentStatus.showTncPopup) {
          if (!(await terms.ask())) return false; // cancelled: keep the text
          termsAccepted = true;
        }
        try {
          const result = await postComment(text, profile, {
            termsAccepted, preModerated: commentStatus.preModerated,
          });
          if (termsAccepted) commentStatus.showTncPopup = false;
          if (result.pending) {
            showNotice(THANK_YOU, 'pending');
          } else if (mode === 'mock') {
            reload();
          } else if (result.comment) {
            list.prepend(renderComment(result.comment));
          }
          return true;
        } catch (e) {
          showNotice('We could not post your comment. Please try again.', 'error');
          return false;
        }
      }));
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
