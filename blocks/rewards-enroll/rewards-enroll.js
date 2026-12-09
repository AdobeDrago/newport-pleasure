/*
 * Rewards Enroll block: the Newport Rewards sign-up page
 * (www.newport-pleasure.com/secure/rewards-enroll).
 *
 * Authoring: two columns per row. The band background, optional, one image per labelled row:
 *   | Background        | (desktop image)      |  from md up
 *   | Background Mobile | (small-screen image) |  below md (the desktop image when left out)
 * (The earlier form, a first row holding both images, still works.) The other rows are
 * image | text, read in order:
 *   1. sign-up view  | logo | # Become a Newport Rewards Member
 *                    |      | intro paragraph(s)
 *                    |      | Yes, I accept the [terms and conditions.](/secure/footer-links/...)
 *                    |      | **Sign Up Now**                       (bold paragraph = button)
 *   2. member view   | logo | # Earn points. Get Rewarded. / paragraph(s) / [Keep Earning](/...)
 *   3+ welcome steps | image | ## Thank you for registering          (optional, first step)
 *                    |       | ### Enter Codes / text / **Next**
 * Any part can be left out. The button of the last step closes the welcome popup.
 *
 * Flow (as on the live site): ticking the terms box enables Sign Up Now; signing up calls the
 * rewards API. On success the block switches to the member view and opens the welcome popup;
 * closing it goes to the member view's link (Rewards home). On failure the API's error message
 * shows under the button. Members see the member view straight away.
 *
 * Gate: rewards pages send visitors who are not members here with `?return=<page>`. The member
 * view's link (and closing the welcome popup) then goes back to that page instead, so a new member
 * lands where they were heading. Only same-site /secure/ pages are accepted.
 */

import {
  enroll, membership, returnPath, DEFAULT_ERROR,
} from '../../scripts/rewards-api.js';
import createCarousel from '../../scripts/rewards-carousel.js';
import createRewardsDialog from '../../scripts/rewards-dialog.js';
import {
  isLabelParagraph as isLabel, isLinkParagraph as isLinkOnly, labelledRow,
} from '../../scripts/rewards-ui.js';

// labelled background rows (as labelKey makes them) -> which image
const BACKGROUND_LABELS = {
  background: 'desktop',
  'background-desktop': 'desktop',
  'background-image': 'desktop',
  'background-mobile': 'mobile',
  'mobile-background': 'mobile',
};

let uid = 0;

// the sign-up row's terms line reads like "Yes, I accept the [terms and conditions](...)"
const TERMS_TEXT = /\b(accept|agree|terms|conditions)\b/i;

/** A paragraph with a link that is the terms line: its words or its link say so. */
function isTermsParagraph(p) {
  const link = p.querySelector('a[href]');
  return Boolean(link) && (TERMS_TEXT.test(p.textContent) || /terms/i.test(link.getAttribute('href')));
}

/**
 * Splits one authored row into its parts. In the sign-up row and the welcome steps the last bold
 * paragraph is the button label; the sign-up row's terms line is its last paragraph with a link
 * that talks about the terms; the member row's last link-only paragraph is its button. Everything
 * else stays as text, links and bold lines included.
 * @param {Element} row
 * @param {'signup'|'member'|'slide'} kind
 */
function readRow(row, kind) {
  const cells = [...row.children];
  const picture = row.querySelector('picture');
  const textCell = cells.find((cell) => !cell.querySelector('picture')) || cells[cells.length - 1];
  const parts = {
    picture, headings: [], paragraphs: [], label: null, link: null, terms: null,
  };
  if (!textCell) return parts;
  const children = [...textCell.children];
  const ps = children.filter((child) => child.tagName === 'P');
  // the member row has no button label: a bold line there is copy
  const label = kind === 'member' ? null : [...ps].reverse().find(isLabel);
  const terms = kind === 'signup'
    ? [...ps].reverse().find((p) => p !== label && isTermsParagraph(p)) : null;
  const button = kind === 'member' ? [...ps].reverse().find(isLinkOnly) : null;
  children.forEach((child) => {
    if (/^H[1-6]$/.test(child.tagName)) parts.headings.push(child);
    else if (child === label) parts.label = child.textContent.trim();
    else if (child === terms) parts.terms = child;
    else if (child === button) parts.link = child.querySelector('a');
    else if (child.textContent.trim() && !child.querySelector('picture')) parts.paragraphs.push(child);
  });
  return parts;
}

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter(Boolean));
  return node;
}

