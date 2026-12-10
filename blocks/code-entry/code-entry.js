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

/* ---- code-entry-nav variant: the header's Enter Code panel (Secure Nav) ---- */

const NAV = 'code-entry';
const SCAN = 'code-entry-scan';
const SEGMENTS = 4;
const SEGMENT_LENGTH = 3;
const CODE_LENGTH = SEGMENTS * SEGMENT_LENGTH;
const TEXT = {
  scan: 'Scan code with camera',
  close: 'Close',
  success: 'Code redeemed.',
  scanFailed: 'We could not read that code. Type it in instead.',
};
const SCAN_TEXT = {
  disclaimer: '\u25bc Disclaimer \u25bc',
  align: '\u25b2 Align \u25b2',
  noCamera: 'The camera is not available. Type the code in instead.',
  failed: 'We could not read that code. Retake the photo or type it in.',
  retake: 'Retake',
  submit: 'Submit',
  shutter: 'Take photo',
  close: 'Close',
};

/** An element with a class and optional text. */
function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Letters and digits only, upper case: what a pack code is made of. */
const clean = (value) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');

function wireSegments(inputs, onChange) {
  const set = (code) => {
    const chars = clean(code).slice(0, CODE_LENGTH);
    inputs.forEach((input, i) => {
      input.value = chars.slice(i * SEGMENT_LENGTH, (i + 1) * SEGMENT_LENGTH);
    });
    onChange();
  };
  inputs.forEach((input, i) => {
    input.classList.add(`${NAV}-segment`);
    input.autocapitalize = 'characters';
    input.spellcheck = false;
    input.addEventListener('input', () => {
      input.value = clean(input.value);
      input.removeAttribute('aria-invalid');
      onChange();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Backspace' && input.value === '' && inputs[i - 1]) {
        event.preventDefault();
        inputs[i - 1].focus();
        inputs[i - 1].value = inputs[i - 1].value.slice(0, -1);
        onChange();
      } else if (event.key === 'ArrowLeft' && input.selectionStart === 0 && inputs[i - 1]) {
        event.preventDefault();
        inputs[i - 1].focus();
      } else if (event.key === 'ArrowRight' && input.selectionEnd === input.value.length
        && inputs[i + 1]) {
        event.preventDefault();
        inputs[i + 1].focus();
      }
    });
    input.addEventListener('paste', (event) => {
      const pasted = clean(event.clipboardData?.getData('text') || '');
      // a short paste behaves like typing; a longer one is a whole code
      if (pasted.length <= SEGMENT_LENGTH) return;
      event.preventDefault();
      set(pasted);
      inputs[Math.min(Math.floor(pasted.length / SEGMENT_LENGTH), SEGMENTS - 1)].focus();
    });
  });
  return {
    value: () => inputs.map((input) => input.value).join(''),
    set,
    invalid: (flag) => inputs.forEach((input) => {
      if (flag) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }),
  };
}

/**
 * Camera scan: a modal dialog with the live camera, a shutter button, then Retake or Submit for
 * the photo. Needs a camera and a secure page (https or localhost); without one the dialog says so.
 * @param {Element} block The block (the dialog is placed in it)
 * @returns {Promise<string>} The scanned code, or '' when the visitor closes the dialog
 */
function openScan(block) {
  return new Promise((resolve) => {
    const dialog = make('dialog', SCAN);
    dialog.setAttribute('aria-label', 'Scan code');

    const panel = make('div', `${SCAN}-panel`);
    const close = make('button', `${SCAN}-close`);
    close.type = 'button';
    close.setAttribute('aria-label', SCAN_TEXT.close);

    const video = make('video', `${SCAN}-video`);
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    const photo = make('canvas', `${SCAN}-photo`);
    photo.hidden = true;
    const finder = make('div', `${SCAN}-finder`);
    finder.append(video, photo);

    const note = make('p', `${SCAN}-note`);
    note.setAttribute('role', 'status');
    note.hidden = true;

    const shutter = make('button', `${SCAN}-shutter`);
    shutter.type = 'button';
    shutter.setAttribute('aria-label', SCAN_TEXT.shutter);
    const retake = make('button', `${SCAN}-retake`, SCAN_TEXT.retake);
    retake.type = 'button';
    const submit = make('button', `${SCAN}-submit`, SCAN_TEXT.submit);
    submit.type = 'button';
    const actions = make('div', `${SCAN}-actions`);
    actions.hidden = true;
    actions.append(retake, submit);

    const top = make('p', `${SCAN}-label`, SCAN_TEXT.disclaimer);
    const bottom = make('p', `${SCAN}-label`, SCAN_TEXT.align);
    panel.append(close, top, finder, bottom, note, shutter, actions);
    dialog.append(panel);
    // in the block, so its styles stay scoped to the variant; showModal lifts it to the top layer
    block.append(dialog);

    let stream = null;
    const stop = () => {
      if (stream) stream.getTracks().forEach((track) => track.stop());
      stream = null;
    };
    let done = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      stop();
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(code);
    };
    const say = (text) => {
      note.textContent = text;
      note.hidden = !text;
    };
    const showPhoto = (taken) => {
      photo.hidden = !taken;
      video.hidden = taken;
      shutter.hidden = taken;
      actions.hidden = !taken;
    };
    const start = async () => {
      say('');
      showPhoto(false);
      if (stream) return;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        video.srcObject = stream;
      } catch (e) {
        say(SCAN_TEXT.noCamera);
        shutter.disabled = true;
      }
    };

    close.addEventListener('click', () => finish(''));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish('');
    });
    // a click on the scrim, outside the panel
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) finish('');
    });
    shutter.addEventListener('click', () => {
      if (!video.videoWidth) return;
      photo.width = video.videoWidth;
      photo.height = video.videoHeight;
      photo.getContext('2d').drawImage(video, 0, 0);
      showPhoto(true);
      submit.focus();
    });
    retake.addEventListener('click', () => {
      showPhoto(false);
      shutter.focus();
    });
    submit.addEventListener('click', async () => {
      submit.disabled = true;
      say('');
      try {
        const blob = await new Promise((done2) => { photo.toBlob(done2, 'image/jpeg', 0.9); });
        const { scanCode } = await import('../../scripts/rewards-api.js');
        const result = await scanCode(blob);
        if (result.success && result.code) {
          finish(result.code);
          return;
        }
        say(SCAN_TEXT.failed);
      } catch (e) {
        say(SCAN_TEXT.failed);
      }
      submit.disabled = false;
    });

    dialog.showModal();
    start();
  });
}

