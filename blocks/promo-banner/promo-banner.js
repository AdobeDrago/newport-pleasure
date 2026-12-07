/**
 * Builds a responsive background <picture> from the authored images.
 * First image is the desktop photo, an optional second one the mobile photo.
 * @param {Element[]} imgs Authored <img> elements
 * @returns {Element|null} The picture, or null when nothing was authored
 */
function buildBackground(imgs) {
  const [desktop, mobile] = imgs;
  if (!desktop) return null;
  const picture = document.createElement('picture');
  picture.className = 'promo-banner-bg';
  if (mobile) {
    const source = document.createElement('source');
    source.media = '(max-width: 575px)';
    source.srcset = mobile.currentSrc || mobile.src;
    picture.append(source);
  }
  const img = document.createElement('img');
  img.src = desktop.currentSrc || desktop.src;
  img.alt = '';
  img.loading = 'lazy';
  picture.append(img);
  return picture;
}

/**
 * promo-banner: full-width photo banner with a headline, optional copy,
 * optional logo and one call to action. Row 1 holds the background photo(s),
 * the remaining rows hold content; a cell with only an image becomes a media
 * column, any other cell a text column.
 *
 * Variants: hero, content-right, content-bottom, gold, mobile-heading-lg,
 * audience-menthol (hidden until a personalization layer enables it).
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const [bgRow, ...contentRows] = [...block.children];
  if (!bgRow) return;

  const bg = buildBackground([...bgRow.querySelectorAll('img')]);
  bgRow.remove();

  const content = document.createElement('div');
  content.className = 'promo-banner-content';
  contentRows.forEach((row) => {
    [...row.children].forEach((cell) => {
      const hasText = cell.textContent.trim() !== '';
      cell.classList.add(hasText ? 'promo-banner-text' : 'promo-banner-media');
      content.append(cell);
    });
    row.remove();
  });

  content.querySelectorAll('.promo-banner-text a[href]').forEach((a) => {
    a.classList.add('promo-banner-cta');
    a.title = a.title || a.textContent.trim();
    const p = a.closest('p');
    if (p) p.classList.add('promo-banner-cta-wrapper');
  });
  // authors leave empty paragraphs where the source had spacing
  content.querySelectorAll('p').forEach((p) => {
    if (!p.textContent.trim() && !p.querySelector('img, picture')) p.remove();
  });

  block.replaceChildren(...[bg, content].filter(Boolean));
}
