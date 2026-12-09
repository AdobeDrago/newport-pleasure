/*
 * rewards-catalog: the Rewards catalog. The rewards and the member's points come from the
 * rewards service (scripts/rewards-api.js); the block only holds the authored text and images.
 *
 * Content model: one row per part, a label then its content; authors may leave out any row.
 *   | Featured Background | (image)                        |  Featured Item band image
 *   | List Background     | (image)                        |  reward list band image
 *   | Heading             | Get rewarded for your points   |
 *   | Featured Title      | Featured Item                  |
 * The earlier unlabelled form still works: a picture-only row (Featured Item band image, then
 * the reward list image), then the heading and the Featured Item rows.
 *
 * Which rewards: digital gift cards and mobile coupons only, as the rewards programme offers
 * online. Physical rewards, gas cards, donations and any other type are left out, and so are
 * rewards with no value left to redeem (out of stock; the rewards service sends no item_variant).
 * Block options: `show-<item_group>` adds a type (e.g. Rewards Catalog (show-gasbuddy-ecode)),
 * `show-all` lists every type as the live site does, `hide-<item_group>` leaves one out.
 *
 * As on the live site: the featured reward is the first one the member can afford; when none is,
 * the Featured Item band keeps only its title. Every reward, the featured one included, is listed
 * under it. Links go to the redeem flow of the reward's type (item_group): mobile coupons to the
 * coupon page (its wallet and barcode), digital gift cards to the digital item page.
 *
 * Above the list: a category filter (when there is more than one category), "Only rewards I can
 * redeem" and a sort (featured order, points low to high, points high to low). Each card shows its
 * image, name, points, short description and whether the member can redeem it now or how many
 * points are missing. When no reward matches, a message says so with a way back to every reward.
 */

import { catalog, membership, DEFAULT_ERROR } from '../../scripts/rewards-api.js';
import {
  el, formatPoints, labelledRow, pointsLine, redeemLink, rewardImage, safeRichText, POINTS_LABEL,
} from '../../scripts/rewards-ui.js';

const PREFIX = 'rewards-catalog';

// how wide the images show (rewards-catalog.css), so the browser picks the right rendition
const TILE_SIZES = '(width >= 768px) 380px, 129px';
const FEATURE_SIZES = '(width >= 992px) 479px, 224px';

// reward types listed by default, by category; the gift card group has had several names
const CATEGORIES = [
  { id: 'gift-card', label: 'Digital Gift Cards', groups: ['digital-gift-card', 'giftcard', 'gift-card', 'digital-item'] },
  { id: 'coupon', label: 'Mobile Coupons', groups: ['rjr-coupon', 'mobile-coupon'] },
];
const ALL = 'all';
const SORTS = [
  { id: 'featured', label: 'Featured' },
  { id: 'points-asc', label: 'Points: Low to High' },
  { id: 'points-desc', label: 'Points: High to Low' },
];
const TEXT = {
  filter: 'Category',
  all: 'All Rewards',
  sort: 'Sort by',
  affordable: 'Only rewards I can redeem',
  available: 'Available',
  needed: '{{points}} more PTS needed',
  count: (n) => `Showing ${n} reward${n === 1 ? '' : 's'}`,
  noMatch: 'No rewards match your selection. Earn more points or show every reward.',
  showAll: 'Show All Rewards',
  none: 'No rewards are available right now. Please check back soon.',
};
let uid = 0;

// item_group as a block option name: "rjr_donation" -> "rjr-donation"
const optionName = (group) => String(group || '').toLowerCase().replace(/[^0-9a-z]+/g, '-');

/** The category of a reward type: a listed one, or the type itself (added with show-…). */
function categoryOf(group) {
  const name = optionName(group);
  const known = CATEGORIES.find((category) => category.groups.includes(name));
  if (known) return known;
  const label = name.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  return { id: name, label: label || 'Other', groups: [name] };
}

/** Which reward types the block lists, from its options. */
function eligibility(block) {
  const options = [...block.classList];
  const named = (prefix) => options.filter((name) => name.startsWith(prefix))
    .map((name) => name.slice(prefix.length));
  const shown = named('show-');
  const hidden = named('hide-');
  return (group) => {
    const name = optionName(group);
    if (hidden.includes(name)) return false;
    return shown.includes('all') || shown.includes(name)
      || CATEGORIES.some((category) => category.groups.includes(name));
  };
}

