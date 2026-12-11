import {
  getCommunicationPrefs, getProfile, getTextSubscription, getTobaccoPreferences,
  mfaResend, mfaStart, mfaStatus, mfaTestCode, mfaVerify, setAvatar,
} from '../../scripts/profile-api.js';

const NAV = 'profile';
// the profile pictures are AEM assets; the page shows their thumbnails (<path>.thumb.png)
const ASSET_HOST = 'https://aem-stage.newport-pleasure.com';

const TEXT = {
  heading: 'Profile',
  greeting: 'Hey,',
  logout: 'Logout',
  loading: 'Loading your profile',
  failed: 'We could not load your profile. Refresh the page to try again.',
  gate: {
    title: 'Enter Passcode',
    intro: 'We have sent a one-time passcode to the following:',
    label: 'Passcode',
    required: '*Required',
    test: 'Test mode: MFA code',
    submit: 'Continue',
    note: 'There may be a delay in receiving your passcode. We recommend checking your junk/spam folder or waiting a moment before resending your code.',
    resend: 'Resend code',
    resent: 'We sent a new passcode.',
    invalid: 'That passcode is not correct. Check it and try again.',
    failed: 'We could not check your passcode. Try again.',
    sendFailed: 'We could not send you a passcode. Try again in a moment.',
  },
  avatar: {
    help: 'Need a new profile pic? Choose from our gallery here.',
    update: 'Update',
    saved: 'Your profile picture is updated.',
    failed: 'We could not update your profile picture. Try again.',
    label: 'Profile picture',
  },
  empty: 'Not provided',
  yes: 'Subscribed',
  no: 'Not subscribed',
};

// the sections of the page, in order; `id` picks the pane that is built for it
const SECTIONS = [
  { id: 'image', title: 'Profile image', text: 'Personalize your account with a new image from our gallery.' },
  { id: 'contact', title: 'Contact info', text: 'Update your name, address and phone number to stay connected.' },
  { id: 'email', title: 'Email', text: 'Update your email address and preferences so you don’t miss a thing.' },
  { id: 'texts', title: 'Sign up for texts', text: 'Tap in for texts from Newport to stay in the loop.' },
  { id: 'security', title: 'Security', text: 'Update your password and challenge question to keep your account secure.' },
  { id: 'tobacco', title: 'Tobacco preferences', text: 'Select your favorite style.' },
];

/** An element with a class and optional text. */
function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/**
 * The authored rows as { key: [cells] }, a key repeating (avatar) collecting every row.
 * @param {Element} block
 * @returns {Object<string, Element[][]>}
 */
function readRows(block) {
  const rows = {};
  [...block.children].forEach((row) => {
    const cells = [...row.children];
    const key = (cells.shift()?.textContent || '').trim().toLowerCase();
    if (key) (rows[key] ||= []).push(cells);
  });
  return rows;
}

const cellText = (rows, key) => rows[key]?.[0]?.[0]?.textContent.trim() || '';

/** The AEM asset path of an authored avatar row (text, or the link the author wrote). */
function assetPath(cell) {
  const raw = cell.querySelector('a')?.getAttribute('href') || cell.textContent.trim();
  try {
    // the path as AEM knows it (spaces, not %20); the images below encode it again
    return decodeURIComponent(new URL(raw, ASSET_HOST).pathname);
  } catch (e) {
    return '';
  }
}

/** The address of an AEM asset (or of its thumbnail) for an <img>. */
const assetUrl = (path, suffix = '') => encodeURI(`${ASSET_HOST}${path}${suffix}`);

/** What the middleware refused with, in the visitor's words. */
function failureText(data, fallback) {
  return (data && typeof data.message === 'string' && data.message) || fallback;
}

// ---- the passcode check -------------------------------------------------------------------

/**
 * The passcode dialog. It cannot be dismissed: the page stays hidden behind it until the
 * passcode is accepted.
 * @param {{contact: string, test: boolean}} options
 * @returns {Promise<string>} The profile token the passcode check returns ('' when it sends none)
 */
