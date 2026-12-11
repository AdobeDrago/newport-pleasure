import { decorateBlock, getMetadata, loadBlock } from '../../scripts/aem.js';
import {
  membership, availableOffers, BALANCE_EVENT, MEMBERSHIP_EVENT,
} from '../../scripts/rewards-api.js';
import { formatPoints, POINTS_LABEL } from '../../scripts/rewards-ui.js';
import { loadFragment } from '../fragment/fragment.js';

// the full link bar starts at the xl breakpoint; below it the menu button layout is used
const isDesktop = window.matchMedia('(width >= 1200px)');

// the panels sit under their buttons from this width (lg)
const isLarge = window.matchMedia('(width >= 992px)');

const ANNOUNCEMENT_KEY = 'announcement-closed';
// fragment with the rewards-status block opened by the Rewards button (page metadata overrides it)
const REWARDS_STATUS_PATH = '/secure/fragments/rewards-status';
const CODE_HELP_PAGE = '/secure/how-it-works';
const OFFERS_PAGE = '/secure/coupons';
const OFFERS_LABEL = 'Available Offers';
// how long the offers popup takes to slide away (the closing animation in header.css)
const SLIDE_MS = 300;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
// closes the Rewards menu (set once it is built), so the mobile menu never opens on top of it
let closeRewardsMenu = () => {};
// closes the Enter Code panel (set once it is built), for the same reason
let closeCodePanel = () => {};
// closes the Available Offers popup of the bell (set once it is built), likewise
let closeOffersPanel = () => {};

/**
 * Builds the warning block shown at the foot of the mobile menu panel:
 * the product label (CIGARETTES) over the Surgeon General's warning image.
 * @param {string[]} labels Label lines
 * @param {Element|null} img The warning image
 * @returns {Element}
 */
function buildPanelWarnings(labels, img) {
  const wrapper = document.createElement('div');
  wrapper.className = 'nav-panel-warnings';
  labels.forEach((text) => {
    const label = document.createElement('div');
    label.className = 'nav-panel-warnings-label';
    label.textContent = text;
    wrapper.append(label);
  });
  if (img) {
    const image = img.cloneNode();
    image.removeAttribute('class');
    image.loading = 'eager';
    wrapper.append(image);
  }
  return wrapper;
}

/**
 * Fallback when the nav has no warning section of its own: copies the label and the
 * small-screen warning image from the footer, once. The footer loads after the header,
 * so this waits for it (for a few seconds at most).
 * @param {Element} nav The nav element
 */
function addPanelWarnings(nav) {
  const navSections = nav.querySelector('.nav-sections');
  if (!navSections || navSections.querySelector('.nav-panel-warnings')) return;
  const warnings = document.querySelector('footer .footer-warnings');
  if (!warnings) {
    const footer = document.querySelector('footer');
    if (!footer || nav.dataset.waitingForFooter) return;
    nav.dataset.waitingForFooter = 'true';
    let timer;
    const observer = new MutationObserver(() => {
      if (!footer.querySelector('.footer-warnings')) return;
      observer.disconnect();
      clearTimeout(timer);
      delete nav.dataset.waitingForFooter;
      addPanelWarnings(nav);
    });
    observer.observe(footer, { childList: true, subtree: true });
    // a footer without a warning (or one that fails to load) must not be watched forever
    timer = setTimeout(() => {
      observer.disconnect();
      delete nav.dataset.waitingForFooter;
    }, 10000);
    return;
  }
  const labels = [...warnings.querySelectorAll('.footer-warnings-label')].map((el) => el.textContent.trim());
  const img = warnings.querySelector('.footer-warnings-mobile') || warnings.querySelector('img');
  navSections.append(buildPanelWarnings(labels, img));
}

/**
 * Keeps the mobile menu panel directly under the nav bar, wherever the sticky header is.
 * @param {Element} nav The nav element
 */
function placePanel(nav) {
  nav.style.setProperty('--nav-panel-top', `${Math.round(nav.getBoundingClientRect().bottom)}px`);
}

/**
 * Toggles the mobile menu
 * @param {Element} nav The nav element
 * @param {Boolean|null} forceExpanded Optional state to force
 */
