/*
 * rewards-history: the member's points activity (the live site's Rewards Activity Log). The
 * activity comes from the rewards service (pointsHistory in scripts/rewards-api.js); the block
 * only holds the authored text.
 *
 * Content model: one row per part, a label then its content; authors may leave out any row.
 *   | Title      | Rewards Activity Log                          |
 *   | Empty      | No points activity for these dates.           |  no activity matches the dates
 *   | None       | You have no points activity yet.              |  no activity at all
 *   | Error      | (a message when the activity cannot be read)  |
 *   | Load More  | Load More                                     |  the button's text
 *   | Page Size  | 8                                             |  rows shown per Load More
 *   | Start Date | 2025-01-01                                    |  first day of redemptions read
 *   | Zero Points| -                                             |  shown for 0 points (as live)
 *
 * Above the table, date filters (All, Past 30 Days, Past 90 Days, Year to Date, Custom Range with
 * From and To dates) apply straight away, without reloading the page. The table lists the date
 * and time, the activity, its type (Earned, Redeemed, Deducted) with the redemption's status
 * (Pending, Fulfilled, Canceled) and the points, + earned and − spent. Below 576px each row shows
 * as a card; the rows keep their table roles. Load More adds a page of rows and moves focus to
 * the first one added.
 */

import { pointsHistory, DEFAULT_ERROR } from '../../scripts/rewards-api.js';
import { el, formatPoints, labelledRow } from '../../scripts/rewards-ui.js';

const PREFIX = 'rewards-history';
const DAY_MS = 86400000;
const DEFAULTS = {
  title: 'Rewards Activity Log',
  empty: 'No points activity for these dates. Try another date range.',
  none: 'You have no points activity yet.',
  error: '',
  loadMore: 'Load More',
  pageSize: 8,
  startDate: '2025-01-01',
  zero: '-',
};
const TEXT = {
  legend: 'Show activity from',
  from: 'From',
  to: 'To',
  columns: {
    date: 'Date', description: 'Activity', type: 'Type', points: 'Points',
  },
  caption: (range) => `Points activity, ${range}, newest first`,
  count: (shown, total) => `Showing ${shown} of ${total} ${total === 1 ? 'activity' : 'activities'}`,
  showAll: 'Show All Activity',
  zeroPoints: '0 points',
  types: {
    earned: 'Earned', redeemed: 'Redeemed', deducted: 'Deducted', activity: 'Activity',
  },
  statuses: { pending: 'Pending', fulfilled: 'Fulfilled', canceled: 'Canceled' },
  invalidOrder: 'The From date must be on or before the To date.',
  invalidDate: 'Enter both dates to see activity in a custom range.',
  chooseDates: 'Choose a From and To date to see activity in a custom range.',
};
const RANGES = [
  { id: 'all', label: 'All' },
  { id: '30', label: 'Past 30 Days' },
  { id: '90', label: 'Past 90 Days' },
  { id: 'ytd', label: 'Year to Date' },
  { id: 'custom', label: 'Custom Range' },
];
const MINUS = '−';
let uid = 0;

// row labels (as labelKey makes them) -> parts
const LABELS = {
  title: 'title',
  heading: 'title',
  empty: 'empty',
  'no-results': 'empty',
  none: 'none',
  'no-activity': 'none',
  error: 'error',
  'load-more': 'loadMore',
  'page-size': 'pageSize',
  'start-date': 'startDate',
  'zero-points': 'zero',
};

function readContent(block) {
  const content = { ...DEFAULTS };
  [...block.children].forEach((row) => {
    const match = labelledRow(row, LABELS);
    const text = match?.cell.textContent.trim();
    if (!match || !text) return;
    if (match.part === 'pageSize') {
      const size = parseInt(text, 10);
      if (size > 0) content.pageSize = size;
    } else if (match.part === 'startDate') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(text)) content.startDate = text;
    } else content[match.part] = text;
  });
  return content;
}

