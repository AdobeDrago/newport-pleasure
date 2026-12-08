/*
 * rewards-status: the member's Rewards balance with the Rewards tabs, as in the header's Rewards
 * menu on the live site. The header loads it from a fragment (page metadata `rewards-status`,
 * /secure/fragments/rewards-status by default) and opens it from its Rewards button; it can also
 * sit on a page. The balance comes from the rewards service (scripts/rewards-api.js).
 *
 * Content model (one column; authors may leave out any row, each row is recognised by what it
 * holds):
 *   1. background   picture-only row: the gold card image
 *   2. balance      ### Balance, [Earn More Points](/secure/rewards/earn)
 *   3. tabs         [Rewards Home](...), [Catalog](...), [Activity Log](...)
 *   4. join         [Join Rewards](/secure/rewards-enroll)   shown by the header to non-members
 *
 * Tier: like the live site, the card also carries the member's tier ("Current Tier: Base Tier",
 * "Maintain Base Tier for 389 Days", from top_tier_name and top_tier_expiration_date). Newport has
 * a single tier, so the live site keeps it hidden, and so does this block; the `tier` option
 * (Rewards Status (tier)) shows it.
 *
 * Loading: the card is marked busy until the balance is in. A sign-up (MEMBERSHIP_EVENT) shows
 * the sign-up's points at once, before the profile is read again.
 */

import { membership, BALANCE_EVENT, MEMBERSHIP_EVENT } from '../../scripts/rewards-api.js';
import { el, formatPoints, POINTS_LABEL } from '../../scripts/rewards-ui.js';

const PREFIX = 'rewards-status';
const BALANCE_ERROR = 'There was an error retrieving your point balance. Please try again later.';
// the live site's tier labels; with one tier the next tier is the current one, so it says Maintain
const TIER_LABEL = 'Current Tier:';
const NEXT_TIER_TEXT = 'Time to Achieve {{tier}}';
const MAINTAIN_TIER_TEXT = 'Maintain {{tier}} for';
const DAYS_TEXT = '{{date}} Days';
const DAY_MS = 86400000;

/** The tier row: current tier, then the time left to keep it (whole days, never below 0). */
function buildTier() {
  const row = el('div', `${PREFIX}-tier`);
  const name = el('span', `${PREFIX}-tier-name`);
  const current = el('p', `${PREFIX}-tier-current`);
  current.append(el('span', `${PREFIX}-tier-label`, TIER_LABEL), name);
  const text = el('span', `${PREFIX}-tier-text`);
  const days = el('span', `${PREFIX}-tier-days`);
  const expiry = el('p', `${PREFIX}-tier-expiry`);
  const icon = el('span', `${PREFIX}-tier-icon`);
  icon.setAttribute('aria-hidden', 'true');
  const time = el('span', `${PREFIX}-tier-time`);
  time.append(text, days);
  expiry.append(icon, time);
  row.append(current, expiry);
  row.hidden = true;
  const update = (tier) => {
    row.hidden = !tier;
    if (!tier) return;
    name.textContent = tier.name;
    // a single tier: the next tier is the one held, so the live site says "Maintain"
    const label = tier.next && tier.next !== tier.name ? NEXT_TIER_TEXT : MAINTAIN_TIER_TEXT;
    text.textContent = label.replace('{{tier}}', tier.next || tier.name);
    const left = tier.expires ? Math.floor((tier.expires - Date.now()) / DAY_MS) : 0;
    days.textContent = DAYS_TEXT.replace('{{date}}', Math.max(0, left || 0));
    expiry.hidden = !tier.expires;
  };
  return { row, update };
}

// local previews serve pages under /content
const pagePath = (href) => new URL(href, window.location).pathname
  .replace(/^\/content(?=\/)/, '').replace(/\.html$/, '').replace(/\/$/, '');