function toggleMenu(nav, forceExpanded = null) {
  const expanded = forceExpanded !== null ? forceExpanded : nav.getAttribute('aria-expanded') !== 'true';
  const button = nav.querySelector('.nav-hamburger button');
  if (isDesktop.matches) {
    nav.removeAttribute('aria-expanded');
    document.body.style.overflowY = '';
  } else {
    if (expanded) {
      closeRewardsMenu();
      closeCodePanel();
      closeOffersPanel();
      placePanel(nav);
      addPanelWarnings(nav);
    }
    nav.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    document.body.style.overflowY = expanded ? 'hidden' : '';
  }
  button.setAttribute('aria-label', expanded && !isDesktop.matches ? 'Close navigation' : 'Open navigation');
}

/**
 * Marks the link that points at the current page as active: an exact match, the
 * secure homepage (/secure) for the "Home" item, or the section the page sits in.
 * @param {Element} navSections The nav sections container
 */
function markActiveLink(navSections) {
  // local previews serve pages under /content
  const strip = (path) => path.replace(/^\/content(?=\/)/, '').replace(/\.html$/, '').replace(/\/$/, '');
  const current = strip(window.location.pathname);
  const links = [...navSections.querySelectorAll('a[href]')];
  const linkPath = (a) => strip(new URL(a.href, window.location).pathname);
  // a section link also covers the pages below it: /secure/rewards-nav -> /secure/rewards/...
  const isParent = (a) => {
    const base = linkPath(a).replace(/-nav$/, '');
    return base.split('/').length > 2 && current.startsWith(`${base}/`);
  };
  // the deepest matching section wins: /secure/rewards/catalog over /secure/rewards
  const parents = links.filter(isParent)
    .sort((a, b) => linkPath(b).length - linkPath(a).length);
  const active = links.find((a) => linkPath(a) === current)
    || (['', '/secure', '/secure/home'].includes(current) ? links[0] : null)
    || parents[0];
  if (active) {
    const item = active.closest('li');
    if (item) item.classList.add('active');
    active.setAttribute('aria-current', 'page');
  }
}

/**
 * Turns the authored tools list into the rewards, code, notification and profile controls.
 * Each item is recognised by its label (then its link), so authors can drop, add or reorder items;
 * an item that matches nothing takes the first role still free, in the usual order
 * (rewards, enter code, notifications, profile).
 * @param {Element} navTools The nav tools container
 */
function decorateTools(navTools) {
  const roles = [
    ['notifications', /notification/i],
    ['profile', /profile|account/i],
    ['code', /code/i],
    ['rewards', /reward/i],
  ];
  const order = ['rewards', 'code', 'notifications', 'profile'];
  const used = new Set();
  // top-level items only: a list nested inside an item is part of that item
  const items = [...navTools.querySelectorAll('li')].filter((li) => !li.parentElement.closest('li'));
  const unmatched = [];
  const findRole = (text) => roles.find(([name, re]) => !used.has(name) && re.test(text));
  items.forEach((li) => {
    const link = li.querySelector('a');
    const label = li.textContent.trim();
    // the label decides first; the link address only when the label says nothing
    const role = findRole(label) || (link ? findRole(link.getAttribute('href') || '') : null);
    if (role) {
      used.add(role[0]);
      li.classList.add(`nav-${role[0]}`);
    } else {
      unmatched.push(li);
    }
    if (link && label) link.setAttribute('aria-label', label);
  });
  unmatched.forEach((li) => {
    const free = order.find((name) => !used.has(name));
    if (!free) return;
    used.add(free);
    li.classList.add(`nav-${free}`);
  });
}

/**
 * Builds the dismissible announcement bar from the authored section.
 * @param {Element} section The announcement section
 * @returns {Element} The announcement element
 */
