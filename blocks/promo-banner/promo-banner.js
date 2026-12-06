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

export default function decorate(block) {
  const [bg, logo] = [...block.querySelectorAll('picture')];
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
