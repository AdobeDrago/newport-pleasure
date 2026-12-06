/*
 * Promo Banner block
 *
 * Authoring (one column; rows are optional and order-independent):
 *   | Promo Banner                                   |
 *   | <background image>                             |  first picture = background
 *   | <logo image>  # Heading  [Button link]         |  second picture = logo (optional)
 *
 * The first picture is the full-bleed background, the second (if any) is a logo above the
 * heading. The first heading (or, failing that, the first plain paragraph) is the headline.
 * The first link becomes the call-to-action button.
 */

function el(tag, cls) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  return node;
}

const DESKTOP_QUERY = '(min-width: 768px)';

// Pictures inside the row whose first cell is `label` (e.g. "Background"), if such a row exists.
function labeledPictures(block, label) {
  const row = [...block.children].find((r) => r.children.length > 1
    && r.firstElementChild.textContent.trim().toLowerCase() === label);
  return row ? [...row.querySelectorAll('picture')] : null;
}

// Two authored images (desktop first, mobile second) become one art-directed <picture>.
function buildBackground([desktop, mobile]) {
  if (!desktop || !mobile) return desktop;
  const deskImg = desktop.querySelector('img');
  const mobImg = mobile.querySelector('img');
  if (!deskImg || !mobImg) return desktop;
  const deskSrc = desktop.querySelector('source[media]')?.getAttribute('srcset') || deskImg.src;
  const mobSrc = mobile.querySelector('source:not([media])')?.getAttribute('srcset');

  const picture = document.createElement('picture');
  const deskSource = document.createElement('source');
  deskSource.media = DESKTOP_QUERY;
  deskSource.srcset = deskSrc;
  picture.append(deskSource);
  if (mobSrc) {
    const mobSource = document.createElement('source');
    mobSource.srcset = mobSrc;
    picture.append(mobSource);
  }
  picture.append(mobImg);
  return picture;
}

export default function decorate(block) {
  const pictures = [...block.querySelectorAll('picture')];
  const bgPictures = labeledPictures(block, 'background');
  const logoPictures = labeledPictures(block, 'logo');
  const bg = bgPictures ? buildBackground(bgPictures) : pictures[0];
  const logo = logoPictures ? logoPictures[0] : (!bgPictures && pictures[1]) || undefined;
  const link = block.querySelector('a');

  let heading = block.querySelector('h1, h2, h3, h4, h5, h6');
  if (!heading) {
    const text = [...block.querySelectorAll('p')]
      .find((p) => p.textContent.trim() && !p.querySelector('picture, a'));
    if (text) {
      heading = document.createElement('h2');
      heading.textContent = text.textContent.trim();
    }
  }

  block.textContent = '';

  if (bg) {
    const bgWrap = el('div', 'promo-banner-bg');
    bgWrap.append(bg);
    block.append(bgWrap);
  } else {
    block.classList.add('no-image');
  }

  const content = el('div', 'promo-banner-content');
  if (logo) {
    const logoWrap = el('div', 'promo-banner-logo');
    logoWrap.append(logo);
    content.append(logoWrap);
  }
  if (heading) {
    heading.classList.add('promo-banner-heading');
    content.append(heading);
  }
  if (link) {
    // aem.js already styled it as a default button; use this block's own look instead.
    link.className = 'promo-banner-cta';
    link.removeAttribute('title');
    const wrap = el('p', 'promo-banner-actions');
    wrap.append(link);
    content.append(wrap);
  }
  block.append(content);
}