function buildAnnouncement(section) {
  const bar = document.createElement('div');
  bar.className = 'nav-announcement';
  const content = document.createElement('div');
  content.className = 'nav-announcement-content';
  content.append(...(section.querySelector('.default-content-wrapper') || section).childNodes);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'nav-announcement-close';
  close.setAttribute('aria-label', 'Close announcement');
  close.addEventListener('click', () => {
    bar.remove();
    document.documentElement.style.setProperty('--announcement-height', '0px');
    const nav = document.getElementById('nav');
    if (nav && nav.getAttribute('aria-expanded') === 'true') placePanel(nav);
    try {
      sessionStorage.setItem(ANNOUNCEMENT_KEY, 'true');
    } catch (e) {
      // do nothing
    }
  });
  bar.append(content, close);
  return bar;
}

/**
 * A block table authored inside a list item is not converted to a block by the page service and
 * arrives as a plain table. Builds the block the table stands for (first row: name and variants,
 * e.g. "code-entry (code-entry-nav)"; the other rows: key | value) and loads it.
 * @param {Element} table The authored table
 * @returns {Promise<Element>} The block
 */
async function blockFromTable(table) {
  const [head, ...rows] = [...table.querySelectorAll('tr')];
  const [, name, variants = ''] = head.textContent.trim().match(/^([\w-]+)\s*(?:\(([^)]*)\))?/);
  const block = document.createElement('div');
  block.classList.add(name.toLowerCase(), ...variants.split(',').map((v) => v.trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean));
  rows.forEach((row) => {
    const line = document.createElement('div');
    [...row.children].forEach((cell) => {
      const col = document.createElement('div');
      col.innerHTML = cell.innerHTML;
      line.append(col);
    });
    block.append(line);
  });
  // in the nav a code-entry block is always the nav variant
  if (block.classList.contains('code-entry')) block.classList.add('code-entry-nav');
  // decorateBlock marks the block's parent as its wrapper: give it one of its own
  const wrapper = document.createElement('div');
  wrapper.append(block);
  table.replaceWith(wrapper);
  decorateBlock(block);
  await loadBlock(block);
  return block;
}

/**
 * The Secure Nav's code-entry block (variant code-entry-nav), taken out of the nav tools list so
 * it is not read as a nav item. Any code-entry block or block table in the tools is that block.
 * Without one, the block is built from its default content (Redeem Code button, "Where's my
 * code?" link), so the Enter Code tab works before the nav is authored.
 * @param {Element} nav The nav element
 * @returns {Promise<Element|null>} The block, or null when the nav has no Enter Code item
 */
async function takeCodeEntry(nav) {
  if (!nav.querySelector('.nav-tools')) return null;
  let block = nav.querySelector('.nav-tools .code-entry');
  if (!block) {
    const table = [...nav.querySelectorAll('.nav-tools table')]
      .find((t) => /^code-entry\b/i.test(t.querySelector('tr')?.textContent.trim() || ''));
    if (table) block = await blockFromTable(table);
  }
  if (!block) {
    const fallback = document.createElement('table');
    fallback.innerHTML = `<tr><td>code-entry (code-entry-nav)</td></tr>
      <tr><td>button</td><td>Redeem Code</td></tr>
      <tr><td>link</td><td><a href="${CODE_HELP_PAGE}">Where\u2019s my code?</a></td></tr>`;
    nav.querySelector('.nav-tools').append(fallback);
    block = await blockFromTable(fallback);
  }
  const holder = block.closest('.code-entry-wrapper') || block;
  const item = holder.closest('li');
  const list = item?.parentElement;
  holder.remove();
  if (item && !item.textContent.trim()) item.remove();
  if (list && !list.children.length) list.remove();
  return block;
}

/**
 * The tools are laid out as one row, which is one list. Authors may split them over several lists
 * (for example to put a block between two items); those items join the first list.
 * @param {Element} navTools The nav tools container
 */
function mergeToolLists(navTools) {
  const [first, ...rest] = [...navTools.querySelectorAll('ul')].filter((list) => !list.closest('li'));
  if (!first) return;
  rest.forEach((list) => {
    first.append(...list.children);
    list.remove();
  });
}

/**
 * The Enter Code control: its button shows a panel under the nav bar with the authored code-entry
 * block (variant code-entry-nav, blocks/code-entry), hidden until then.
 * Without an authored block the item stays as it is.
 * @param {Element} nav The nav element
 * @param {Element} navWrapper The nav bar
 * @param {Element|null} block The code-entry block from the nav
 */
