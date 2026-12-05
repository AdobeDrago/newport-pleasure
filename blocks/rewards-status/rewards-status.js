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
 */

import { membership, BALANCE_EVENT } from '../../scripts/rewards-api.js';
import { el, formatPoints, POINTS_LABEL } from '../../scripts/rewards-ui.js';

const PREFIX = 'rewards-status';
const BALANCE_ERROR = 'There was an error retrieving your point balance. Please try again later.';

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

  const error = el('p', `${PREFIX}-error`, BALANCE_ERROR);
  error.hidden = true;
  error.setAttribute('role', 'alert');
  card.append(close, balance, error);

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

  // not awaited: the balance fills in once it is known; as on the live site, a balance that
  // cannot be read replaces the card content with a message. It is read again after a redeem.
  const showBalance = () => membership()
    .then((member) => {
      number.textContent = formatPoints(member.points);
      balance.hidden = false;
      error.hidden = true;
    })
    .catch(() => {
      balance.hidden = true;
      error.hidden = false;
    });
  showBalance();
  window.addEventListener(BALANCE_EVENT, showBalance);
}
