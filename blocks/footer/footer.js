/*
 * Footer block: renders the footer fragment (content/footer.plain.html).
 * All copy, links and images come from the fragment; this file only builds the
 * layout shell around them. Sections are recognised by their content shape:
 *   - only pictures                 -> background (1st desktop, 2nd mobile)
 *   - a list of links               -> legal navigation
 *   - a picture and a link          -> brand logo linking to the link target
 *   - text and pictures             -> label + warning images (1st desktop, 2nd mobile)
 *   - text only                     -> copyright line
 *   - a lone link to the SMS opt-in -> SMS icon (secure footer)
 * A page can swap in another fragment with a `footer` metadata path (e.g. /secure-footer);
 * the block then also gets a `footer-<name>` class (footer-secure). Without it, /footer is used.
 */

import { getMetadata } from '../../scripts/aem.js';
import { isSecurePath } from '../../scripts/secure-guard.js';

// sm breakpoint: the desktop background takes over from 576px (mobile first)
const DESKTOP_QUERY = '(width >= 576px)';

/**
 * Fetches the footer fragment: the page's `footer` metadata path first, then /content (local
 * preview), then the site root (DA/EDS).
 * @returns {Promise<{html: string, base: string, variant: string}|null>}
 */
async function fetchFragment() {
  // the page's `footer` metadata, else, as on the live site, the member footer on secure pages
  const path = window.location.pathname.replace(/^\/content(?=\/)/, '').replace(/\.html$/, '');
  const custom = getMetadata('footer') || (isSecurePath(path) ? '/secure-footer' : '');
  if (custom) {
    const { pathname } = new URL(custom, window.location);
    const resp = await fetch(`${pathname}.plain.html`);
    if (resp.ok) {
      const variant = pathname.split('/').pop().replace(/-?footer$/, '');
      return { html: await resp.text(), base: resp.url, variant };
    }
  }
  // metadata-independent: /content first (localhost), then root (DA/EDS prod)
  let resp = await fetch('/content/footer.plain.html');
  if (!resp.ok) resp = await fetch('/footer.plain.html');
  if (!resp.ok) return null;
  return { html: await resp.text(), base: resp.url, variant: '' };
}

/**
 * Resolves relative image URLs against the fragment URL so they work on any page path.
 * @param {Element} root
 * @param {string} base
 */
function resolveMedia(root, base) {
  root.querySelectorAll('img[src]').forEach((img) => {
    img.src = new URL(img.getAttribute('src'), base).href;
  });
  root.querySelectorAll('source[srcset]').forEach((source) => {
    source.srcset = new URL(source.getAttribute('srcset'), base).href;
  });
}

