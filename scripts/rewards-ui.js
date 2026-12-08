/*
 * Shared pieces of the rewards blocks (rewards-catalog, rewards-redeem): the points line, reward
 * images and the links between the catalog and its redeem pages. Styling stays with the block
 * that uses them; class names take the block's prefix.
 */

export const POINTS_LABEL = 'PTS';
export const STARTING_AT = 'Starting at';

// Redeem page per reward type; every other type uses the digital item page. The reward id
// travels as `?id=`, like the `/<id>.html` suffix on the live site.
const REDEEM_PAGES = { rjr_coupon: '/secure/rewards/catalog/mobile-coupon' };
const DIGITAL_ITEM_PAGE = '/secure/rewards/catalog/digital-item';
export const CATALOG_PAGE = '/secure/rewards/catalog';

// Scene7 rendition for reward images: the live site's 600x376 size, as WebP at quality 90 (the
// live site's PNG weighs about 6x more and looks the same; PSNR 31-40 dB)
const IMAGE_RENDITION = 'fmt=webp-alpha&wid=600&hei=376&qlt=90';

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** @param {number} points */
export function formatPoints(points) {
  return (Number(points) || 0).toLocaleString('en');
}

/** The redeem page of a reward type, without the reward id. */
export function redeemPage(group) {
  return REDEEM_PAGES[group] || DIGITAL_ITEM_PAGE;
}

/** The redeem page of a reward. */
export function redeemLink(item) {
  return `${redeemPage(item.group)}?id=${encodeURIComponent(item.id)}`;
}

/** The reward image at the size the live site uses. */
export function rewardImageSrc(url) {
  if (!url) return '';
  return `${url}${url.includes('?') ? '&' : '?'}${IMAGE_RENDITION}`;
}

/**
 * A reward image.
 * @param {string} url Scene7 image url from the rewards service
 * @param {string} alt
 * @param {{eager?: boolean}} [options]
 */
export function rewardImage(url, alt, { eager = false } = {}) {
  const img = el('img');
  img.src = rewardImageSrc(url);
  img.alt = alt;
  img.loading = eager ? 'eager' : 'lazy';
  img.width = 600;
  img.height = 376;
  return img;
}

/**
 * "Starting at 550 PTS": the number in `<prefix>-points` and the words in `<prefix>-points-label`,
 * so a block can size them separately.
 * @param {{points: number, startingAt?: boolean}} item
 * @param {{prefix: string, className?: string, tag?: string}} options
 */
export function pointsLine(item, { prefix, className = '', tag = 'p' }) {
  const line = el(tag, className);
  if (item.startingAt) line.append(el('span', `${prefix}-points-label`, `${STARTING_AT} `));
  line.append(
    el('span', `${prefix}-points`, formatPoints(item.points)),
    el('span', `${prefix}-points-label`, ` ${POINTS_LABEL}`),
  );
  return line;
}

/** An authored paragraph that only holds bold (or italic) text, with no link: a button label. */
export function isLabelParagraph(p) {
  const strong = p.querySelector(':scope > strong, :scope > em');
  return Boolean(strong) && p.textContent.trim() === strong.textContent.trim() && !p.querySelector('a');
}

/** An authored paragraph holding nothing but a link (scripts.js marks these `button-wrapper`). */
export function isLinkParagraph(p) {
  // a link without an address is plain text
  const link = p.querySelector('a[href]');
  return Boolean(link) && (p.classList.contains('button-wrapper')
    || p.textContent.trim() === link.textContent.trim());
}

// formatting the rewards service may send in reward descriptions and legal copy
const ALLOWED_TAGS = new Set(['P', 'BR', 'UL', 'OL', 'LI', 'B', 'STRONG', 'I', 'EM', 'U', 'SUP', 'SUB', 'SPAN', 'A']);

/**
 * Rich text from the rewards service, reduced to plain formatting: any other element is
 * replaced by its text, every attribute is dropped except a safe link address.
 * @param {string} html
 * @returns {DocumentFragment}
 */
export function safeRichText(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const clean = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) return;
      if (child.nodeType !== Node.ELEMENT_NODE || !ALLOWED_TAGS.has(child.tagName)) {
        // drop scripts and styles outright; keep the text of anything else
        if (child.nodeType === Node.ELEMENT_NODE && !['SCRIPT', 'STYLE', 'TEMPLATE'].includes(child.tagName)) {
          clean(child);
          child.replaceWith(...child.childNodes);
        } else child.remove();
        return;
      }
      const href = child.tagName === 'A' ? child.getAttribute('href') : null;
      [...child.attributes].forEach((attr) => child.removeAttribute(attr.name));
      // site paths, but not protocol-relative "//host" (or "/\host") addresses to other sites
      if (href && /^(https?:|\/(?![/\\])|#|mailto:)/i.test(href.trim())) child.setAttribute('href', href.trim());
      clean(child);
    });
  };
  clean(template.content);
  return template.content;
}