function imageLink(item, className, { eager = false, sizes = '' } = {}) {
  const link = el('a', className);
  link.href = redeemLink(item);
  if (item.image) {
    const img = rewardImage(item.image, item.title, { eager, sizes });
    // the featured reward sits near the top of the page: fetch it straight away
    if (eager) img.fetchPriority = 'high';
    link.append(img);
  } else link.setAttribute('aria-label', item.title);
  return link;
}

/**
 * Whether the member can redeem it now, or how many points are missing; nothing when the
 * balance is unknown (it could not be read).
 */
function badge(item, balance) {
  if (balance === null) return null;
  const missing = item.points - balance;
  const node = el('p', `${PREFIX}-badge`);
  node.classList.toggle(`${PREFIX}-badge-locked`, missing > 0);
  node.textContent = missing > 0 ? TEXT.needed.replace('{{points}}', formatPoints(missing)) : TEXT.available;
  return node;
}

function rewardTile(item, balance) {
  // an unknown balance (null) locks nothing, as on the redeem page: the service still checks
  const locked = balance !== null && balance < item.points;
  const li = el('li', 'rewards-catalog-item');
  li.classList.toggle('locked', locked);
  li.dataset.category = categoryOf(item.group).id;
  const description = item.description ? el('div', `${PREFIX}-description`) : null;
  if (description) description.append(safeRichText(item.description));
  li.append(...[
    imageLink(item, 'rewards-catalog-image', { sizes: TILE_SIZES }),
    el('p', 'rewards-catalog-name', item.title),
    pointsLine(item, { prefix: PREFIX, className: 'rewards-catalog-item-points' }),
    description,
    badge(item, balance),
  ].filter(Boolean));
  return li;
}

function featuredReward(item) {
  const feature = el('div', 'rewards-catalog-feature');
  feature.append(
    imageLink(item, 'rewards-catalog-feature-image', { eager: true, sizes: FEATURE_SIZES }),
    el('p', 'rewards-catalog-feature-name', item.title),
    pointsLine(item, { prefix: PREFIX, className: 'rewards-catalog-feature-points' }),
  );
  return feature;
}

/** A band image; the Featured Item band is near the top of the page, so it is not lazy. */
function background(picture, { lazy = true } = {}) {
  if (!picture) return null;
  picture.classList.add('rewards-catalog-background');
  const img = picture.querySelector('img');
  if (img) {
    img.alt = '';
    img.loading = lazy ? 'lazy' : 'eager';
  }
  return picture;
}

// row labels (as labelKey makes them) -> parts
const LABELS = {
  'featured-background': 'featuredBackground',
  'featured-item-background': 'featuredBackground',
  'list-background': 'listBackground',
  'reward-list-background': 'listBackground',
  heading: 'heading',
  'featured-title': 'featuredLabel',
  'featured-item': 'featuredLabel',
  featured: 'featuredLabel',
};

/**
 * Reads the authored rows. Labelled rows say what they hold; unlabelled rows are read as before:
 * rows with pictures hold the band images (any caption beside them is left out), text rows the
 * heading and the Featured Item label (a single text row is the label).
 */
function readContent(block) {
  const labelled = {};
  const pictures = [];
  const texts = [];
  [...block.children].forEach((row) => {
    const match = labelledRow(row, LABELS);
    if (match) {
      labelled[match.part] = /background/i.test(match.part)
        ? match.cell.querySelector('picture') : match.cell.textContent.trim();
      return;
    }
    const rowPictures = row.querySelectorAll('picture');
    if (rowPictures.length) {
      pictures.push(...rowPictures);
      return;
    }
    const text = row.textContent.trim();
    if (text) texts.push(text);
  });
  const positional = {
    heading: texts.length > 1 ? texts[0] : '',
    featuredLabel: texts.length ? texts[texts.length - 1] : '',
    featuredBackground: pictures[0],
    listBackground: pictures[1],
  };
  // a labelled part wins over one read by position
  return { ...positional, ...Object.fromEntries(Object.entries(labelled).filter(([, v]) => v)) };
}

