const DEFAULT_SOURCE = '/mocks/gallery.json';
const DEFAULT_INITIAL = 6;
const DEFAULT_MORE = 3;
const SORTS = [
  { value: 'date', label: 'Most Recent' },
  { value: 'votes', label: 'Most Liked' },
  { value: 'most_commented', label: 'Most Commented' },
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function readConfig(block) {
  const config = {};
  [...block.children].forEach((row) => {
    const [keyCell, valueCell] = [...row.children];
    if (keyCell && valueCell) config[keyCell.textContent.trim().toLowerCase()] = valueCell;
  });
  return config;
}

function configText(config, key, fallback) {
  const value = config[key] && config[key].textContent.trim();
  return value || fallback;
}

function configNumber(config, key, fallback) {
  const value = parseInt(configText(config, key, ''), 10);
  return value > 0 ? value : fallback;
}

/**
 * Gallery entries from a JSON source: an EDS sheet (`{ data: [...] }`) or a plain array.
 * Rows need `id` and `image`; `name`, `location`, `state`, `description`, `likes`,
 * `comments` and `date` are optional.
 * @param {string} source URL of the JSON
 */
async function loadEntries(source) {
  const resp = await fetch(source);
  if (!resp.ok) throw new Error(`${source} ${resp.status}`);
  const json = await resp.json();
  const rows = Array.isArray(json) ? json : json?.data;
  return (Array.isArray(rows) ? rows : []).filter((row) => row?.id && row?.image);
}

function sortEntries(entries, sort) {
  const key = { votes: 'likes', most_commented: 'comments' }[sort];
  const byDate = (a, b) => String(b.date || '').localeCompare(String(a.date || ''));
  const byCount = (a, b) => (key ? (Number(b[key]) || 0) - (Number(a[key]) || 0) : 0);
  return [...entries].sort((a, b) => byCount(a, b) || byDate(a, b));
}

function countButton(type, count, label) {
  const button = el('button', `gallery-count gallery-${type}`);
  button.type = 'button';
  button.setAttribute('aria-label', `${label}: ${count}`);
  const icon = el('span', `ugc-icon ugc-icon-${type === 'like' ? 'like' : 'comment'}`);
  icon.setAttribute('aria-hidden', 'true');
  const text = el('span', 'gallery-count-label', label);
  const value = el('span', 'gallery-count-value', count);
  // like sits left (label, icon, count), comment sits right (label, count, icon)
  if (type === 'like') button.append(text, icon, value);
  else button.append(text, value, icon);
  return button;
}

function buildCard(entry, config) {
  const li = el('li', 'gallery-item');
  const image = el('div', 'gallery-image');
  const img = el('img');
  img.src = entry.image;
  img.alt = entry.name || '';
  img.loading = 'lazy';
  image.append(img);

  const body = el('div', 'gallery-body');
  const counts = el('div', 'gallery-counts');
  if (config.likes) {
    const like = countButton('like', Number(entry.likes) || 0, 'Like');
    like.setAttribute('aria-pressed', 'false');
    like.addEventListener('click', () => {
      const liked = like.getAttribute('aria-pressed') !== 'true';
      const value = like.querySelector('.gallery-count-value');
      const count = Math.max(0, Number(value.textContent) + (liked ? 1 : -1));
      value.textContent = count;
      like.setAttribute('aria-pressed', String(liked));
      like.setAttribute('aria-label', `Like: ${count}`);
    });
    counts.append(like);
  }
  if (config.comments) counts.append(countButton('comment', Number(entry.comments) || 0, 'Comment'));

  const title = el('div', 'gallery-title');
  title.append(el('span', 'gallery-submitted', config.submittedBy));
  if (entry.name) title.append(el('h5', 'gallery-name', entry.name));
  if (entry.location) title.append(el('span', 'gallery-location', entry.location));

  body.append(counts, title);
  if (entry.description) body.append(el('p', 'gallery-description', entry.description));
  li.append(image, body);
  return li;
}

/**
 * Filter dropdown for the states present in the entries (multi-select with Apply).
 */
function buildStateFilter(states, onApply) {
  const wrap = el('div', 'gallery-state');
  const label = el('span', 'gallery-state-label', 'State');
  const toggle = el('button', 'gallery-state-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-haspopup', 'listbox');
  toggle.setAttribute('aria-expanded', 'false');
  const current = el('span', 'gallery-state-current', 'All States');
  toggle.append(current, el('span', 'gallery-chevron'));

  const panel = el('div', 'gallery-state-panel');
  panel.hidden = true;
  const list = el('ul', 'gallery-state-options');
  const boxes = states.map((state) => {
    const item = el('li');
    const lab = el('label');
    const box = el('input');
    box.type = 'checkbox';
    box.value = state;
    lab.append(box, el('span', '', state));
    item.append(lab);
    list.append(item);
    return box;
  });
  const apply = el('button', 'gallery-state-apply', 'Apply');
  apply.type = 'button';
  panel.append(list, apply);

  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => setOpen(panel.hidden));
  apply.addEventListener('click', () => {
    const chosen = boxes.filter((b) => b.checked).map((b) => b.value);
    current.textContent = chosen.length ? chosen.join(', ') : 'All States';
    setOpen(false);
    onApply(chosen);
  });
  document.addEventListener('click', (e) => {
    if (!wrap.contains(e.target)) setOpen(false);
  });
  wrap.append(label, toggle, panel);
  return wrap;
}

