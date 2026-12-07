/*
 * rewards-catalog: the Rewards catalog. The rewards and the member's points come from the
 * rewards service (scripts/rewards-api.js); the block only holds the authored text and images.
 *
 * Content model (one column; authors may leave out any row):
 *   1. background   picture-only row: the Featured Item band image, then the reward list image
 *   2. heading      Get rewarded for your points
 *   3. featured     Featured Item
 *
 * As on the live site: the featured reward is the first one the member can afford; when none is,
 * the Featured Item band keeps only its title. Every reward, the featured one included, is listed
 * under it, the ones out of reach marked locked. Links go to the redeem page of the reward's type
 * (item_group: mobile coupons to the coupon page, every other reward to the digital item page).
 *
 * Hiding reward types, like the live site's catalog filter (data-filter-catalog-items): the block
 * option `hide-<item_group>` leaves out every reward of that type, e.g. Rewards Catalog
 * (hide-gasbuddy, hide-physical). Newport's catalog hides none, so it lists everything the
 * rewards service returns. With nothing left to list, the bands stay without rewards.
 */

import { catalog, membership, DEFAULT_ERROR } from '../../scripts/rewards-api.js';
import {
  el, formatPoints, pointsLine, redeemLink, rewardImage, POINTS_LABEL,
} from '../../scripts/rewards-ui.js';

const PREFIX = 'rewards-catalog';

function imageLink(item, className, { eager = false } = {}) {
  const link = el('a', className);
  link.href = redeemLink(item);
  if (item.image) {
    const img = rewardImage(item.image, item.title, { eager });
    // the featured reward sits near the top of the page: fetch it straight away
    if (eager) img.fetchPriority = 'high';
    link.append(img);
  } else link.setAttribute('aria-label', item.title);
  return link;
}

function rewardTile(item, locked) {
  const li = el('li', 'rewards-catalog-item');
  li.classList.toggle('locked', locked);
  li.append(
    imageLink(item, 'rewards-catalog-image'),
    el('p', 'rewards-catalog-name', item.title),
    pointsLine(item, { prefix: PREFIX, className: 'rewards-catalog-item-points' }),
  );
  return li;
}

function featuredReward(item, locked) {
  const feature = el('div', 'rewards-catalog-feature');
  feature.classList.toggle('locked', locked);
  feature.append(
    imageLink(item, 'rewards-catalog-feature-image', { eager: true }),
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

/**
 * Reads the authored rows: rows with pictures hold the band images (any caption beside them is
 * left out), text rows the heading and the Featured Item label (a single text row is the label).
 */
function readContent(block) {
  const pictures = [];
  const texts = [];
  [...block.children].forEach((row) => {
    const rowPictures = row.querySelectorAll('picture');
    if (rowPictures.length) {
      pictures.push(...rowPictures);
      return;
    }
    const text = row.textContent.trim();
    if (text) texts.push(text);
  });
  return {
    heading: texts.length > 1 ? texts[0] : '',
    featuredLabel: texts.length ? texts[texts.length - 1] : '',
    featuredBackground: pictures[0],
    listBackground: pictures[1],
  };
}

/**
 * As on the live site: the Featured Item band keeps its title, the reward list band stays empty,
 * and the message shows under it with the warning icon.
 */
function showError(block, message) {
  block.querySelector('.rewards-catalog-feature')?.remove();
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

// item_group as a block option name: "rjr_donation" -> "rjr-donation"
const optionName = (group) => String(group || '').toLowerCase().replace(/[^0-9a-z]+/g, '-');

async function loadRewards(block) {
  const hidden = [...block.classList]
    .filter((name) => name.startsWith('hide-'))
    .map((name) => name.slice('hide-'.length));
  // the balance shows even when the catalog fails; when it cannot be read, its line is hidden
  // (keeping its space) and the list still shows with every reward out of reach
  const line = block.querySelector('.rewards-catalog-balance');
  const balance = membership()
    .then(({ points }) => {
      const number = line && line.querySelector('.rewards-catalog-points');
      if (number) number.textContent = formatPoints(points);
      return points;
    })
    .catch(() => {
      if (line) line.style.visibility = 'hidden';
      return 0;
    });
  const [all, points] = await Promise.all([catalog(), balance]);
  const items = all.filter((item) => !hidden.includes(optionName(item.group)));
  // as on the live site, an empty catalog (or one whose every reward is hidden) lists nothing
  if (!items.length) return;
  const isLocked = (item) => points < item.points;
  const featured = items.find((item) => !isLocked(item));
  if (featured) block.querySelector('.rewards-catalog-featured')?.append(featuredReward(featured, false));
  const list = el('ul', 'rewards-catalog-items');
  list.append(...items.map((item) => rewardTile(item, isLocked(item))));
  block.querySelector('.rewards-catalog-list').append(list);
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