/**
 * As on the live site: the Featured Item band keeps its title, the reward list band stays empty,
 * and the message shows under it with the warning icon.
 */
function showError(block, message) {
  block.querySelector('.rewards-catalog-feature')?.remove();
  block.querySelector('.rewards-catalog-controls')?.remove();
  block.querySelector('.rewards-catalog-empty')?.remove();
  const list = block.querySelector('.rewards-catalog-list');
  const items = list.querySelector('.rewards-catalog-items') || list.appendChild(el('ul', 'rewards-catalog-items'));
  items.replaceChildren();
  block.querySelector('.rewards-catalog-error')?.remove();
  const error = el('div', 'rewards-catalog-error');
  error.setAttribute('role', 'alert');
  const icon = el('span', 'rewards-catalog-error-icon');
  icon.setAttribute('aria-hidden', 'true');
  error.append(icon, el('p', 'rewards-catalog-error-text', message));
  list.after(error);
}

/** The category radios (in a fieldset) and the sort list above the rewards. */
/**
 * @param {Array<{id: string, label: string}>} categories
 * @param {() => void} onChange
 * @param {{affordable?: boolean}} [options] `affordable`: offer "Only rewards I can redeem"
 *   (not when the balance is unknown)
 */
function buildControls(categories, onChange, { affordable: withAffordable = true } = {}) {
  uid += 1;
  const controls = el('div', `${PREFIX}-controls`);
  let filter = null;
  if (categories.length > 1) {
    filter = el('fieldset', `${PREFIX}-filter`);
    filter.append(el('legend', `${PREFIX}-control-label`, TEXT.filter));
    [{ id: ALL, label: TEXT.all }, ...categories].forEach((category, i) => {
      const option = el('label', `${PREFIX}-filter-option`);
      const input = el('input', `${PREFIX}-filter-input`);
      input.type = 'radio';
      input.name = `${PREFIX}-category-${uid}`;
      input.value = category.id;
      input.checked = i === 0;
      input.addEventListener('change', onChange);
      option.append(input, el('span', `${PREFIX}-filter-text`, category.label));
      filter.append(option);
    });
    controls.append(filter);
  }
  const affordable = el('input', `${PREFIX}-affordable-input`);
  affordable.type = 'checkbox';
  if (withAffordable) {
    const affordableField = el('label', `${PREFIX}-affordable`);
    affordable.addEventListener('change', onChange);
    affordableField.append(affordable, el('span', `${PREFIX}-affordable-text`, TEXT.affordable));
    controls.append(affordableField);
  }

  const sortField = el('div', `${PREFIX}-sort`);
  const sortLabel = el('label', `${PREFIX}-control-label`, TEXT.sort);
  const sort = el('select', `${PREFIX}-sort-select`);
  sort.id = `${PREFIX}-sort-${uid}`;
  sortLabel.htmlFor = sort.id;
  SORTS.forEach(({ id, label }) => {
    const option = el('option', '', label);
    option.value = id;
    sort.append(option);
  });
  sort.addEventListener('change', onChange);
  sortField.append(sortLabel, sort);
  controls.append(sortField);
  return {
    controls,
    category: () => filter?.querySelector('input:checked')?.value || ALL,
    affordableOnly: () => affordable.checked,
    sort: () => sort.value,
    // every reward again: all categories, affordable or not; focus stays on the filter
    showAll: () => {
      affordable.checked = false;
      const all = filter?.querySelector(`input[value="${ALL}"]`);
      if (all) all.checked = true;
      (all || (affordable.isConnected ? affordable : sort)).focus();
    },
  };
}

function sorted(items, how) {
  const byTitle = (a, b) => a.title.localeCompare(b.title);
  if (how === 'points-asc') return [...items].sort((a, b) => a.points - b.points || byTitle(a, b));
  if (how === 'points-desc') return [...items].sort((a, b) => b.points - a.points || byTitle(a, b));
  // featured: the rewards service's order
  return items;
}

