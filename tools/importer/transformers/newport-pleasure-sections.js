/* eslint-disable */
/* global WebImporter */

/**
 * Sections transformer for www.newport-pleasure.com.
 *
 * beforeTransform (after block discovery, before parsing): turns the
 * "Find your pleasure" lockup (#find-your-logo) into a plain image so it
 * imports as default content above the login and registration-wizard blocks.
 *
 * afterTransform: adds a Section Metadata block with the template section's
 * style (e.g. login-panel) at the end of each styled section. Section breaks
 * (<hr>) are added before every section but the first.
 */

const ORIGIN = 'https://www.newport-pleasure.com';

function pickImageSrc(wrapper) {
  const candidates = [];
  wrapper.querySelectorAll('img').forEach((img) => {
    candidates.push(img.getAttribute('src'), img.getAttribute('data-src'), img.getAttribute('srcset'));
  });
  wrapper.querySelectorAll('source').forEach((s) => candidates.push(s.getAttribute('srcset')));
  candidates.push(wrapper.getAttribute('data-asset'));
  const real = candidates
    .filter(Boolean)
    .map((c) => c.split(',')[0].trim().split(/\s+/)[0])
    .find((c) => c && !c.startsWith('data:') && !c.startsWith('./') && !c.includes('{.width}'));
  if (!real) return '';
  try {
    return new URL(real, ORIGIN).href;
  } catch (e) {
    return real;
  }
}

function findSection(document, section) {
  return (section.selector || [])
    .map((s) => {
      try { return document.querySelector(s); } catch (e) { return null; }
    })
    .find(Boolean);
}

export default function transform(hookName, element, payload) {
  const { document } = payload;
  const template = payload.template || {};
  const sections = template.sections || [];

  if (hookName === 'beforeTransform') {
    const logo = element.querySelector('#find-your-logo');
    if (logo) {
      const src = pickImageSrc(logo);
      if (src) {
        const altImg = [...logo.querySelectorAll('img')].find((i) => (i.getAttribute('alt') || '').trim());
        const img = document.createElement('img');
        img.src = src;
        img.alt = (altImg && altImg.getAttribute('alt').trim()) || logo.getAttribute('data-title') || 'Newport Find your pleasure';
        const p = document.createElement('p');
        p.append(img);
        logo.replaceWith(p);
      }
    }

    sections.forEach((section, i) => {
      if (i === 0) return;
      const target = findSection(document, section);
      if (target) target.before(document.createElement('hr'));
    });
  }

  if (hookName === 'afterTransform') {
    sections.forEach((section) => {
      if (!section.style) return;
      const target = findSection(document, section);
      if (!target) return;
      const meta = WebImporter.Blocks.createBlock(document, {
        name: 'Section Metadata',
        cells: { style: section.style },
      });
      target.append(meta);
    });
  }
}