function decorateEnterCode(nav, navWrapper, block) {
  const item = nav.querySelector('.nav-tools .nav-code');
  if (!item || !block) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nav-code-button';
  button.textContent = item.textContent.trim() || 'Enter Code';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'nav-code-panel');
  item.replaceChildren(button);

  const panel = document.createElement('div');
  panel.id = 'nav-code-panel';
  panel.className = 'nav-code-panel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', 'Enter code');
  panel.hidden = true;
  panel.append(block.closest('.code-entry-wrapper') || block);
  navWrapper.append(panel);

  // the block's close button asks for the panel to close
  panel.addEventListener('code-entry:close', () => {
    // eslint-disable-next-line no-use-before-define
    toggle(false);
    button.focus();
  });
  // from lg the 375px panel lines up with the right edge of the button
  const place = () => {
    const right = navWrapper.getBoundingClientRect().right - item.getBoundingClientRect().right;
    panel.style.setProperty('--nav-code-right', `${Math.max(0, Math.round(right))}px`);
  };
  const toggle = (open) => {
    if (open) {
      // the mobile menu, the Rewards menu and this panel share the space under the nav bar
      if (nav.getAttribute('aria-expanded') === 'true') toggleMenu(nav, false);
      closeRewardsMenu();
      // side by side on a wide window (as on the source); on a small one they share the strip
      if (!isLarge.matches) closeOffersPanel();
      place();
    }
    panel.hidden = !open;
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) block.dispatchEvent(new CustomEvent('code-entry:open'));
  };
  closeCodePanel = () => { if (!panel.hidden) toggle(false); };
  // the whole item opens it, brackets included
  item.addEventListener('click', () => toggle(panel.hidden));
  document.addEventListener('click', (event) => {
    // the scan dialog sits in the block; a click on its scrim targets the dialog itself
    const beside = isLarge.matches && event.target.closest?.('.nav-offers-panel, li.nav-notifications');
    const inside = panel.contains(event.target) || item.contains(event.target)
      || event.target.closest?.('dialog') || beside;
    if (!panel.hidden && !inside) toggle(false);
  });
  window.addEventListener('keydown', (event) => {
    // Escape belongs to the scan dialog while it is open
    if (event.code === 'Escape' && !panel.hidden && !document.querySelector('dialog[open]')) {
      toggle(false);
      button.focus();
    }
  });
  window.addEventListener('resize', () => { if (!panel.hidden) place(); });
}

/**
 * The offer count is asked for once: the bell's popup and the Coupons link share it. It comes
 * from scripts/rewards-api.js (mock data for now); without an answer there is no count.
 */
let offerCount = null;
function loadOfferCount() {
  if (!offerCount) offerCount = availableOffers().then(({ count }) => count).catch(() => 0);
  return offerCount;
}

/** A round count badge; hidden until a count above zero is known. */
function buildCountBadge(className) {
  const badge = document.createElement('span');
  badge.className = `nav-count ${className}`;
  badge.hidden = true;
  loadOfferCount().then((count) => {
    if (!count) return;
    badge.textContent = String(count);
    badge.setAttribute('aria-label', `${count} available ${count === 1 ? 'offer' : 'offers'}`);
    badge.hidden = false;
  });
  return badge;
}

/** The Coupons link, in the link bar and so in the mobile menu, shows the offer count. */
function decorateCouponCount(nav) {
  const link = [...nav.querySelectorAll('.nav-sections a[href]')]
    .find((a) => /\/coupons(\.html)?\/?$/.test(new URL(a.href, window.location).pathname)
      || /^coupons$/i.test(a.textContent.trim()));
  if (link) link.append(buildCountBadge('nav-coupons-count'));
}

/**
 * Takes the authored Available Offers item (an anchor in a tools list item) out of the tools, so
 * it is not read as a nav item; the bell's popup shows it.
 * @param {Element} nav The nav element
 * @returns {{text: string, href: string}} The anchor's label and address (defaults when absent)
 */
