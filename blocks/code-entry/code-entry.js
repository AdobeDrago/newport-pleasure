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
  picture.className = 'code-entry-bg';
  // the WebP rendition of an authored image (the wide one has a media query), about a fortieth
  // of the PNG fallback's weight
  const webp = (el, wide) => el.closest('picture')
    ?.querySelector(`source[type="image/webp"]${wide ? '[media]' : ':not([media])'}`)?.srcset;
  const addSource = (srcset, { media, type } = {}) => {
    if (!srcset) return;
    const source = document.createElement('source');
    if (media) source.media = media;
    if (type) source.type = type;
    source.srcset = srcset;
    picture.append(source);
  };
  if (mobile) {
    addSource(webp(mobile, false), { media: '(max-width: 767px)', type: 'image/webp' });
    addSource(mobile.currentSrc || mobile.src, { media: '(max-width: 767px)' });
  }
  addSource(webp(desktop, true), { type: 'image/webp' });
  const img = document.createElement('img');
  // the delivered default is 750px wide; the desktop hero spans the full viewport
  img.src = (desktop.currentSrc || desktop.src).replace('width=750', 'width=2000');
  img.alt = '';
  img.loading = 'eager';
  // the largest thing on the rewards home page: fetch it first
  img.fetchPriority = 'high';
  picture.append(img);
  return picture;
}

/**
 * Builds the four-segment code field (3 characters each, e.g. XXX-XXX-XXX-XXX).
 * @returns {Element} The field wrapper
 */
function buildField() {
  const field = document.createElement('div');
  field.className = 'code-entry-field';
  for (let i = 0; i < 4; i += 1) {
    if (i > 0) {
      const sep = document.createElement('span');
      sep.className = 'code-entry-separator';
      sep.textContent = '-';
      sep.setAttribute('aria-hidden', 'true');
      field.append(sep);
    }
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 3;
    input.placeholder = 'XXX';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', `Code part ${i + 1} of 4`);
    // jump to the next segment once three characters are typed
    input.addEventListener('input', () => {
      input.value = input.value.toUpperCase();
      const next = input.parentElement.querySelectorAll('input')[i + 1];
      if (input.value.length === input.maxLength && next) next.focus();
    });
    field.append(input);
  }
  return field;
}

/**
 * code-entry: hero with the rewards logo, a four-segment code field and a redeem button.
 * Authored as key | value rows:
 *   background | desktop image, then optional mobile image
 *   logo | image
 *   heading | text
 *   note | helper text under the heading (e.g. the monthly limit)
 *   button | button label
 *   link | "where's my code" link
 * Redeeming needs the signed-in rewards service, so the button is not wired up here.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const config = {};
  [...block.children].forEach((row) => {
    const [keyCell, valueCell] = [...row.children];
    if (keyCell && valueCell) config[keyCell.textContent.trim().toLowerCase()] = valueCell;
  });
  const text = (key) => (config[key] ? config[key].textContent.trim() : '');

  const bg = config.background ? buildBackground([...config.background.querySelectorAll('img')]) : null;

  const content = document.createElement('div');
  content.className = 'code-entry-content';

  const logo = config.logo && config.logo.querySelector('img');
  if (logo) {
    logo.alt = logo.alt || 'Newport Rewards';
    const logoWrap = document.createElement('div');
    logoWrap.className = 'code-entry-logo';
    logoWrap.append(logo.closest('picture') || logo);
    content.append(logoWrap);
  }
  if (text('heading')) {
    const heading = document.createElement('h2');
    heading.textContent = text('heading');
    content.append(heading);
  }

  const form = document.createElement('form');
  form.className = 'code-entry-form';
  form.addEventListener('submit', (e) => e.preventDefault());
  if (text('note')) {
    const note = document.createElement('p');
    note.className = 'code-entry-note';
    note.textContent = text('note');
    form.append(note);
  }
  form.append(buildField());
  const link = config.link && config.link.querySelector('a[href]');
  if (link) {
    link.classList.add('code-entry-help');
    form.append(link);
  }
  if (text('button')) {
    const button = document.createElement('button');
    button.type = 'submit';
    button.className = 'code-entry-submit';
    button.textContent = text('button');
    form.append(button);
  }
  content.append(form);

  block.replaceChildren(...[bg, content].filter(Boolean));
}
