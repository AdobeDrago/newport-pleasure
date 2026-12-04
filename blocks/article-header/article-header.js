/**
 * Builds a responsive <picture> from authored images: first image is the desktop version,
 * an optional second image the mobile version.
 * @param {Element[]} imgs Authored <img> elements
 * @param {string} className Class for the picture
 * @returns {Element|null} The picture, or null when nothing was authored
 */
function buildPicture(imgs, className) {
  const [desktop, mobile] = imgs;
  if (!desktop) return null;
  const picture = document.createElement('picture');
  picture.className = className;
  if (mobile) {
    const source = document.createElement('source');
    source.media = '(max-width: 575px)';
    source.srcset = mobile.currentSrc || mobile.src;
    picture.append(source);
  }
  const img = document.createElement('img');
  img.src = (desktop.currentSrc || desktop.src).replace('width=750', 'width=2000');
  img.alt = desktop.alt || '';
  img.loading = 'eager';
  picture.append(img);
  return picture;
}

/**
 * article-header: Lounge article header with the section logo, headline, lead image
 * and a previous / next bar. Authored as key | value rows:
 *   logo | desktop image, then optional mobile image
 *   link | link the logo points to (e.g. back to the Lounge)
 *   title | headline
 *   image | lead image
 *   previous | link to the previous article
 *   next | link to the next article
 * Like and comment counts are personal live data and are not part of the block.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const config = {};
  [...block.children].forEach((row) => {
    const [keyCell, valueCell] = [...row.children];
    if (keyCell && valueCell) config[keyCell.textContent.trim().toLowerCase()] = valueCell;
  });
  const parts = [];

  const logo = config.logo && buildPicture([...config.logo.querySelectorAll('img')], 'article-header-logo');
  if (logo) {
    const href = config.link && config.link.querySelector('a[href]');
    if (href) {
      const a = document.createElement('a');
      a.href = href.href;
      a.title = href.textContent.trim();
      a.append(logo);
      parts.push(a);
    } else {
      parts.push(logo);
    }
  }

  const content = document.createElement('div');
  content.className = 'article-header-content';
  const title = config.title ? config.title.textContent.trim() : '';
  if (title) {
    const h1 = document.createElement('h1');
    h1.textContent = title;
    content.append(h1);
  }
  const lead = config.image && config.image.querySelector('img');
  if (lead) {
    const figure = document.createElement('div');
    figure.className = 'article-header-image';
    lead.loading = 'eager';
    figure.append(lead.closest('picture') || lead);
    content.append(figure);
  }

  const bar = document.createElement('div');
  bar.className = 'article-header-bar';
  ['previous', 'next'].forEach((key) => {
    const link = config[key] && config[key].querySelector('a[href]');
    if (!link) return;
    link.classList.add(`article-header-${key}`);
    link.title = link.title || link.textContent.trim();
    bar.append(link);
  });
  if (bar.children.length) content.append(bar);

  parts.push(content);
  block.replaceChildren(...parts);
}