/** Content shared by both views: logo, title and intro text. */
function buildContent(parts) {
  const content = el('div', 'rewards-enroll-content');
  if (parts.picture) content.append(el('div', 'rewards-enroll-logo', parts.picture));
  const [title] = parts.headings;
  if (title) {
    title.classList.add('rewards-enroll-title');
    content.append(title);
  }
  if (parts.paragraphs.length) content.append(el('div', 'rewards-enroll-text', ...parts.paragraphs));
  return content;
}

function buildSignup(parts) {
  const view = el('div', 'rewards-enroll-view rewards-enroll-signup');
  const content = buildContent(parts);
  uid += 1;

  let checkbox = null;
  if (parts.terms) {
    checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = `rewards-enroll-terms-${uid}`;
    checkbox.className = 'rewards-enroll-checkbox';
    const label = el('label', 'rewards-enroll-terms-label', ...parts.terms.childNodes);
    label.htmlFor = checkbox.id;
    content.append(el('div', 'rewards-enroll-terms', checkbox, label));
  }

  const button = el('button', 'rewards-enroll-button');
  button.type = 'button';
  button.textContent = parts.label || 'Sign Up Now';
  // as on the live site, signing up needs the terms accepted first
  button.disabled = Boolean(checkbox);
  if (checkbox) checkbox.addEventListener('change', () => { button.disabled = !checkbox.checked; });
  content.append(el('div', 'rewards-enroll-actions', button));

  const error = el('div', 'rewards-enroll-error', el('p'));
  error.setAttribute('role', 'alert');
  error.hidden = true;
  content.append(error);

  view.append(content);
  return {
    view, button, error, checkbox,
  };
}

function buildMember(parts) {
  const view = el('div', 'rewards-enroll-view rewards-enroll-member');
  const content = buildContent(parts);
  if (parts.link) {
    parts.link.className = 'rewards-enroll-button';
    content.append(el('div', 'rewards-enroll-actions', parts.link));
  }
  view.append(content);
  return { view, link: parts.link };
}

function buildSlide(parts, isLast) {
  const slide = el('div', '');
  const [first, second] = parts.headings;
  const heading = second ? first : null;
  const title = second || first;
  if (heading) {
    heading.classList.add('rewards-enroll-slide-heading');
    slide.append(heading);
  }
  if (parts.picture) slide.append(el('div', 'rewards-enroll-slide-picture', parts.picture));
  if (title) {
    title.classList.add('rewards-enroll-slide-title');
    slide.append(title);
  }
  if (parts.paragraphs.length) slide.append(el('div', 'rewards-enroll-slide-text', ...parts.paragraphs));
  const button = el('button', 'rewards-enroll-button rewards-enroll-slide-button');
  button.type = 'button';
  button.textContent = parts.label || (isLast ? 'Got it' : 'Next');
  slide.append(button);
  slide.querySelectorAll('img').forEach((img) => { img.loading = 'eager'; });
  return { slide, button, heading: heading || title };
}

/**
 * The welcome popup: the shared rewards dialog holding the step carousel. Tapping outside the
 * panel closes it on small screens only, as on the live site.
 */
function buildDialog(slideParts, onClose) {
  const built = slideParts.map((parts, i) => buildSlide(parts, i === slideParts.length - 1));
  const carousel = createCarousel(built.map((b) => b.slide), { prefix: 'rewards-enroll', label: 'Welcome to Newport Rewards' });
  const overview = el('div', 'rewards-enroll-overview', carousel.element, carousel.dots);
  const popup = createRewardsDialog({
    prefix: 'rewards-enroll',
    content: [overview],
    labelledBy: built[0] && built[0].heading,
    label: 'Welcome to Newport Rewards',
    scrollArea: overview,
    closeOnBackdrop: true,
    onClose,
  });
  built.forEach(({ button }) => button.addEventListener('click', () => {
    if (!carousel.next()) popup.close();
  }));
  return {
    dialog: popup.dialog,
    open: () => {
      carousel.show(0);
      popup.open();
    },
  };
}

/** A row with images and no text is the band background. */
function isBackgroundRow(row) {
  return Boolean(row.querySelector('picture, img')) && !row.textContent.trim();
}

/**
 * The band background: the desktop image from the md breakpoint up, the small-screen one below
 * (the desktop image alone when only one is authored). Edge Delivery's optimised sources are kept.
 * @param {Element|null} desktopImage a picture (or img)
 * @param {Element|null} mobileImage
 * @returns {Element|null}
 */