function askPasscode({ contact, test }) {
  return new Promise((resolve) => {
    const dialog = make('dialog', `${NAV}-gate`);
    dialog.setAttribute('aria-labelledby', `${NAV}-gate-title`);
    // there is no way past the check except the passcode
    dialog.addEventListener('cancel', (event) => event.preventDefault());

    const form = make('form', `${NAV}-gate-form`);
    form.noValidate = true;
    const title = make('h2', `${NAV}-gate-title`, TEXT.gate.title);
    title.id = `${NAV}-gate-title`;
    const intro = make('p', `${NAV}-gate-intro`, TEXT.gate.intro);
    const who = make('p', `${NAV}-gate-contact`, contact);

    const field = make('div', `${NAV}-gate-field`);
    const label = make('label', `${NAV}-gate-label`, TEXT.gate.label);
    label.htmlFor = `${NAV}-gate-input`;
    const required = make('span', `${NAV}-gate-required`, TEXT.gate.required);
    const input = make('input', `${NAV}-gate-input`);
    input.id = `${NAV}-gate-input`;
    input.type = 'text';
    input.autocomplete = 'one-time-code';
    input.autocapitalize = 'characters';
    input.spellcheck = false;
    input.required = true;
    field.append(label, required, input);

    const code = make('div', `${NAV}-gate-test`);
    code.hidden = true;
    const codeLabel = make('span', `${NAV}-gate-test-label`, TEXT.gate.test);
    const codeValue = make('span', `${NAV}-gate-test-code`);
    code.append(codeLabel, codeValue);

    const status = make('p', `${NAV}-gate-status`);
    status.setAttribute('role', 'alert');
    status.hidden = true;
    const submit = make('button', `${NAV}-gate-submit`, TEXT.gate.submit);
    submit.type = 'submit';
    submit.disabled = true;
    const resend = make('button', `${NAV}-gate-resend`, TEXT.gate.resend);
    resend.type = 'button';
    const note = make('p', `${NAV}-gate-note`, TEXT.gate.note);

    form.append(title, intro, who, field, code, status, submit, note, resend);
    dialog.append(form);

    const say = (message, isError = true) => {
      status.textContent = message;
      status.classList.toggle(`${NAV}-gate-status-ok`, !isError);
      status.hidden = !message;
    };
    // stage only: the middleware shows the code instead of sending it
    const showTestCode = async () => {
      if (!test) return;
      try {
        const { data } = await mfaTestCode();
        if (typeof data === 'string' && data) {
          codeValue.textContent = data;
          code.hidden = false;
        }
      } catch (e) {
        code.hidden = true;
      }
    };

    input.addEventListener('input', () => {
      input.value = input.value.toUpperCase().replace(/\s+/g, '');
      input.removeAttribute('aria-invalid');
      submit.disabled = input.value === '';
    });

    resend.addEventListener('click', async () => {
      resend.disabled = true;
      say('');
      try {
        const { data } = await mfaResend();
        if (data?.success) {
          say(TEXT.gate.resent, false);
          await showTestCode();
        } else {
          say(failureText(data, TEXT.gate.sendFailed));
        }
      } catch (e) {
        say(TEXT.gate.sendFailed);
      }
      resend.disabled = false;
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!input.value) return;
      submit.disabled = true;
      say('');
      try {
        const { data } = await mfaVerify(input.value);
        if (data?.success) {
          dialog.close();
          dialog.remove();
          resolve(data.additionalData?.profileToken || '');
          return;
        }
        input.setAttribute('aria-invalid', 'true');
        say(failureText(data, TEXT.gate.invalid));
      } catch (e) {
        say(TEXT.gate.failed);
      }
      submit.disabled = input.value === '';
    });

    document.body.append(dialog);
    dialog.showModal();
    input.focus();
    showTestCode();
  });
}

/**
 * Runs the passcode check when it is on: sends the passcode, then waits for the right one.
 * @returns {Promise<{token: string}>} The profile token ('' when the check is off)
 */