function takeOffersLink(nav) {
  const link = [...nav.querySelectorAll('.nav-tools li a[href]')]
    .find((a) => /offer/i.test(a.textContent));
  const found = { text: OFFERS_LABEL, href: OFFERS_PAGE };
  if (!link) return found;
  found.text = link.textContent.trim() || OFFERS_LABEL;
  found.href = link.getAttribute('href');
  const item = link.closest('li');
  const list = item?.parentElement;
  item.remove();
  if (list && !list.children.length) list.remove();
  return found;
}

/**
 * The bell: its button opens the Available Offers popup, which slides in from the right under the
 * nav bar. Hidden until the bell is used; the count comes from loadOfferCount.
 * @param {Element} nav The nav element
 * @param {Element} navWrapper The nav bar
 * @param {{text: string, href: string}} offers The authored Available Offers link
 */
function decorateOffers(nav, navWrapper, offers) {
  const item = nav.querySelector('.nav-tools .nav-notifications');
  if (!item) return;
  const label = item.textContent.trim() || 'Notifications';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nav-offers-button';
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'nav-offers-panel');
  item.replaceChildren(button);

  const panel = document.createElement('div');
  panel.id = 'nav-offers-panel';
  panel.className = 'nav-offers-panel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', offers.text);
  panel.hidden = true;
  const link = document.createElement('a');
  link.className = 'nav-offers-link';
  link.href = offers.href;
  link.textContent = offers.text;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'nav-offers-close';
  close.setAttribute('aria-label', 'Close');
  // the count sits inside the link: a click on the number goes to the offers page as well
  link.append(buildCountBadge('nav-offers-count'));
  panel.append(link, close);
  navWrapper.append(panel);

  let hideTimer = 0;
  // from lg the popup's right edge lines up with the profile icon
  const place = () => {
    const edge = nav.querySelector('.nav-tools .nav-profile') || item;
    const right = navWrapper.getBoundingClientRect().right - edge.getBoundingClientRect().right;
    panel.style.setProperty('--nav-offers-right', `${Math.max(0, Math.round(right))}px`);
  };
  const toggle = (open) => {
    if (open) {
      // the mobile menu and the Rewards menu share the space under the nav bar
      if (nav.getAttribute('aria-expanded') === 'true') toggleMenu(nav, false);
      closeRewardsMenu();
      // side by side on a wide window (as on the source); on a small one they share the strip
      if (!isLarge.matches) closeCodePanel();
      place();
    }
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
    clearTimeout(hideTimer);
    if (open) {
      panel.classList.remove('nav-offers-closing');
      panel.hidden = false;
    } else if (!panel.hidden) {
      // it leaves the way it came: sliding out to the right, then it is hidden
      if (reducedMotion.matches) {
        panel.hidden = true;
      } else {
        panel.classList.add('nav-offers-closing');
        hideTimer = setTimeout(() => {
          panel.hidden = true;
          panel.classList.remove('nav-offers-closing');
        }, SLIDE_MS);
      }
    }
  };
  closeOffersPanel = () => { if (!panel.hidden) toggle(false); };
  const isOpen = () => !panel.hidden && !panel.classList.contains('nav-offers-closing');
  item.addEventListener('click', () => toggle(!isOpen()));
  close.addEventListener('click', () => {
    toggle(false);
    button.focus();
  });
  document.addEventListener('click', (event) => {
    // on a wide window the Enter Code panel can stay open next to this one
    const beside = isLarge.matches && event.target.closest('.nav-code-panel, li.nav-code');
    const inside = panel.contains(event.target) || item.contains(event.target) || beside;
    if (!panel.hidden && !inside) toggle(false);
  });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Escape' && !panel.hidden) {
      toggle(false);
      button.focus();
    }
  });
  window.addEventListener('resize', () => { if (!panel.hidden) place(); });
}

/**
 * The member's Rewards button and the rewards-status menu (a fragment) it opens under the nav bar.
 * @param {Element} nav The nav element
 * @param {Element} navWrapper The nav bar
 * @param {Element} status The rewards-status block
 * @param {string} text The button label ("Rewards")
 * @param {() => void} [onOpen] Called each time the menu opens
 * @returns {{button: Element, setPoints: (points: number|null) => void}}
 */