function enhanceNav(block) {
  const content = block.querySelector('.code-entry-content');
  const form = block.querySelector('.code-entry-form');
  const fieldEl = block.querySelector('.code-entry-field');
  const redeem = block.querySelector('.code-entry-submit');
  const inputs = fieldEl ? [...fieldEl.querySelectorAll('input')] : [];
  if (!content || !form || !redeem || inputs.length !== SEGMENTS) return null;

  form.noValidate = true;
  redeem.hidden = true;

  const message = make('p', `${NAV}-message`);
  message.setAttribute('role', 'status');
  message.hidden = true;
  const say = (text) => {
    message.textContent = text;
    message.hidden = !text;
  };

  const field = wireSegments(inputs, () => {
    say('');
    redeem.hidden = field.value().length < CODE_LENGTH;
  });

  const scan = make('button', `${NAV}-camera`);
  scan.type = 'button';
  scan.setAttribute('aria-label', TEXT.scan);
  scan.addEventListener('click', async () => {
    try {
      const code = await openScan(block);
      if (code) {
        field.set(code);
        redeem.focus();
      }
    } catch (e) {
      say(TEXT.scanFailed);
    }
  });

  const box = make('div', `${NAV}-box`);
  fieldEl.replaceWith(box);
  box.append(fieldEl, scan);
  form.insertBefore(message, redeem);

  const close = make('button', `${NAV}-close`);
  close.type = 'button';
  close.setAttribute('aria-label', TEXT.close);
  // the header owns the panel: it closes it when it hears this
  close.addEventListener('click', () => {
    block.dispatchEvent(new CustomEvent('code-entry:close', { bubbles: true }));
  });
  content.prepend(close);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const code = field.value();
    if (code.length < CODE_LENGTH || redeem.getAttribute('aria-busy') === 'true') return;
    redeem.setAttribute('aria-busy', 'true');
    redeem.disabled = true;
    say('');
    let result;
    try {
      const { redeemCode } = await import('../../scripts/rewards-api.js');
      result = await redeemCode(code);
    } catch (e) {
      result = { success: false, errorMessage: 'Something went wrong. Please try again later.' };
    }
    redeem.removeAttribute('aria-busy');
    redeem.disabled = false;
    if (result.success) {
      field.set('');
      redeem.hidden = true;
      const points = (Number(result.points) || 0).toLocaleString('en');
      say(`${TEXT.success} ${points} PTS added.`);
    } else {
      field.invalid(true);
      say(result.errorMessage);
    }
  });

  return {
    focus: () => inputs[0].focus(),
    reset: () => {
      say('');
      field.invalid(false);
    },
  };
}

/**
 * Nav variant: the block sits hidden in the header's Enter Code panel; the header shows it when
 * the Enter Code tab is used. On code-entry:open the block clears its message and focuses the
 * first segment; its close button sends code-entry:close (bubbles) for the header to act on.
 * @param {Element} block The decorated block
 */
function setupNav(block) {
  const panel = enhanceNav(block);
  if (!panel) return;
  block.addEventListener('code-entry:open', () => {
    panel.reset();
    panel.focus();
  });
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
 * Redeeming needs the signed-in rewards service, so the homepage button is not wired up here.
 * Variant code-entry-nav (Secure Nav): only the button and link rows are used; the block becomes
 * the Enter Code panel with camera scan and redeem (see setupNav).
 * @param {Element} block The block element
 */
export default function decorate(block) {
  // code-entry-nav: the Secure Nav's Enter Code panel, with only the code field, link and button
  // (DA may also name it `code-entry--nav` or `enter-code-nav`; the stylesheet uses code-entry-nav)
  const isNav = [...block.classList].some((name) => /^(code-entry|enter-code)-{1,2}nav$/.test(name));
  if (isNav) block.classList.add('code-entry-nav');
  const config = {};
  [...block.children].forEach((row) => {
    const [keyCell, valueCell] = [...row.children];
    if (keyCell && valueCell) config[keyCell.textContent.trim().toLowerCase()] = valueCell;
  });
  const text = (key) => (config[key] ? config[key].textContent.trim() : '');

  const bg = !isNav && config.background ? buildBackground([...config.background.querySelectorAll('img')]) : null;

  const content = document.createElement('div');
  content.className = 'code-entry-content';

  const logo = !isNav && config.logo && config.logo.querySelector('img');
  if (logo) {
    logo.alt = logo.alt || 'Newport Rewards';
    const logoWrap = document.createElement('div');
    logoWrap.className = 'code-entry-logo';
    logoWrap.append(logo.closest('picture') || logo);
    content.append(logoWrap);
  }
  if (!isNav && text('heading')) {
    const heading = document.createElement('h2');
    heading.textContent = text('heading');
    content.append(heading);
  }

  const form = document.createElement('form');
  form.className = 'code-entry-form';
  form.addEventListener('submit', (e) => e.preventDefault());
  if (!isNav && text('note')) {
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
  if (isNav) setupNav(block);
}