async function passcodeCheck() {
  const { data: state } = await mfaStatus();
  // the check is on unless the middleware says it is off
  if (!state || String(state.enabled).toLowerCase() === 'false') return { token: '' };
  const { data: started } = await mfaStart();
  if (!started?.success) throw new Error(failureText(started, TEXT.gate.sendFailed));
  const token = await askPasscode({
    contact: started.additionalData?.mfaContact || '',
    test: Boolean(state.test),
  });
  return { token };
}

// ---- the panes ----------------------------------------------------------------------------

/** A label / value list. */
function details(pairs) {
  const list = make('dl', `${NAV}-details`);
  pairs.forEach(([label, value]) => {
    list.append(make('dt', '', label), make('dd', '', value || TEXT.empty));
  });
  return list;
}

const address = (p) => [p.address, p.apt, [p.city, p.state].filter(Boolean).join(', '), p.zip]
  .filter(Boolean).join(' ');

/** Profile image: the gallery, the chosen picture large, and the Update button. */
function avatarPane(profile, avatars) {
  const pane = make('div', `${NAV}-avatar`);
  const current = profile.avatarPath || avatars[0] || '';
  let chosen = current;

  const preview = make('div', `${NAV}-avatar-preview`);
  const big = make('img');
  big.alt = '';
  big.width = 200;
  big.height = 200;
  const help = make('p', `${NAV}-avatar-help`, TEXT.avatar.help);
  preview.append(big, help);

  const grid = make('div', `${NAV}-avatar-grid`);
  grid.setAttribute('role', 'radiogroup');
  grid.setAttribute('aria-label', TEXT.avatar.label);
  const buttons = avatars.map((path, i) => {
    const button = make('button', `${NAV}-avatar-option`);
    button.type = 'button';
    button.setAttribute('role', 'radio');
    const img = make('img');
    img.src = assetUrl(path, '.thumb.png');
    img.alt = `${TEXT.avatar.label} ${i + 1}`;
    img.loading = 'lazy';
    img.width = 100;
    img.height = 100;
    button.append(img);
    grid.append(button);
    return { button, path };
  });

  const update = make('button', `${NAV}-avatar-update`, TEXT.avatar.update);
  update.type = 'button';
  const status = make('p', `${NAV}-avatar-status`);
  status.setAttribute('role', 'status');

  const show = () => {
    if (chosen) big.src = assetUrl(chosen);
    buttons.forEach(({ button, path }) => {
      button.setAttribute('aria-checked', String(path === chosen));
    });
    update.disabled = !chosen || chosen === current;
  };
  buttons.forEach(({ button, path }) => button.addEventListener('click', () => {
    chosen = path;
    status.textContent = '';
    show();
  }));

  update.addEventListener('click', async () => {
    update.disabled = true;
    try {
      const { status: code } = await setAvatar(chosen);
      if (code >= 400) throw new Error(`HTTP ${code}`);
      profile.avatarPath = chosen;
      status.textContent = TEXT.avatar.saved;
      pane.dispatchEvent(new CustomEvent('profile:avatar', { bubbles: true, detail: chosen }));
    } catch (e) {
      status.textContent = TEXT.avatar.failed;
      update.disabled = false;
    }
  });

  show();
  pane.append(preview, grid, update, status);
  return pane;
}

/** The pane of a section; the ones that load their own data do so when first opened. */
async function buildPane(id, { profile, avatars }) {
  if (id === 'image') return avatarPane(profile, avatars);
  if (id === 'contact') {
    return details([
      ['First name', profile.firstName],
      ['Last name', profile.lastName],
      ['Address', address(profile)],
      ['Phone', profile.phone],
    ]);
  }
  if (id === 'email') {
    const { data } = await getCommunicationPrefs();
    return details([
      ['Email', profile.email],
      ['Email updates', data?.email ? TEXT.yes : TEXT.no],
    ]);
  }
  if (id === 'texts') {
    const { data } = await getTextSubscription();
    return details([
      ['Phone', profile.phone],
      ['Text updates', data === true ? TEXT.yes : TEXT.no],
    ]);
  }
  if (id === 'tobacco') {
    const { data } = await getTobaccoPreferences();
    const products = (data?.TobaccoProducts || []).map((item) => item?.name || item?.productName
      || (typeof item === 'string' ? item : '')).filter(Boolean);
    return details([['Favorite styles', products.join(', ')]]);
  }
  // security: the password itself is never shown
  return details([['Password', '••••••••']]);
}