function buildRewardsMenu(nav, navWrapper, status, text, onOpen = () => {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nav-rewards-button';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'nav-rewards-panel');
  const label = document.createElement('span');
  label.className = 'nav-rewards-label';
  label.textContent = text;
  const points = document.createElement('span');
  points.className = 'nav-rewards-points';
  button.append(label, points);

  const panel = document.createElement('div');
  panel.id = 'nav-rewards-panel';
  panel.className = 'nav-rewards-panel';
  panel.hidden = true;
  panel.append(status);
  navWrapper.append(panel);

  // from lg the 375px menu lines up with the right edge of the button
  const place = () => {
    const right = navWrapper.getBoundingClientRect().right - button.getBoundingClientRect().right;
    panel.style.setProperty('--nav-rewards-right', `${Math.max(0, Math.round(right))}px`);
  };
  const toggle = (open) => {
    // the mobile menu and the Rewards menu share the space under the nav bar
    if (open && nav.getAttribute('aria-expanded') === 'true') toggleMenu(nav, false);
    if (open) {
      closeCodePanel();
      closeOffersPanel();
    }
    panel.hidden = !open;
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      place();
      onOpen();
    }
  };
  closeRewardsMenu = () => toggle(false);
  const close = status.querySelector('.rewards-status-close');
  button.addEventListener('click', (event) => {
    const open = panel.hidden;
    toggle(open);
    // opened from the keyboard (no pointer): the menu sits after the nav in the page, so focus
    // moves into it; Escape and its close button bring focus back to this button
    if (open && event.detail === 0 && close) close.focus();
  });
  if (close) {
    close.addEventListener('click', () => {
      toggle(false);
      button.focus();
    });
  }
  // a click anywhere else closes it, as on the live site
  document.addEventListener('click', (event) => {
    const inside = panel.contains(event.target) || button.contains(event.target);
    if (!panel.hidden && !inside) toggle(false);
  });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Escape' && !panel.hidden) {
      toggle(false);
      button.focus();
    }
  });
  window.addEventListener('resize', () => { if (!panel.hidden) place(); });
  return {
    button,
    // null: the balance could not be read (the menu says so)
    setPoints: (value) => {
      points.textContent = value === null ? '' : `${formatPoints(value)} ${POINTS_LABEL}`;
    },
  };
}

/**
 * The Rewards control, as on the live site: members get a button with their points balance that
 * opens the rewards-status menu under the nav bar; non-members get its Join Rewards link instead,
 * and no Enter Code. A sign-up on the page switches it to the member button at once, with the
 * sign-up's points, and a redeem refreshes the balance. While the balance loads the authored
 * Rewards link stays (marked busy); when the menu cannot be loaded, it stays. When the balance
 * cannot be read, the button opens the menu without points, where the card says so (as on the
 * live site); opening it reads the balance again.
 * @param {Element} nav The nav element
 * @param {Element} navWrapper The nav bar
 */
