/*
 * Leaderboard block (Edge Delivery Services)
 *
 * Mirrors the flow of the live page:
 *   1. GET games-by-brand?gameId=<n>      -> versions for the selected game tab
 *   2. GET leaderboard?gameVersion=<id>   -> { leaderboardAlltimes, leaderboardThisWeek,
 *                                              leaderboardTopPlayers, gameWins, maxScore }
 *   3. GET profile                        -> builds the "(YOU)" label
 *
 * Authoring (two-column table, key | value). All keys optional:
 *   | Leaderboard    |                                   |
 *   | mode           | mock                              |  (mock | live)
 *   | games          | Color Flash:4, Shape Drop:3, Rhythm Beat:2 |
 *   | api            | https://api.example.com           |  (live mode base URL)
 *   | mock-path      | /mocks                            |
 *   | rows           | 10                                |
 *   | title / description / play-label / play-link        |
 */

const DEFAULTS = {
  mode: 'live',
  games: 'Color Flash:4, Shape Drop:3, Rhythm Beat:2',
  api: 'https://api.newport-pleasure.com',
  'site-key': 'newport',
  'mock-path': '/mocks',
  rows: '24',
  title: 'Claim Your Spot',
  description: 'Every game is another shot at a new personal best. Keep playing, climb the leaderboard, and earn your spot in the winner’s circle.',
  'play-label': 'Play Game',
  'play-link': '/secure/promotions.html',
};

const TABLES = [
  {
    key: 'leaderboardAlltimes', title: 'All Time High Score', col: 'Score', value: 'score', empty: 'No all-time scores available',
  },
  {
    key: 'leaderboardThisWeek', title: 'This Week’s High Scores', col: 'Score', value: 'score', empty: 'No weekly scores available',
  },
  {
    key: 'leaderboardTopPlayers', title: 'Top Loyal Players', col: 'Plays', value: 'numberOfPlays', empty: 'No loyal players data available',
  },
];

const API_ORIGIN = new URL(DEFAULTS.api).origin;
const IS_DEV = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  || window.location.hostname.endsWith('.aem.page');

function readConfig(block) {
  const cfg = { ...DEFAULTS };
  [...block.children].forEach((row) => {
    const [k, v] = [...row.children].map((c) => c.textContent.trim());
    if (k) cfg[k.toLowerCase()] = v;
  });

  // Credentialed requests: only talk to the known API origin (any host in dev).
  // Mock mode is for local/preview only; the site key is not author-controlled.
  try {
    const { origin } = new URL(cfg.api, window.location.href);
    if (origin !== API_ORIGIN && !IS_DEV) cfg.api = DEFAULTS.api;
  } catch (e) { cfg.api = DEFAULTS.api; }
  // Local/preview hosts default to the mock JSON; author `mode | live` to hit the real API.
  const authoredMode = [...block.children].some(
    (row) => row.firstElementChild?.textContent.trim().toLowerCase() === 'mode',
  );
  if (IS_DEV && !authoredMode) cfg.mode = 'mock';
  if (cfg.mode === 'mock' && !IS_DEV) cfg.mode = 'live';
  if (!IS_DEV) cfg['site-key'] = DEFAULTS['site-key'];

  // Only same-site paths or http(s) URLs; blocks javascript: and friends.
  try {
    const link = new URL(cfg['play-link'], window.location.href);
    if (!['http:', 'https:'].includes(link.protocol)) cfg['play-link'] = DEFAULTS['play-link'];
  } catch (e) { cfg['play-link'] = DEFAULTS['play-link']; }
  return cfg;
}

function makeApi(cfg) {
  if (cfg.mode === 'live') {
    // Live endpoints are authenticated; credentials/headers are the site's concern.
    const get = async (path, params) => {
      const url = new URL(path, cfg.api);
      Object.entries(params || {}).forEach(([k, v]) => url.searchParams.set(k, v));
      const resp = await fetch(url, {
        credentials: 'include',
        headers: { 'site-key': cfg['site-key'], 'x-aem-path': '/secure/rewards/games/leaderboard' },
      });
      if (!resp.ok) throw new Error(`${path} ${resp.status}`);
      return resp.json();
    };
    return {
      versions: (gameId) => get('/games/v2/get-games-by-brand', { gameId }),
      leaderboard: (gameVersion) => get('/games/V2/leaderboard', { gameVersion }),
      profile: () => get('/profile/profile-info'),
    };
  }
  // Mock mode: same response shapes, served from static JSON.
  const load = async (file) => {
    const resp = await fetch(`${cfg['mock-path']}/${file}`);
    if (!resp.ok) throw new Error(`mock ${file} ${resp.status}`);
    return resp.json();
  };
  return {
    versions: async (gameId) => (await load('games.json'))[gameId] || [],
    leaderboard: async (gameVersion) => (await load('leaderboard.json'))[gameVersion] || null,
    profile: () => load('profile.json'),
  };
}