function buildSort(onChange) {
  const wrap = el('div', 'gallery-sort');
  const toggle = el('button', 'gallery-sort-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-haspopup', 'listbox');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.append(el('span', 'gallery-sort-label', 'Sort by'), el('span', 'gallery-chevron'));
  const list = el('ul', 'gallery-sort-options');
  list.hidden = true;
  SORTS.forEach(({ value, label }, i) => {
    const item = el('li', i === 0 ? 'is-active' : '', label);
    item.dataset.value = value;
    item.tabIndex = 0;
    const choose = () => {
      list.querySelectorAll('li').forEach((li) => li.classList.toggle('is-active', li === item));
      list.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      onChange(value);
    };
    item.addEventListener('click', choose);
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        choose();
      }
    });
    list.append(item);
  });
  toggle.addEventListener('click', () => {
    list.hidden = !list.hidden;
    toggle.setAttribute('aria-expanded', String(!list.hidden));
  });
  document.addEventListener('click', (e) => {
    if (!wrap.contains(e.target)) {
      list.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }
  });
  wrap.append(toggle, list);
  return wrap;
}

/**
 * gallery: UGC contest gallery of submitted photos with a state filter, a sort menu, like
 * and comment counts and lazy loading on scroll. Authored as key | value rows, all optional:
 *   source | JSON of entries (default /mocks/gallery.json)
 *   initial | entries shown first (default 6)
 *   more | entries added each time the list end scrolls into view (default 3)
 *   submitted by | label above the name (default "SUBMITTED BY:")
 *   likes | "false" hides the like button
 *   comments | "false" hides the comment count
 *   filter | "false" hides the state filter
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const authored = readConfig(block);
  const source = configText(authored, 'source', DEFAULT_SOURCE);
  const initial = configNumber(authored, 'initial', DEFAULT_INITIAL);
  const more = configNumber(authored, 'more', DEFAULT_MORE);
  const config = {
    submittedBy: configText(authored, 'submitted by', 'SUBMITTED BY:'),
    likes: configText(authored, 'likes', 'true').toLowerCase() !== 'false',
    comments: configText(authored, 'comments', 'true').toLowerCase() !== 'false',
  };
  const showFilter = configText(authored, 'filter', 'true').toLowerCase() !== 'false';

  let entries = [];
  try {
    entries = await loadEntries(source);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('gallery: entries failed', e);
  }

  const state = { sort: 'date', states: [] };
  const list = el('ul', 'gallery-list');
  const sentinel = el('div', 'gallery-sentinel');
  let visible = [];
  let shown = 0;

  const showMore = (count) => {
    visible.slice(shown, shown + count).forEach((entry) => list.append(buildCard(entry, config)));
    shown = Math.min(visible.length, shown + count);
    sentinel.hidden = shown >= visible.length;
  };
  const render = () => {
    visible = sortEntries(entries, state.sort)
      .filter((e) => !state.states.length || state.states.includes(e.state));
    list.replaceChildren();
    shown = 0;
    showMore(initial);
    if (!visible.length) list.append(el('li', 'gallery-empty', 'No entries yet.'));
  };

  const controls = el('div', 'gallery-controls');
  if (showFilter) {
    const states = [...new Set(entries.map((e) => e.state).filter(Boolean))].sort();
    if (states.length) {
      controls.append(buildStateFilter(states, (chosen) => {
        state.states = chosen;
        render();
      }));
    }
  }
  controls.append(buildSort((sort) => {
    state.sort = sort;
    render();
  }));

  block.replaceChildren(controls, list, sentinel);
  render();

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((items) => {
      if (items.some((i) => i.isIntersecting) && shown < visible.length) showMore(more);
    }, { rootMargin: '200px' }).observe(sentinel);
  } else {
    showMore(visible.length);
  }
}
