/* eslint-disable */
/* global WebImporter */

const ORIGIN = 'https://www.newport-pleasure.com';

function absolutize(src) {
  if (!src) return '';
  const first = src.split(',')[0].trim().split(/\s+/)[0];
  if (!first || first.startsWith('data:')) return '';
  try {
    return new URL(first, ORIGIN).href;
  } catch (e) {
    return first;
  }
}

function isRealSrc(src) {
  return !!src && !src.startsWith('data:') && !src.startsWith('./') && !src.includes('{.width}');
}

/**
 * Picks the real image URL for a <picture>: the desktop (min-width) source,
 * then the img src / data-src, then any fallback attribute on the wrapper.
 */
function pickPictureSrc(picture, wrapper) {
  const candidates = [];
  if (picture) {
    const desktop = picture.querySelector('source[media*="min-width"]');
    if (desktop) candidates.push(desktop.getAttribute('srcset'));
    picture.querySelectorAll('img').forEach((img) => {
      candidates.push(img.getAttribute('src'), img.getAttribute('data-src'), img.getAttribute('srcset'));
    });
    picture.querySelectorAll('source').forEach((s) => candidates.push(s.getAttribute('srcset')));
  }
  if (wrapper) {
    candidates.push(wrapper.getAttribute('data-asset'), wrapper.getAttribute('data-cmp-file-reference-mobile'));
  }
  const cleaned = candidates.filter(Boolean).map((c) => c.split(',')[0].trim().split(/\s+/)[0]);
  const real = cleaned.find(isRealSrc) || cleaned.find((c) => c && !c.startsWith('data:'));
  return absolutize(real);
}

function buildImg(document, src, alt) {
  const img = document.createElement('img');
  img.src = src;
  img.alt = alt || '';
  return img;
}

export default function parse(element, { document, params }) {
  const cells = [];

  // Row 1: background image (desktop source).
  const picture = element.matches && element.matches('picture') ? element : element.querySelector('picture');
  const bgSrc = pickPictureSrc(picture, null);
  if (bgSrc) {
    const bgImg = (picture && picture.querySelector('img')) || null;
    cells.push([buildImg(document, bgSrc, bgImg ? bgImg.getAttribute('alt') : '')]);
  }

  // Row 2: Newport wordmark from #np-logo.
  const logo = document.querySelector('#np-logo');
  if (logo) {
    const logoPicture = logo.querySelector('picture');
    const logoSrc = pickPictureSrc(logoPicture || logo, logo);
    const altImg = [...logo.querySelectorAll('img')].find((i) => (i.getAttribute('alt') || '').trim());
    const alt = (altImg && altImg.getAttribute('alt').trim()) || logo.getAttribute('data-title') || 'Newport';
    if (logoSrc) cells.push([buildImg(document, logoSrc, alt)]);
    // Remove the logo (and its now-empty grid column) so it is not duplicated.
    const column = logo.closest('.image');
    logo.remove();
    if (column && !column.textContent.trim() && !column.querySelector('img, picture')) column.remove();
  }

  if (!cells.length) {
    element.remove();
    return;
  }

  const block = WebImporter.Blocks.createBlock(document, { name: 'hero-login', cells });
  element.replaceWith(block);
}