function hasText(section) {
  return [...section.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')]
    .some((el) => !el.querySelector('picture, img') && el.textContent.trim());
}

function classify(section) {
  const pictures = section.querySelectorAll('picture, img:not(picture img)');
  const links = section.querySelectorAll('a[href]');
  if (section.querySelector('ul, ol') && links.length) return 'nav';
  if (!pictures.length && links.length === 1 && /sms/i.test(links[0].getAttribute('href'))) return 'sms';
  if (pictures.length && links.length) return 'logo';
  if (pictures.length && hasText(section)) return 'warnings';
  if (pictures.length) return 'background';
  if (hasText(section)) return 'copyright';
  return 'other';
}

function firstImg(el) {
  return el ? el.querySelector('img') : null;
}

/**
 * One <picture>: the second (small-screen) image by default, the first from the sm breakpoint up.
 * @param {Element[]} pictures
 * @param {string} className
 */
function buildResponsivePicture(pictures, className) {
  const picture = document.createElement('picture');
  picture.className = className;
  const desktop = firstImg(pictures[0]);
  const mobile = firstImg(pictures[1]);
  const addSource = (srcset, { media, type } = {}) => {
    if (!srcset) return;
    const source = document.createElement('source');
    if (media) source.media = media;
    if (type) source.type = type;
    source.srcset = srcset;
    picture.append(source);
  };
  // the WebP renditions of an authored picture: the wide one (it has a media query) or the small
  const webp = (el, wide) => el?.querySelector(`source[type="image/webp"]${wide ? '[media]' : ':not([media])'}`)
    ?.srcset;
  // the small-screen image is the default; the desktop one is a source from sm up
  if (desktop && mobile) {
    addSource(webp(pictures[0], true), { media: DESKTOP_QUERY, type: 'image/webp' });
    addSource(desktop.src, { media: DESKTOP_QUERY });
  }
  const base = mobile || desktop;
  if (base) {
    // the same size as the image itself, as WebP
    addSource(webp(mobile ? pictures[1] : pictures[0], false), { type: 'image/webp' });
    const img = base.cloneNode();
    img.loading = 'lazy';
    picture.append(img);
  }
  return picture;
}

function buildNav(section) {
  const nav = document.createElement('nav');
  nav.className = 'footer-nav';
  nav.setAttribute('aria-label', 'Legal');
  section.querySelectorAll('a[href]').forEach((a) => {
    a.target = '_blank';
    a.rel = 'noreferrer noopener';
  });
  // each authored list is its own row of links; with two or more, the first is the bold row
  // top-level lists only: a sub-list stays inside its parent's item
  const lists = [...section.querySelectorAll('ul, ol')]
    .filter((list) => !list.parentElement.closest('ul, ol'));
  if (lists.length > 1) lists[0].classList.add('footer-nav-primary');
  nav.append(...lists);
  return nav;
}

function buildSms(section) {
  const wrapper = document.createElement('div');
  wrapper.className = 'footer-sms';
  const link = section.querySelector('a[href]');
  const label = link.textContent.trim() || 'SMS Opt-In';
  const a = document.createElement('a');
  a.href = link.href;
  a.title = label;
  a.setAttribute('aria-label', label);
  wrapper.append(a);
  return wrapper;
}

function buildLogo(section) {
  const wrapper = document.createElement('div');
  wrapper.className = 'footer-logo';
  const link = section.querySelector('a[href]');
  const picture = section.querySelector('picture') || section.querySelector('img');
  const label = link.textContent.trim();
  const a = document.createElement('a');
  a.href = link.href;
  if (label) {
    a.title = label;
    a.setAttribute('aria-label', label);
  }
  a.append(picture);
  wrapper.append(a);
  return wrapper;
}

function buildWarnings(section) {
  const wrapper = document.createElement('div');
  wrapper.className = 'footer-warnings';
  const labels = [...section.querySelectorAll('p')]
    .filter((p) => !p.querySelector('picture, img') && p.textContent.trim());
  labels.forEach((p) => {
    const label = document.createElement('div');
    label.className = 'footer-warnings-label';
    label.textContent = p.textContent.trim();
    wrapper.append(label);
  });
  const images = document.createElement('div');
  images.className = 'footer-warnings-images';
  [...section.querySelectorAll('img')].forEach((img, i) => {
    img.classList.add(i === 0 ? 'footer-warnings-desktop' : 'footer-warnings-mobile');
    img.loading = 'lazy';
    images.append(img);
  });
  wrapper.append(images);
  return wrapper;
}

function buildCopyright(section) {
  const wrapper = document.createElement('div');
  wrapper.className = 'footer-copyright';
  wrapper.textContent = section.textContent.trim();
  return wrapper;
}

/**
 * loads and decorates the footer
 * @param {Element} block The footer block element
 */
export default async function decorate(block) {
  const fragment = await fetchFragment();
  block.textContent = '';
  if (!fragment) return;
  if (fragment.variant) block.classList.add(`footer-${fragment.variant}`);

  const tpl = document.createElement('div');
  tpl.innerHTML = fragment.html;
  resolveMedia(tpl, fragment.base);
  const sections = [...tpl.children].filter((el) => el.tagName === 'DIV');

  const strip = document.createElement('div');
  strip.className = 'footer-strip';

  const band = document.createElement('div');
  band.className = 'footer-band';
  const row = document.createElement('div');
  row.className = 'footer-row';

  const parts = {};
  sections.forEach((section) => {
    const role = classify(section);
    if (role === 'background') {
      band.append(buildResponsivePicture([...section.querySelectorAll('picture, img:not(picture img)')], 'footer-bg'));
    } else if (role === 'nav') parts.nav = buildNav(section);
    else if (role === 'sms') parts.sms = buildSms(section);
    else if (role === 'logo') parts.logo = buildLogo(section);
    else if (role === 'warnings') parts.warnings = buildWarnings(section);
    else if (role === 'copyright') parts.copyright = buildCopyright(section);
  });
  ['sms', 'nav', 'logo', 'warnings', 'copyright'].forEach((key) => {
    if (parts[key]) row.append(parts[key]);
  });

  band.append(row);
  block.append(strip, band);

  // from 768px the band is pinned to the window: reserve its height in the page
  const syncHeight = () => block.style.setProperty('--footer-height', `${band.getBoundingClientRect().height}px`);
  // the observer also fires once on start
  new ResizeObserver(syncHeight).observe(band);
}
