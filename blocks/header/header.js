import { getMetadata } from '../../scripts/aem.js';
import { membership, BALANCE_EVENT, MEMBERSHIP_EVENT } from '../../scripts/rewards-api.js';
import { formatPoints, POINTS_LABEL } from '../../scripts/rewards-ui.js';
import { loadFragment } from '../fragment/fragment.js';

// the full link bar starts at the xl breakpoint; below it the menu button layout is used
const isDesktop = window.matchMedia('(width >= 1200px)');

const ANNOUNCEMENT_KEY = 'announcement-closed';
// fragment with the rewards-status block opened by the Rewards button (page metadata overrides it)
const REWARDS_STATUS_PATH = '/secure/fragments/rewards-status';
// the member navigation, for secure pages that do not name their own
const SECURE_NAV_PATH = '/secure-nav';
// closes the Rewards menu (set once it is built), so the mobile menu never opens on top of it
let closeRewardsMenu = () => {};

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
 * loads and decorates the header: announcement bar and nav
 * @param {Element} block The header block element
 */
export default async function decorate(block) {
  // load nav as fragment: the page's `nav` metadata, else, as on the live site, the member
  // navigation on secure pages and none on the public ones (sign-in, sign-up)
  const navMeta = getMetadata('nav');
  // scripts.js marks secure pages before any block loads
  const secure = document.documentElement.classList.contains('secure-page');
  let navPath = null;
  if (navMeta) navPath = new URL(navMeta, window.location).pathname;
  else if (secure) navPath = SECURE_NAV_PATH;
  const fragment = navPath ? await loadFragment(navPath) : null;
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
  button.append(icon);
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
  decorateRewardsStatus(nav, navWrapper);
}