// "YYYY-MM-DD" as a local date (new Date("YYYY-MM-DD") would be midnight UTC)
function localDay(value) {
  const [y, m, d] = String(value || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 ? date : null;
}

function inputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The [from, to) dates of a filter; null bounds are open. */
function bounds(range, custom) {
  const now = new Date();
  if (range === '30' || range === '90') return { from: new Date(now - Number(range) * DAY_MS), to: null };
  if (range === 'ytd') return { from: new Date(now.getFullYear(), 0, 1), to: null };
  if (range === 'custom') {
    const to = localDay(custom.to);
    // the To day is included: up to the start of the next day
    const next = to && new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1);
    return { from: localDay(custom.from), to: next };
  }
  return { from: null, to: null };
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
const TIME_FORMAT = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

function cell(column, className) {
  const td = el('td', `${PREFIX}-cell ${PREFIX}-${className || column}`);
  td.setAttribute('role', 'cell');
  td.dataset.label = TEXT.columns[column];
  return td;
}

function pointsText(points, zero) {
  if (!points) return zero;
  return `${points > 0 ? '+' : MINUS}${formatPoints(Math.abs(points))}`;
}

function activityRow(row, content) {
  const tr = el('tr', `${PREFIX}-row ${PREFIX}-row-${row.type}`);
  tr.setAttribute('role', 'row');
  tr.tabIndex = -1;

  const date = cell('date');
  const time = el('time', `${PREFIX}-time`);
  time.dateTime = row.date.toISOString();
  time.append(
    el('span', `${PREFIX}-day`, DATE_FORMAT.format(row.date)),
    el('span', `${PREFIX}-clock`, TIME_FORMAT.format(row.date)),
  );
  date.append(time);

  const description = cell('description');
  description.textContent = row.description || TEXT.types[row.type];

  const type = cell('type');
  type.append(el('span', `${PREFIX}-type-label`, TEXT.types[row.type]));
  if (row.status) {
    type.append(el('span', `${PREFIX}-status ${PREFIX}-status-${row.status}`, TEXT.statuses[row.status]));
  }

  const points = cell('points');
  const value = el('span', `${PREFIX}-points-value`, pointsText(row.points, content.zero));
  points.append(value);
  if (!row.points) {
    // the authored mark (a dash) for screen readers is "0 points"
    value.setAttribute('aria-hidden', 'true');
    points.append(el('span', `${PREFIX}-sr-only`, TEXT.zeroPoints));
  }

  tr.append(date, description, type, points);
  return tr;
}

function buildTable(rangeLabel) {
  const table = el('table', `${PREFIX}-table`);
  table.setAttribute('role', 'table');
  const caption = el('caption', `${PREFIX}-caption`, TEXT.caption(rangeLabel));
  const thead = el('thead', `${PREFIX}-head`);
  thead.setAttribute('role', 'rowgroup');
  const headRow = el('tr', `${PREFIX}-head-row`);
  headRow.setAttribute('role', 'row');
  Object.entries(TEXT.columns).forEach(([key, label]) => {
    const th = el('th', `${PREFIX}-column ${PREFIX}-column-${key}`, label);
    th.scope = 'col';
    th.setAttribute('role', 'columnheader');
    headRow.append(th);
  });
  thead.append(headRow);
  const tbody = el('tbody', `${PREFIX}-body`);
  tbody.setAttribute('role', 'rowgroup');
  table.append(caption, thead, tbody);
  return { table, caption, tbody };
}

/** The date filters: range radios and, for Custom Range, From and To dates. */
function buildFilters(onChange) {
  uid += 1;
  const filters = el('fieldset', `${PREFIX}-filters`);
  filters.append(el('legend', `${PREFIX}-legend`, TEXT.legend));
  const options = el('div', `${PREFIX}-ranges`);
  RANGES.forEach(({ id, label }, i) => {
    const option = el('label', `${PREFIX}-range`);
    const input = el('input', `${PREFIX}-range-input`);
    input.type = 'radio';
    input.name = `${PREFIX}-range-${uid}`;
    input.value = id;
    input.checked = i === 0;
    input.addEventListener('change', onChange);
    option.append(input, el('span', `${PREFIX}-range-text`, label));
    options.append(option);
  });
  filters.append(options);

  const custom = el('div', `${PREFIX}-custom`);
  custom.hidden = true;
  const message = el('p', `${PREFIX}-custom-error`);
  message.id = `${PREFIX}-custom-error-${uid}`;
  message.setAttribute('aria-live', 'polite');
  const today = inputValue(new Date());
  const dateField = (name, label) => {
    const field = el('div', `${PREFIX}-date-field`);
    const input = el('input', `${PREFIX}-date-input`);
    input.type = 'date';
    input.id = `${PREFIX}-${name}-${uid}`;
    input.max = today;
    input.addEventListener('change', onChange);
    const text = el('label', `${PREFIX}-date-label`, label);
    text.htmlFor = input.id;
    field.append(text, input);
    custom.append(field);
    return input;
  };
  const from = dateField('from', TEXT.from);
  const to = dateField('to', TEXT.to);
  custom.append(message);
  filters.append(custom);

  const checked = () => options.querySelector('input:checked');
  return {
    filters,
    range: () => checked()?.value || 'all',
    rangeLabel: () => checked()?.nextElementSibling.textContent || RANGES[0].label,
    /**
     * { dates } when both custom dates can be used; otherwise { dates: null, shown }, where
     * `shown` tells whether the reason is on screen (an untouched range shows none)
     */
    custom: () => {
      [from, to].forEach((input) => {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      });
      let problem = '';
      let invalid = [];
      if (!localDay(from.value) || !localDay(to.value)) {
        problem = TEXT.invalidDate;
        invalid = [from, to].filter((input) => !localDay(input.value));
      } else if (from.value > to.value) {
        problem = TEXT.invalidOrder;
        invalid = [from];
      }
      // an empty field is only an error once the member has filled in the other one
      const touched = from.value || to.value;
      message.textContent = touched ? problem : '';
      if (touched) {
        invalid.forEach((input) => {
          input.setAttribute('aria-invalid', 'true');
          input.setAttribute('aria-describedby', message.id);
        });
      }
      if (problem) return { dates: null, shown: !!touched };
      return { dates: { from: from.value, to: to.value } };
    },
    showCustom: (shown) => { custom.hidden = !shown; },
    reset: () => {
      const all = options.querySelector('input[value="all"]');
      all.checked = true;
      all.focus();
      custom.hidden = true;
    },
  };
}

function showError(block, message) {
  block.querySelector(`.${PREFIX}-content`)?.remove();
  const error = el('div', `${PREFIX}-error`);
  error.setAttribute('role', 'alert');
  const icon = el('span', `${PREFIX}-error-icon`);
  icon.setAttribute('aria-hidden', 'true');
  error.append(icon, el('p', `${PREFIX}-error-text`, message));
  block.append(error);
}

function render(block, rows, content) {
  const wrapper = el('div', `${PREFIX}-content`);
  const status = el('p', `${PREFIX}-count`);
  status.setAttribute('role', 'status');
  const { table, caption, tbody } = buildTable(RANGES[0].label);
  const empty = el('div', `${PREFIX}-empty`);
  const emptyText = el('p', `${PREFIX}-empty-text`);
  const showAll = el('button', `${PREFIX}-empty-reset`, TEXT.showAll);
  showAll.type = 'button';
  empty.append(emptyText, showAll);
  const more = el('button', `${PREFIX}-more`, content.loadMore);
  more.type = 'button';

  let matching = [];
  let shown = 0;
  let filters = null;

  const showMore = ({ focus = false } = {}) => {
    const next = matching.slice(shown, shown + content.pageSize)
      .map((row) => activityRow(row, content));
    tbody.append(...next);
    shown += next.length;
    more.hidden = shown >= matching.length;
    status.textContent = TEXT.count(shown, matching.length);
    if (focus && next[0]) next[0].focus();
  };

  const update = () => {
    const range = filters.range();
    filters.showCustom(range === 'custom');
    let custom = {};
    let waiting = null;
    if (range === 'custom') {
      const result = filters.custom();
      custom = result.dates || {};
      waiting = result.dates ? null : result;
    }
    const { from, to } = bounds(range, custom);
    matching = waiting ? []
      : rows.filter((row) => (!from || row.date >= from) && (!to || row.date < to));
    caption.textContent = TEXT.caption(filters.rangeLabel());
    tbody.replaceChildren();
    shown = 0;
    const none = !matching.length;
    table.hidden = none;
    // until both dates are usable, no rows show: the reason under the dates, or a prompt
    empty.hidden = !none || !!waiting;
    emptyText.textContent = content.empty;
    if (waiting) {
      more.hidden = true;
      status.textContent = waiting.shown ? '' : TEXT.chooseDates;
      return;
    }
    if (none) {
      more.hidden = true;
      status.textContent = TEXT.count(0, 0);
      return;
    }
    showMore();
  };

  filters = buildFilters(update);
  showAll.addEventListener('click', () => {
    filters.reset();
    update();
  });
  more.addEventListener('click', () => showMore({ focus: true }));

  if (!rows.length) {
    // nothing to filter: only the message
    emptyText.textContent = content.none;
    showAll.remove();
    wrapper.append(empty);
  } else {
    wrapper.append(filters.filters, status, table, empty, more);
    update();
  }
  block.append(wrapper);
}

/**
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const content = readContent(block);
  const title = el('h2', `${PREFIX}-title`, content.title);
  block.replaceChildren(title);
  block.classList.add(`${PREFIX}-loading`);
  block.setAttribute('aria-busy', 'true');
  // not awaited: the rest of the page carries on loading while the activity is fetched
  pointsHistory({ since: content.startDate })
    .then((rows) => render(block, rows, content))
    // a network or HTTP failure says nothing a member should read: only the service's message
    .catch((error) => {
      showError(block, error?.userMessage || content.error || DEFAULT_ERROR);
    })
    .finally(() => {
      block.classList.remove(`${PREFIX}-loading`);
      block.removeAttribute('aria-busy');
    });
}