async function loadRewards(block) {
  const eligible = eligibility(block);
  // the balance shows even when the catalog fails; when it cannot be read (null), its line is
  // hidden (keeping its space) and the list shows without badges, locks or a featured reward
  const line = block.querySelector('.rewards-catalog-balance');
  const balance = membership()
    .then(({ points }) => {
      const number = line && line.querySelector('.rewards-catalog-points');
      if (number) number.textContent = formatPoints(points);
      return points;
    })
    .catch(() => {
      if (line) line.style.visibility = 'hidden';
      return null;
    });
  const [all, points] = await Promise.all([catalog(), balance]);
  const items = all.filter((item) => eligible(item.group));
  const list = block.querySelector('.rewards-catalog-list');
  const empty = el('div', `${PREFIX}-empty`);
  const emptyText = el('p', `${PREFIX}-empty-text`);
  empty.append(emptyText);
  empty.hidden = true;
  if (!items.length) {
    emptyText.textContent = TEXT.none;
    empty.hidden = false;
    list.append(empty);
    return;
  }
  // the first reward the member can afford; with an unknown balance, none can be told
  const featured = points === null ? null : items.find((item) => points >= item.points);
  if (featured) block.querySelector('.rewards-catalog-featured')?.append(featuredReward(featured));

  // categories in the order above, then any added type
  const present = [];
  items.forEach((item) => {
    const category = categoryOf(item.group);
    if (!present.some((c) => c.id === category.id)) present.push(category);
  });
  const order = (c) => {
    const i = CATEGORIES.findIndex((known) => known.id === c.id);
    return i < 0 ? CATEGORIES.length : i;
  };
  present.sort((a, b) => order(a) - order(b));

  const grid = el('ul', 'rewards-catalog-items');
  const status = el('p', `${PREFIX}-count`);
  status.setAttribute('role', 'status');
  const showAll = el('button', `${PREFIX}-empty-reset`, TEXT.showAll);
  showAll.type = 'button';
  empty.append(showAll);

  let controls = null;
  const render = () => {
    const category = controls ? controls.category() : ALL;
    const affordableOnly = controls ? controls.affordableOnly() : false;
    const shown = sorted(items, controls ? controls.sort() : 'featured')
      .filter((item) => category === ALL || categoryOf(item.group).id === category)
      .filter((item) => !affordableOnly || points >= item.points);
    grid.replaceChildren(...shown.map((item) => rewardTile(item, points)));
    status.textContent = TEXT.count(shown.length);
    emptyText.textContent = TEXT.noMatch;
    empty.hidden = shown.length > 0;
    grid.hidden = !shown.length;
  };
  controls = buildControls(present, render, { affordable: points !== null });
  showAll.addEventListener('click', () => {
    controls.showAll();
    render();
  });
  list.append(controls.controls, status, grid, empty);
  render();
}

/**
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const content = readContent(block);
  const parts = [];

  // the member's balance always shows, as on the live site, even when the heading is left out
  const header = el('div', 'rewards-catalog-header');
  if (content.heading) header.append(el('h2', 'rewards-catalog-heading', content.heading));
  const balance = el('p', 'rewards-catalog-balance');
  // filled in once the balance is known
  balance.append(el('span', 'rewards-catalog-points'), el('span', 'rewards-catalog-points-label', ` ${POINTS_LABEL}`));
  header.append(balance);
  parts.push(header);

  const featured = el('div', 'rewards-catalog-featured');
  const featuredBackground = background(content.featuredBackground, { lazy: false });
  if (featuredBackground) featured.append(featuredBackground);
  if (content.featuredLabel) featured.append(el('h3', 'rewards-catalog-featured-title', content.featuredLabel));
  parts.push(featured);

  const list = el('div', 'rewards-catalog-list');
  const listBackground = background(content.listBackground);
  if (listBackground) list.append(listBackground);
  parts.push(list);

  block.replaceChildren(...parts);

  // not awaited: the rest of the page carries on loading while the rewards are fetched
  // a network or HTTP failure says nothing a member should read: only the service's message shows
  // while the rewards load, the Featured Item band keeps the room a featured reward takes, so the
  // page does not jump when it arrives
  block.classList.add('rewards-catalog-loading');
  loadRewards(block)
    .catch((e) => showError(block, e.userMessage || DEFAULT_ERROR))
    .finally(() => block.classList.remove('rewards-catalog-loading'));
}