async function decorateRewardsStatus(nav, navWrapper) {
  const item = nav.querySelector('.nav-tools .nav-rewards');
  if (!item) return;
  const text = item.textContent.trim() || 'Rewards';
  const code = nav.querySelector('.nav-tools .nav-code');
  const source = getMetadata('rewards-status') || REWARDS_STATUS_PATH;
  const path = new URL(source, window.location).pathname;
  // listen before waiting: a sign-up can finish while the menu and balance are still loading,
  // and the membership read before it would otherwise show Join Rewards to a new member
  let ready = null;
  let signedUp = null;
  window.addEventListener(MEMBERSHIP_EVENT, (event) => {
    if (!event.detail?.member) return;
    if (ready) ready(event.detail);
    else signedUp = event.detail;
  });
  window.addEventListener(BALANCE_EVENT, () => { if (ready) ready(null); });

  item.setAttribute('aria-busy', 'true');
  const [fragment, loaded] = await Promise.all([
    loadFragment(path).catch(() => null),
    membership().catch(() => null),
  ]);
  item.removeAttribute('aria-busy');
  const status = fragment && fragment.querySelector('.rewards-status');
  const member = signedUp || loaded;
  if (!status) return;

  let menu = null;
  // whether the last read of the balance failed: opening the menu tries again
  let failed = !member;
  const showMember = (points) => {
    if (!menu) {
      menu = buildRewardsMenu(nav, navWrapper, status, text, () => {
        // the card and the button read the balance again (BALANCE_EVENT reaches both)
        if (failed) window.dispatchEvent(new CustomEvent(BALANCE_EVENT));
      });
    }
    menu.setPoints(points);
    if (!item.contains(menu.button)) {
      item.replaceChildren(menu.button);
      item.classList.remove('nav-rewards-guest');
      item.classList.add('nav-rewards-member');
      if (code) code.hidden = false;
    }
  };
  const showGuest = () => {
    const join = status.querySelector('.rewards-status-join a');
    if (!join) return;
    const link = join.cloneNode(true);
    link.className = 'nav-rewards-join';
    // the Rewards menu may be open (a retry found a visitor who is not a member): close it first,
    // its button is going away
    closeRewardsMenu();
    item.replaceChildren(link);
    item.classList.add('nav-rewards-guest');
    if (code) code.hidden = true;
  };
  // the current balance, read again (after a sign-up, a redeem or a failed read)
  const refresh = () => membership()
    .then((latest) => {
      const wasFailed = failed;
      failed = false;
      if (latest.member) showMember(latest.points);
      else if (wasFailed) showGuest();
    })
    .catch(() => {
      failed = true;
      if (menu) menu.setPoints(null);
    });
  if (!member) showMember(null);
  else if (member.member) showMember(member.points);
  else showGuest();
  if (signedUp) refresh();

  // a sign-up shows the member button straight away with the sign-up's points, then the real
  // balance; a redeem (no detail) only refreshes the balance of a member
  ready = (detail) => {
    if (detail) showMember(detail.points);
    if (detail || menu) refresh();
  };
}

/**
 * On every screen size the header slides away while the page scrolls down and comes back while
 * it scrolls up (the class header-hidden moves it, see header.css). It stays in view near the
 * top of the page, while a menu or panel is open and while it holds the focus.
 * @param {Element} block The header block element
 */
function decorateAutoHide(block) {
  const header = block.closest('header');
  if (!header) return;
  const THRESHOLD = 6; // px of scrolling that count as a direction
  let lastY = window.scrollY;
  let ticking = false;

  const busy = () => header.matches(':focus-within, :hover')
    || block.querySelector('.nav-code-panel:not([hidden]), .nav-rewards-panel:not([hidden]), .nav-offers-panel:not([hidden]), nav[aria-expanded="true"]');
  const update = () => {
    ticking = false;
    const y = Math.max(window.scrollY, 0);
    const delta = y - lastY;
    if (Math.abs(delta) < THRESHOLD) return;
    lastY = y;
    // near the top the header always shows; otherwise the direction decides
    const hide = delta > 0 && y > header.offsetHeight && !busy();
    header.classList.toggle('header-hidden', hide);
  };
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(update);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
}

/**
 * loads and decorates the header: announcement bar and nav
 * @param {Element} block The header block element
 */