function buildBackground(desktopImage, mobileImage) {
  const desktop = desktopImage || mobileImage;
  const mobile = mobileImage || desktop;
  if (!desktop) return null;
  const picture = document.createElement('picture');
  if (mobile !== desktop) {
    const wide = [...desktop.querySelectorAll('source')].filter((source) => source.media);
    const desktopImg = desktop.querySelector('img') || desktop;
    const sources = wide.length ? wide : [Object.assign(document.createElement('source'), { srcset: desktopImg.src })];
    sources.forEach((source) => {
      const copy = source.cloneNode();
      copy.media = '(width >= 768px)';
      picture.append(copy);
    });
  }
  // all of the small-screen image's sources, its larger renditions included (600px to 767px);
  // the desktop sources come first, so they win from 768px
  [...mobile.querySelectorAll('source')].forEach((source) => picture.append(source.cloneNode()));
  const img = (mobile.querySelector('img') || mobile).cloneNode();
  img.alt = '';
  img.loading = 'eager';
  picture.append(img);
  const wrapper = el('div', 'rewards-enroll-background', picture);
  wrapper.setAttribute('aria-hidden', 'true');
  return wrapper;
}

/**
 * loads and decorates the rewards-enroll block
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const allRows = [...block.children];
  const images = { desktop: null, mobile: null };
  const backgroundRows = allRows.filter((row) => {
    const match = labelledRow(row, BACKGROUND_LABELS);
    if (!match) return false;
    images[match.part] = match.cell.querySelector('picture') || match.cell.querySelector('img');
    return true;
  });
  // the earlier form: only the first row can be the background, so a content row left without
  // text stays content
  if (!backgroundRows.length && allRows.length && isBackgroundRow(allRows[0])) {
    backgroundRows.push(allRows[0]);
    const pictures = [...allRows[0].querySelectorAll('picture')];
    const [desktop, mobile] = pictures.length ? pictures : [...allRows[0].querySelectorAll('img')];
    Object.assign(images, { desktop, mobile });
  }
  const rows = allRows.filter((row) => !backgroundRows.includes(row));
  const kinds = ['signup', 'member'];
  const [signupParts, memberParts, ...slideParts] = rows.map((row, i) => readRow(row, kinds[i] || 'slide'));
  const background = buildBackground(images.desktop, images.mobile);
  block.textContent = '';
  if (background) block.append(background);

  const signup = signupParts ? buildSignup(signupParts) : null;
  const member = memberParts ? buildMember(memberParts) : null;
  const back = returnPath(new URLSearchParams(window.location.search).get('return'));
  if (back && member && member.link) member.link.href = back;
  if (signup) block.append(signup.view);
  if (member) block.append(member.view);

  const showView = (isMember) => {
    if (signup) signup.view.hidden = Boolean(isMember && member);
    if (member) member.view.hidden = !(isMember && member) && Boolean(signup);
  };
  showView(false);

  // where a new member goes next: the gated page they came from, else the member view's link
  const next = () => back || (member && member.link ? member.link.href : null);
  let welcome = null;
  if (slideParts.length) {
    welcome = buildDialog(slideParts, () => {
      const target = next();
      if (target) window.location.href = target;
    });
    block.append(welcome.dialog);
  }
  // once a sign-up succeeds, the membership read at load (possibly still on its way) is stale
  let signedUp = false;

  if (signup) {
    signup.button.addEventListener('click', async () => {
      signup.button.disabled = true;
      signup.button.setAttribute('aria-busy', 'true');
      signup.error.hidden = true;
      let result;
      try {
        result = await enroll();
      } catch (e) {
        result = { success: false, errorMessage: DEFAULT_ERROR };
      }
      signup.button.removeAttribute('aria-busy');
      if (result.success) {
        signedUp = true;
        showView(true);
        if (welcome) welcome.open();
        else if (back && !(member && member.link)) {
          // nothing to click on the way back: go straight to the page the visitor asked for
          window.location.assign(back);
        } else {
          // the sign-up view is gone: keep keyboard focus on the page, at the member view
          const target = member && (member.link || member.view.querySelector('.rewards-enroll-title'));
          if (target) {
            if (!target.matches('a[href]')) target.tabIndex = -1;
            target.focus();
          }
        }
      } else {
        signup.error.querySelector('p').textContent = result.errorMessage || DEFAULT_ERROR;
        signup.error.hidden = false;
        signup.button.disabled = Boolean(signup.checkbox && !signup.checkbox.checked);
      }
    });
  }

  // not awaited: the page carries on loading, and the view switches once membership is known
  membership()
    .then(({ member: isMember }) => { if (!signedUp) showView(isMember); })
    .catch(() => {
      // membership unknown: keep the sign-up view
    });
}