// Same label rule as the live page: preferredName, else first name + last initial.
export function playerLabel(p) {
  if (!p) return '';
  const pref = String(p.preferredName || '').trim();
  const first = String(p.firstName || '').trim();
  const last = String(p.lastName || '').trim();
  const name = pref || [first, last.charAt(0)].filter(Boolean).join(' ');
  const label = [name, String(p.city || '').trim(), String(p.state || '').trim()].filter(Boolean).join(', ');
  return label ? `${label} (YOU)` : '';
}

// If the user is not already first in the list, prepend a placeholder row with 0.
export function withCurrentUser(rows, valueKey, label) {
  const list = Array.isArray(rows) ? rows : [];
  if (list[0]?.isCurrentUser === true || !label) return list;
  return [{ displayName: label, [valueKey]: 0, isCurrentUser: true }, ...list];
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Custom scrollbar: the native one is hidden, a thumb tracks the body scroll.
function bindScrollbar(scroll, bar, thumb) {
  const update = () => {
    const { clientHeight, scrollHeight, scrollTop } = scroll;
    if (scrollHeight <= clientHeight) { bar.style.visibility = 'hidden'; return; }
    bar.style.visibility = 'visible';
    const h = Math.max(24, Math.round(bar.clientHeight * (clientHeight / scrollHeight)));
    const max = bar.clientHeight - h;
    thumb.style.height = `${h}px`;
    thumb.style.transform = `translateY(${Math.round((scrollTop / (scrollHeight - clientHeight)) * max)}px)`;
  };
  scroll.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  return update;
}

let selectCount = 0;

// Custom dropdown (matches the live page): the native <select> stays as the source of truth
// (hidden), a button + listbox renders the green option list that native popups can't style.
function enhanceSelect(select, label) {
  selectCount += 1;
  const id = `leaderboard-select-${selectCount}`;
  const wrap = el('div', 'leaderboard-select');
  const trigger = el('button', 'leaderboard-select-trigger');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-label', label);
  const value = el('span', 'leaderboard-select-value');
  trigger.append(value);
  const list = el('ul', 'leaderboard-select-options');
  list.id = id;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', label);
  list.hidden = true;
  trigger.setAttribute('aria-controls', id);
  select.classList.add('leaderboard-select-native');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  wrap.append(select, trigger, list);

  let active = 0;
  const items = () => [...list.children];
  const isOpen = () => !list.hidden;

  function setActive(i) {
    const all = items();
    if (!all.length) return;
    active = Math.max(0, Math.min(i, all.length - 1));
    all.forEach((li, n) => li.classList.toggle('is-active', n === active));
    trigger.setAttribute('aria-activedescendant', all[active].id);
    all[active].scrollIntoView({ block: 'nearest' });
  }

  function close() {
    list.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
  }

  function open() {
    if (!items().length) return;
    list.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    setActive(select.selectedIndex);
  }

  function refresh() {
    list.replaceChildren(...[...select.options].map((o, n) => {
      const li = el('li', '', o.text);
      li.id = `${id}-${n}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(n === select.selectedIndex));
      return li;
    }));
    value.textContent = select.selectedOptions[0]?.text || '';
  }

  function choose(i) {
    if (i < 0 || i >= select.options.length) return;
    const changed = select.selectedIndex !== i;
    select.selectedIndex = i;
    refresh();
    close();
    trigger.focus();
    if (changed) select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  trigger.addEventListener('click', () => (isOpen() ? close() : open()));
  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen()) open();
      else setActive(active + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isOpen()) choose(active); else open();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      close();
    }
  });
  list.addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (li) choose(items().indexOf(li));
  });
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) close(); });

  refresh();
  return { wrap, refresh };
}

function buildSection(def) {
  const section = el('section', 'leaderboard-table');
  const head = document.createElement('table');
  head.className = 'leaderboard-head';
  head.setAttribute('aria-hidden', 'true');
  head.innerHTML = `<colgroup><col class="c-name"><col class="c-value"></colgroup><thead><tr><th>Name</th><th>${def.col}</th></tr></thead>`;
  const area = el('div', 'leaderboard-scroll-area');
  const scroll = el('div', 'leaderboard-scroll');
  const body = document.createElement('table');
  body.setAttribute('aria-label', `${def.title} leaderboard`);
  body.innerHTML = `<colgroup><col class="c-name"><col class="c-value"></colgroup><thead class="leaderboard-sr-only"><tr><th scope="col">Name</th><th scope="col">${def.col}</th></tr></thead>`;
  const tbody = document.createElement('tbody');
  body.append(tbody);
  scroll.append(body);
  const bar = el('div', 'leaderboard-scrollbar');
  bar.setAttribute('aria-hidden', 'true');
  const thumb = el('div', 'leaderboard-scrollbar-thumb');
  bar.append(thumb);
  area.append(scroll, bar);
  section.append(el('h3', '', def.title), head, area);
  const update = bindScrollbar(scroll, bar, thumb);
  return { section, tbody, update };
}

function fillRows(tbody, def, data, label, limit) {
  const rows = withCurrentUser(data?.[def.key], def.value, label).slice(0, limit);
  tbody.replaceChildren();
  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = el('td', '', def.empty);
    td.colSpan = 2;
    tr.append(td);
    tbody.append(tr);
    return;
  }
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    if (r.isCurrentUser) tr.classList.add('is-you');
    tr.append(el('td', '', r.displayName || 'Unknown Player'), el('td', '', r[def.value] ?? '--'));
    tbody.append(tr);
  });
}

export default async function decorate(block) {
  const cfg = readConfig(block);
  const api = makeApi(cfg);
  const limit = parseInt(cfg.rows, 10) || 24;
  const games = cfg.games.split(',').map((g) => {
    const [name, id] = g.split(':').map((x) => x.trim());
    return { name, id };
  }).filter((g) => g.name && g.id);

  block.textContent = '';
  const selector = el('div', 'leaderboard-selector');
  const gameSelect = el('select');
  const gameDropdown = enhanceSelect(gameSelect, 'Select leaderboard game');
  selector.append(gameDropdown.wrap);

  const header = el('div', 'leaderboard-header');
  header.append(el('h2', '', cfg.title), el('p', '', cfg.description));

  const panel = el('div', 'leaderboard-panel');
  const versionWrap = el('div', 'leaderboard-version');
  versionWrap.hidden = true;
  const select = el('select');
  const versionDropdown = enhanceSelect(select, 'Game version');
  versionWrap.append(versionDropdown.wrap);

  const stats = el('div', 'leaderboard-stats');
  const best = el('span', 'leaderboard-stat-value', '--');
  const plays = el('span', 'leaderboard-stat-value', '--');
  [[best, 'Your Personal Best'], [plays, 'Plays Completed By You']].forEach(([v, l]) => {
    const stat = el('div', 'leaderboard-stat');
    stat.append(v, el('span', 'leaderboard-stat-label', l));
    stats.append(stat);
  });

  const tablesWrap = el('div', 'leaderboard-tables');
  const built = TABLES.map((def) => ({ def, ...buildSection(def) }));
  built.forEach((b) => tablesWrap.append(b.section));
  const status = el('p', 'leaderboard-status');
  status.setAttribute('aria-live', 'polite');
  panel.append(versionWrap, stats, tablesWrap, status);

  const content = el('div', 'leaderboard-content');
  content.append(panel);
  const play = el('p', 'leaderboard-play');
  const playLink = el('a', 'leaderboard-play-cta', cfg['play-label']);
  playLink.href = cfg['play-link'];
  play.append(playLink);
  block.append(selector, header, content, play);

  let profileLabel = '';
  let lastData = null;
  let gameReq = 0;
  let versionReq = 0;

  function render(data) {
    lastData = data;
    best.textContent = data?.maxScore ?? '--';
    plays.textContent = data?.gameWins ?? '--';
    built.forEach((b) => { fillRows(b.tbody, b.def, data, profileLabel, limit); b.update(); });
  }

  async function showVersion(version) {
    versionReq += 1;
    const req = versionReq;
    status.textContent = 'Loading…';
    try {
      const data = await api.leaderboard(version);
      if (req !== versionReq) return; // a newer selection superseded this one
      render(data);
      status.textContent = data ? '' : 'No leaderboard data available';
    } catch (e) {
      if (req !== versionReq) return;
      render(null);
      status.textContent = 'Leaderboard is unavailable right now.';
    }
  }

  async function showGame(game) {
    gameReq += 1;
    versionReq += 1; // invalidate any in-flight version request for the old game
    const req = gameReq;
    status.textContent = 'Loading…';
    try {
      const list = await api.versions(game.id);
      if (req !== gameReq) return;
      const versions = list
        .flatMap((g) => g.versions || [])
        .filter((v) => v.version && v.versionName);
      select.replaceChildren(...versions.map((v) => new Option(v.versionName, v.version)));
      versionDropdown.refresh();
      versionWrap.hidden = versions.length < 2; // single version: picker stays hidden
      if (versions.length) await showVersion(versions[0].version);
      else { render(null); status.textContent = 'No game versions found'; }
    } catch (e) {
      if (req !== gameReq) return;
      render(null);
      status.textContent = 'Leaderboard is unavailable right now.';
    }
  }

  render(null);
  // Profile only adds the "(YOU)" row: never block the leaderboard on it.
  api.profile()
    .then((p) => { profileLabel = playerLabel(p); render(lastData); })
    .catch(() => { /* signed out: no (YOU) row */ });
  select.addEventListener('change', () => showVersion(select.value));
  games.forEach((g) => gameSelect.append(new Option(g.name, g.id)));
  gameDropdown.refresh();
  gameSelect.addEventListener('change', () => showGame(games.find((g) => g.id === gameSelect.value)));
  if (games.length) showGame(games[0]);
}