export default async function decorate(block) {
  // load nav as fragment
  const navMeta = getMetadata('nav');
  const navPath = navMeta ? new URL(navMeta, window.location).pathname : '/nav';
  const fragment = await loadFragment(navPath);
  if (!fragment) {
    // no navigation for this page (e.g. the logged-out sign-in page): take no space
    const header = block.closest('header');
    if (header) header.classList.add('header-no-nav');
    return;
  }

  // decorate nav DOM
  block.textContent = '';
  const nav = document.createElement('nav');
  nav.id = 'nav';
  while (fragment.firstElementChild) nav.append(fragment.firstElementChild);

  const classes = ['brand', 'sections', 'tools'];
  classes.forEach((c, i) => {
    const section = nav.children[i];
    if (section) section.classList.add(`nav-${c}`);
  });
  // after the tools, either optional section may come first: a section with an image is the
  // Surgeon General's warning for the mobile menu, a text-only section is the announcement
  [...nav.children].slice(classes.length).forEach((section) => {
    const role = section.querySelector('img') ? 'warnings' : 'announcement';
    if (!nav.querySelector(`.nav-${role}`)) section.classList.add(`nav-${role}`);
  });

  let announcement = null;
  const announcementSection = nav.querySelector('.nav-announcement');
  // without a bar the sticky header must not keep the bar's 50px offset
  if (!announcementSection) document.documentElement.style.setProperty('--announcement-height', '0px');
  if (announcementSection) {
    let closed = false;
    try {
      closed = sessionStorage.getItem(ANNOUNCEMENT_KEY) === 'true';
    } catch (e) {
      // do nothing
    }
    if (closed) {
      document.documentElement.style.setProperty('--announcement-height', '0px');
    } else {
      announcement = buildAnnouncement(announcementSection);
    }
    announcementSection.remove();
  }

  const navBrand = nav.querySelector('.nav-brand');
  const brandLink = navBrand && navBrand.querySelector('.button');
  if (brandLink) {
    brandLink.className = '';
    const container = brandLink.closest('.button-container');
    if (container) container.className = '';
  }

  const navSections = nav.querySelector('.nav-sections');
  const navTools = nav.querySelector('.nav-tools');
  // the authored Enter Code block is panel content, not a nav item
  const codeEntry = await takeCodeEntry(nav);
  const offersLink = takeOffersLink(nav);
  if (navTools) mergeToolLists(navTools);
  if (navTools) decorateTools(navTools);

  // small screens hide the profile icon, so the menu lists My Profile last
  const profileLink = navTools && navTools.querySelector('.nav-profile a[href]');
  const sectionList = navSections && navSections.querySelector('ul');
  if (profileLink && sectionList) {
    const item = document.createElement('li');
    item.className = 'nav-panel-profile';
    const link = document.createElement('a');
    link.href = profileLink.href;
    link.textContent = profileLink.textContent.trim() || 'My Profile';
    item.append(link);
    sectionList.append(item);
  }
  if (navSections) markActiveLink(navSections);

  // a warning authored in the nav takes precedence over the copy from the footer
  const warningsSection = nav.querySelector('.nav-warnings');
  if (warningsSection) {
    if (navSections) {
      const labels = [...warningsSection.querySelectorAll('p')]
        .filter((el) => !el.querySelector('img') && el.textContent.trim())
        .map((el) => el.textContent.trim());
      navSections.append(buildPanelWarnings(labels, warningsSection.querySelector('img')));
    }
    warningsSection.remove();
  }

  // hamburger for mobile
  const hamburger = document.createElement('div');
  hamburger.classList.add('nav-hamburger');
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-controls', 'nav');
  button.setAttribute('aria-label', 'Open navigation');
  const icon = document.createElement('span');
  icon.className = 'nav-hamburger-icon';
  button.append(icon, buildCountBadge('nav-hamburger-count'));
  hamburger.append(button);
  hamburger.addEventListener('click', () => toggleMenu(nav));
  nav.append(hamburger);
  toggleMenu(nav, false);
  isDesktop.addEventListener('change', () => toggleMenu(nav, false));
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && nav.getAttribute('aria-expanded') === 'true') toggleMenu(nav, false);
  });
  // rotation, resizing or scrolling (iOS ignores the scroll lock) moves the nav bar
  const followNav = () => { if (nav.getAttribute('aria-expanded') === 'true') placePanel(nav); };
  window.addEventListener('resize', followNav);
  window.addEventListener('scroll', followNav, { passive: true });

  const navWrapper = document.createElement('div');
  navWrapper.className = 'nav-wrapper';
  navWrapper.append(nav);
  if (announcement) block.append(announcement);
  block.append(navWrapper);
  // not awaited: the header shows at once and the Rewards control updates when the balance is in
  decorateEnterCode(nav, navWrapper, codeEntry);
  decorateOffers(nav, navWrapper, offersLink);
  decorateCouponCount(nav);
  decorateRewardsStatus(nav, navWrapper);
  decorateAutoHide(block);
}
