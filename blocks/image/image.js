/*
 * Image block: a full-bleed banner image (e.g. the leaderboard page header).
 *
 * Authoring (one column):
 *   | Image                                  |
 *   | <desktop image>  <mobile image>        |  mobile image optional, same cell or next row
 *
 * With two images, they become one art-directed <picture>: the desktop art from 576px up
 * (the live site's breakpoint), the mobile art below. One image is used as is.
 * Section layout (full width, no column padding) lives in styles/styles.css.
 */

const DESKTOP_QUERY = '(min-width: 576px)';

function desktopSources(picture) {
  const img = picture.querySelector('img');
  const withMedia = [...picture.querySelectorAll('source[media]')];
  const sources = withMedia.length
    ? withMedia.map((s) => s.cloneNode())
    : [Object.assign(document.createElement('source'), { srcset: img.currentSrc || img.src })];
  sources.forEach((source) => {
    source.media = DESKTOP_QUERY;
    // keep the desktop aspect ratio reserved before the image loads
    if (img.getAttribute('width') && img.getAttribute('height')) {
      source.setAttribute('width', img.getAttribute('width'));
      source.setAttribute('height', img.getAttribute('height'));
    }
  });
  return sources;
}

function artDirected(desktop, mobile) {
  const deskImg = desktop.querySelector('img');
  const mobImg = mobile.querySelector('img');
  if (!deskImg || !mobImg) return null;
  const picture = document.createElement('picture');
  picture.append(
    ...desktopSources(desktop),
    ...[...mobile.querySelectorAll('source:not([media])')].map((s) => s.cloneNode()),
  );
  mobImg.alt = deskImg.alt || mobImg.alt || '';
  picture.append(mobImg);
  return picture;
}

export default function decorate(block) {
  const [desktop, mobile] = block.querySelectorAll('picture');
  if (!desktop) return;
  const combined = mobile ? artDirected(desktop, mobile) : null;
  block.classList.toggle('image-art-directed', Boolean(combined));
  block.replaceChildren(combined || desktop);
}