/** The page: header, the list of sections and the pane of the open one. */
function buildPage(block, rows, context) {
  const { profile } = context;
  const page = make('div', `${NAV}-page`);

  const top = make('div', `${NAV}-top`);
  const picture = make('img', `${NAV}-picture`);
  picture.alt = '';
  picture.width = 80;
  picture.height = 80;
  const setPicture = () => {
    if (profile.avatarPath) picture.src = assetUrl(profile.avatarPath);
  };
  setPicture();
  const hello = make('div', `${NAV}-hello`);
  const greeting = make('p', `${NAV}-greeting`, `${cellText(rows, 'greeting') || TEXT.greeting} ${profile.firstName || ''}`.trim());
  const logout = make('a', `${NAV}-logout`, TEXT.logout);
  logout.href = rows.logout?.[0]?.[0]?.querySelector('a')?.getAttribute('href') || '/logout';
  hello.append(greeting, logout);
  top.append(picture, hello);
  block.addEventListener('profile:avatar', setPicture);

  const list = make('ul', `${NAV}-sections`);
  const pane = make('div', `${NAV}-pane`);
  pane.setAttribute('role', 'region');
  pane.setAttribute('aria-live', 'polite');

  const buttons = SECTIONS.map((section) => {
    const item = make('li', `${NAV}-section`);
    const button = make('button', `${NAV}-section-button`);
    button.type = 'button';
    const title = make('span', `${NAV}-section-title`, section.title);
    button.append(title, make('span', `${NAV}-section-text`, section.text));
    item.append(button);
    list.append(item);
    return { button, section };
  });

  let opened = '';
  const open = async (section) => {
    if (opened === section.id) return;
    opened = section.id;
    buttons.forEach((entry) => entry.button.setAttribute('aria-expanded', String(entry.section === section)));
    pane.setAttribute('aria-label', section.title);
    pane.replaceChildren(make('p', `${NAV}-pane-loading`, TEXT.loading));
    try {
      const content = await buildPane(section.id, context);
      // another section may have been opened while this one loaded
      if (opened === section.id) pane.replaceChildren(content);
    } catch (e) {
      if (opened === section.id) pane.replaceChildren(make('p', `${NAV}-pane-error`, TEXT.failed));
    }
  };
  buttons.forEach(({ button, section }) => button.addEventListener('click', () => open(section)));

  const body = make('div', `${NAV}-body`);
  body.append(list, pane);
  page.append(top, body);
  open(SECTIONS[0]);
  return page;
}

/**
 * profile: the My Profile page. Behind the passcode dialog it shows the visitor's profile
 * picture, contact, email, text, security and tobacco sections.
 * Authored as key | value rows (all optional):
 *   heading | page title
 *   greeting | text before the first name
 *   logout | link to the logout page
 *   avatar | AEM asset path of a profile picture (one row per picture)
 * @param {Element} block
 */
export default async function decorate(block) {
  const rows = readRows(block);
  const avatars = (rows.avatar || []).map(([cell]) => assetPath(cell)).filter(Boolean);
  block.textContent = '';

  const heading = make('h1', `${NAV}-heading`, cellText(rows, 'heading') || TEXT.heading);
  const status = make('p', `${NAV}-loading`, TEXT.loading);
  status.setAttribute('role', 'status');
  block.append(heading, status);

  try {
    // the passcode check comes before anything of the profile is shown
    await passcodeCheck();
    const { status: code, data: profile } = await getProfile();
    if (code >= 400 || !profile || typeof profile !== 'object') throw new Error(`HTTP ${code}`);
    status.remove();
    block.append(buildPage(block, rows, { profile, avatars }));
  } catch (e) {
    status.textContent = TEXT.failed;
    status.setAttribute('role', 'alert');
  }
}