function readRows(block) {
  const rows = [...block.children];
  const links = (row) => [...row.querySelectorAll('a[href]')];
  const heading = (row) => row.querySelector('h1, h2, h3, h4, h5, h6');
  // no text: the card image (possibly left empty); a heading: the balance; several links: the
  // tabs; a single link on its own: Earn More Points before the tabs (when the Balance heading
  // is left out), Join Rewards after them
  const background = rows.find((row) => !row.textContent.trim());
  const balance = rows.find((row) => heading(row));
  const tabs = rows.find((row) => row !== balance && links(row).length > 1);
  const singles = rows.filter((row) => ![background, balance, tabs].includes(row)
    && links(row).length === 1);
  const beforeTabs = (row) => tabs && rows.indexOf(row) < rows.indexOf(tabs);
  const earnRow = balance || singles.find(beforeTabs) || (singles.length > 1 ? singles[0] : null);
  const join = singles.filter((row) => row !== earnRow).pop();
  return {
    picture: background && background.querySelector('picture'),
    heading: balance && heading(balance),
    earn: earnRow && earnRow.querySelector('a[href]'),
    tabs: tabs ? links(tabs) : [],
    join: join && join.querySelector('a[href]'),
  };
}

/** The tab of the current page, or of the section it sits in (a reward page is in Catalog). */
function activeTab(links) {
  const current = pagePath(window.location.href);
  const matches = links.filter((a) => {
    // a tab to another site, or to the site root, never marks a page as its own
    if (new URL(a.href, window.location).origin !== window.location.origin) return false;
    const path = pagePath(a.href);
    return path && (path === current || current.startsWith(`${path}/`));
  });
  return matches.sort((a, b) => pagePath(b.href).length - pagePath(a.href).length)[0];
}

function link(source, className) {
  const a = el('a', className, source.textContent.trim());
  a.setAttribute('href', source.getAttribute('href'));
  return a;
}

/**
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const content = readRows(block);
  const card = el('div', `${PREFIX}-card`);
  if (content.picture) {
    content.picture.classList.add(`${PREFIX}-background`);
    const img = content.picture.querySelector('img');
    if (img) img.alt = '';
    card.append(content.picture);
  }

  const close = el('button', `${PREFIX}-close`);
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');

  const balance = el('div', `${PREFIX}-balance`);
  // shown once the balance is known, so the card never flashes an empty "PTS" line
  balance.hidden = true;
  const title = el('h2', `${PREFIX}-title`, content.heading ? content.heading.textContent.trim() : 'Balance');
  const points = el('p', `${PREFIX}-points`);
  const number = el('span', `${PREFIX}-number`);
  points.append(number, el('span', `${PREFIX}-unit`, POINTS_LABEL));
  balance.append(title, points);
  if (content.earn) balance.append(link(content.earn, `${PREFIX}-earn`));

  const tier = buildTier();
  const error = el('p', `${PREFIX}-error`, BALANCE_ERROR);
  error.hidden = true;
  error.setAttribute('role', 'alert');
  card.append(close, tier.row, balance, error);

  const parts = [card];
  if (content.tabs.length) {
    // a div with the navigation role: the header's nav styles must not reach it
    const tabs = el('div', `${PREFIX}-tabs`);
    tabs.setAttribute('role', 'navigation');
    tabs.setAttribute('aria-label', 'Rewards');
    const active = activeTab(content.tabs);
    content.tabs.forEach((source) => {
      const tab = link(source, `${PREFIX}-tab`);
      if (source === active) {
        tab.classList.add('active');
        tab.setAttribute('aria-current', 'page');
      }
      tabs.append(tab);
    });
    parts.push(tabs);
  }
  if (content.join) {
    const join = el('p', `${PREFIX}-join`);
    join.hidden = true;
    join.append(link(content.join, `${PREFIX}-join-link`));
    parts.push(join);
  }
  block.replaceChildren(...parts);

  const showPoints = (value) => {
    number.textContent = formatPoints(value);
    balance.hidden = false;
    error.hidden = true;
  };
  // not awaited: the balance fills in once it is known; as on the live site, a balance that
  // cannot be read replaces the card content with a message. It is read again after a redeem.
  const showBalance = () => {
    card.setAttribute('aria-busy', 'true');
    return membership()
      .then((member) => {
        showPoints(member.points);
        tier.update(member.tier);
      })
      .catch(() => {
        balance.hidden = true;
        tier.update(null);
        error.hidden = false;
      })
      .finally(() => card.removeAttribute('aria-busy'));
  };
  showBalance();
  window.addEventListener(BALANCE_EVENT, showBalance);
  // a sign-up: the sign-up's points straight away, then the profile's balance and tier
  window.addEventListener(MEMBERSHIP_EVENT, (event) => {
    if (event.detail?.member) showPoints(event.detail.points);
    showBalance();
  });
}
