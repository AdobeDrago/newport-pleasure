import { addFloatingLabel, buildForm } from '../../scripts/form-fields.js';

// The brandsite middleware (stage) is called straight from the browser, no edge function.
// Endpoint: localStorage `containerEndpoint`, else page metadata `brandsite-api-endpoint`, else stage.
const SITE_KEY = 'newport';
const STAGE_ENDPOINT = 'https://api-stage.newport-pleasure.com';

function middlewareUrl(path) {
  let base = '';
  try {
    base = localStorage.getItem('containerEndpoint') || '';
  } catch (e) { /* storage can be blocked */ }
  base = base || document.head.querySelector('meta[name="brandsite-api-endpoint"]')?.content
    || STAGE_ENDPOINT;
  return new URL(`${base.replace(/\/+$/, '')}${path}`);
}

async function middlewarePost(path, params, body) {
  const url = middlewareUrl(path);
  Object.entries(params || {}).forEach(([k, v]) => url.searchParams.set(k, v));
  // credentials: the answer sets the session cookie, and the status call needs it
  const resp = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { 'site-key': SITE_KEY, 'x-aem-path': window.location.pathname },
    body,
  });
  let data = null;
  try {
    data = await resp.json();
  } catch (e) { /* not JSON: the caller treats it as a technical failure */ }
  return { status: resp.status, data };
}

/**
 * Signs in at the middleware. The credentials go as query parameters, which is what it takes.
 * Resolves to { status, data } (data is null when the answer was not JSON). A refused sign-in
 * is status 200 with `data.failed` and `data.code`. Rejects when the middleware is unreachable.
 */
function signIn(username, password) {
  return middlewarePost('/login/soa-login', { j_username: username, j_password: password });
}

/** Whether the visitor is logged in (the session cookie is HttpOnly). Rejects on a failure. */
async function isLoggedIn() {
  const { status, data } = await middlewarePost('/login/status/v2', null, new FormData());
  if (status === 401) return false;
  if (status !== 200) throw new Error(`HTTP ${status}`);
  return data?.status === 'LOGGED_IN';
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REMEMBER_COOKIE = 'remember-me';
const DPP_COOKIE = 'dppSession';
const ONE_YEAR = 31536000;
const SIGNED_IN_PAGE = '/secure';
const FORGOT_PASSWORD_PAGE = '/forgot-password.html';
const PHONE = '1-877-760-0778';
// the sign-in redirect keeps the page's own parameters, except these
const DROPPED_PARAMS = ['resource', 'j_reason', 'j_reason_code', 'regFlowToken'];

// Texts from the live site, except where marked as ours.
const TEXT = {
  email: 'Please enter a valid email address.',
  password: 'Please enter a password',
  generic: 'Something went wrong, please try again later.',
  mfa: 'Additional verification is required to sign in.', // ours
};

// What the middleware's failure `code` shows. `reset` adds the "Reset Password Now." link.
const FAILURES = {
  'non-existing-user': { paragraphs: ['Username does not exist.'] },
  'incorrect-credentials': { paragraphs: ['Username and password do not match.'] },
  'credentials-mismatch': {
    paragraphs: ['Username or password does not match our records. Please try again.'],
  },
  'validations-failed': { paragraphs: ['Please fill out all the required fields.'] },
  'webaccess-softlocked': {
    paragraphs: ['Too many failed password attempts. '],
    reset: true,
  },
  'webaccess-hardlocked': {
    paragraphs: [
      'YOUR ACCOUNT HAS BEEN LOCKED.',
      `Please call us for assistance. Please call ${PHONE}. We have agents available to talk with `
      + 'you Monday through Friday, 8:00 am to 10:00 pm Eastern time, and Saturdays from 10:00 am '
      + 'to 8:00 pm Eastern time.',
    ],
  },
};

/**
 * The message for a failed sign-in. Unknown codes get the generic text.
 * @param {string} [code] The `code` of the middleware's answer
 * @returns {{paragraphs: string[], reset?: boolean}}
 */
export function describeFailure(code) {
  return FAILURES[code] || { paragraphs: [TEXT.generic] };
}

/**
 * Where to go after a sign-in: the `resource` parameter (the page the visitor was after), else
 * the signed-in homepage. The middleware's own `redirectTo` is not used: it names pages of the
 * live site. The page's own parameters are kept, except the sign-in ones. Only pages of this site
 * are allowed.
 * @param {string} target
 * @param {{search: string, origin: string}} location
 * @returns {string} Path, query and hash
 */
export function redirectUrl(target, location) {
  let url;
  try {
    url = new URL(target, location.origin);
  } catch (e) {
    url = null;
  }
  if (!url || url.origin !== location.origin) url = new URL(SIGNED_IN_PAGE, location.origin);
  // the live site's pages end in .html, the pages here do not
  url.pathname = url.pathname.replace(/\.html$/, '');
  new URLSearchParams(location.search).forEach((value, name) => url.searchParams.set(name, value));
  DROPPED_PARAMS.forEach((name) => url.searchParams.delete(name));
  url.searchParams.sort();
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Turns the answer of the sign-in call into what the page does next.
 * @param {{status: number, data: Object|null}} result
 * @param {{search: string, origin: string}} location
 * @returns {{type: 'error'|'mfa'|'success', dppStarted: boolean, code?: string, url?: string,
 *   mfaContact?: string, mfaExample?: string}}
 */
export function loginOutcome({ status, data }, location) {
  if (status !== 200 || !data || typeof data !== 'object') return { type: 'error', dppStarted: false };
  const dppStarted = data.startedDppSession === true;
  if (data.failed) return { type: 'error', code: data.code, dppStarted };
  if (data.mfa) {
    return {
      type: 'mfa', mfaContact: data.mfaContact, mfaExample: data.mfaExample, dppStarted,
    };
  }
  const target = new URLSearchParams(location.search).get('resource') || SIGNED_IN_PAGE;
  return { type: 'success', url: redirectUrl(target, location), dppStarted };
}

function readCookie(name) {
  const pair = document.cookie.split('; ').find((entry) => entry.startsWith(`${name}=`));
  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : '';
}

function writeCookie(name, value, maxAge) {
  document.cookie = `${name}=${encodeURIComponent(value)}; max-age=${maxAge}; path=/; samesite=lax`;
}

/**
 * Restarts the field's fade-in animation (CSS keyframes) even if it is already running.
 * @param {Element} field The .login-field wrapper
 */
function flash(field) {
  field.classList.remove('login-field-flash');
  // reading offsetWidth forces a reflow so the animation restarts
  // eslint-disable-next-line no-unused-expressions
  field.offsetWidth;
  field.classList.add('login-field-flash');
}

/**
 * Adds the hidden message under a field and ties it to the input.
 * @param {Element} field The .login-field wrapper
 * @param {HTMLInputElement} input
 * @param {string} message
 * @returns {Element} The message element
 */
function addFieldError(field, input, message) {
  const error = document.createElement('p');
  error.className = 'login-error';
  error.id = `${input.id}-error`;
  error.setAttribute('role', 'alert');
  error.textContent = message;
  error.hidden = true;
  field.append(error);
  input.setAttribute('aria-describedby', error.id);
  return error;
}

/**
 * Field validation: nothing is flagged until the field has been left once, then every change
 * re-validates. The message sits under the field and the border turns red.
 * @param {Element} field The .login-field wrapper
 * @param {string} message
 * @param {(value: string) => boolean} isInvalid
 * @param {(invalid: boolean) => void} [onChange] Called after every validation
 * @returns {() => boolean} Checks the field now (also if it was never left); true when invalid
 */
function addValidation(field, message, isInvalid, onChange) {
  const input = field.querySelector('input');
  const error = addFieldError(field, input, message);

  let touched = false;
  const validate = () => {
    const invalid = touched && isInvalid(input.value);
    field.classList.toggle('login-field-invalid', invalid);
    input.setAttribute('aria-invalid', String(invalid));
    error.hidden = !invalid;
    if (!invalid) field.classList.remove('login-field-flash');
    if (onChange) onChange(invalid);
    return invalid;
  };

  input.addEventListener('blur', () => {
    touched = true;
    if (validate()) flash(field);
  });
  input.addEventListener('focus', () => {
    if (field.classList.contains('login-field-invalid')) flash(field);
  });
  input.addEventListener('input', validate);

  return () => {
    touched = true;
    return validate();
  };
}

/**
 * Remember me: the email is kept in a cookie for a year while the box is checked, and fills the
 * field on the next visit.
 * @param {Element} form
 * @param {HTMLInputElement|null} email The email input
 */
function addRememberMe(form, email) {
  const checkbox = form.querySelector('.login-field-checkbox input');
  if (!checkbox || !email) return;
  const saved = readCookie(REMEMBER_COOKIE);
  if (saved) {
    checkbox.checked = true;
    email.value = saved;
  }
  checkbox.addEventListener('change', () => {
    if (checkbox.checked) writeCookie(REMEMBER_COOKIE, email.value, ONE_YEAR);
    else writeCookie(REMEMBER_COOKIE, '', 0);
  });
  email.addEventListener('change', () => {
    if (readCookie(REMEMBER_COOKIE) !== '') writeCookie(REMEMBER_COOKIE, email.value, ONE_YEAR);
  });
}

/**
 * The box above the fields for what went wrong with the sign-in.
 * @param {Element} form
 * @returns {Element}
 */
function addAlert(form) {
  const alert = document.createElement('p');
  alert.className = 'login-alert';
  alert.setAttribute('role', 'alert');
  alert.hidden = true;
  form.prepend(alert);
  return alert;
}

function showFailure(alert, code, resetUrl) {
  const { paragraphs, reset } = describeFailure(code);
  const nodes = [];
  paragraphs.forEach((text, i) => {
    if (i > 0) nodes.push(document.createElement('br'), document.createElement('br'));
    nodes.push(text);
  });
  if (reset) {
    const link = document.createElement('a');
    link.href = resetUrl;
    link.textContent = 'Reset Password Now.';
    nodes.push(link);
  }
  alert.replaceChildren(...nodes);
  alert.hidden = false;
}

/**
 * login: sign-in panel. Heading, intro text and links stay as authored;
 * the bulleted field labels become inputs and the last link the LOGIN button.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const cell = block.querySelector(':scope > div > div');
  if (!cell) return;
  cell.classList.add('login-content');
  const form = buildForm(cell, 'login', 'primary');
  if (!form) return;

  form.querySelectorAll('.login-field:not(.login-field-checkbox)').forEach((field) => addFloatingLabel(field, 'login'));
  const emailField = form.querySelector('.login-field-email');
  const passwordField = form.querySelector('.login-field-password');
  const cta = form.querySelector('.login-cta a.button');
  const checks = [];
  if (emailField) {
    // an invalid email disables the LOGIN button
    checks.push(addValidation(
      emailField,
      TEXT.email,
      (value) => !EMAIL_PATTERN.test(value.trim()),
      (invalid) => cta?.setAttribute('aria-disabled', String(invalid)),
    ));
  }
  if (passwordField) checks.push(addValidation(passwordField, TEXT.password, (value) => value === ''));

  const email = emailField?.querySelector('input');
  const password = passwordField?.querySelector('input');
  if (!email || !password || !cta) return;
  addRememberMe(form, email);

  const alert = addAlert(form);
  const forgot = cell.querySelector('a[href*="forgot-password"]');
  const resetUrl = forgot ? forgot.getAttribute('href') : FORGOT_PASSWORD_PAGE;
  const params = new URLSearchParams(window.location.search);

  // the page may be opened with the username, or with the reason an earlier sign-in failed
  if (params.get('userName')) email.value = params.get('userName');
  if ((params.get('j_reason') || params.get('j_reason_code'))
    && params.get('j_reason') !== 'session_timed_out') {
    showFailure(alert, params.get('j_reason_code'), resetUrl);
  }

  // a visitor who is already logged in has no use for this page; if the status cannot be found
  // out, the form stays
  isLoggedIn().then((loggedIn) => {
    if (loggedIn) {
      window.location.replace(redirectUrl(params.get('resource') || SIGNED_IN_PAGE, window.location));
    }
  }).catch(() => {});

  // the LOGIN link acts as the submit button
  cta.setAttribute('role', 'button');
  let busy = false;
  const submit = async () => {
    if (busy || cta.getAttribute('aria-disabled') === 'true') return;
    // every field is checked, so every problem shows at once
    const invalid = checks.map((check) => check()).some(Boolean);
    if (invalid) {
      form.querySelector('[aria-invalid="true"]').focus();
      return;
    }
    busy = true;
    cta.setAttribute('aria-busy', 'true');
    cta.setAttribute('aria-disabled', 'true');
    alert.hidden = true;
    writeCookie(DPP_COOKIE, '', 0);

    let outcome;
    try {
      outcome = loginOutcome(await signIn(email.value, password.value), window.location);
    } catch (e) {
      outcome = { type: 'error', dppStarted: false };
    }

    if (outcome.dppStarted) writeCookie(DPP_COOKIE, 'Y', ONE_YEAR);
    if (outcome.type === 'success') {
      window.location.assign(outcome.url);
      return;
    }
    busy = false;
    cta.removeAttribute('aria-busy');
    cta.setAttribute('aria-disabled', 'false');
    password.value = '';
    if (outcome.type === 'mfa') {
      // the verification code screens are a later step: the page is told, nothing is stored
      block.dispatchEvent(new CustomEvent('login:mfa', {
        bubbles: true,
        detail: { mfaContact: outcome.mfaContact, mfaExample: outcome.mfaExample },
      }));
      alert.textContent = TEXT.mfa;
      alert.hidden = false;
      return;
    }
    showFailure(alert, outcome.code, resetUrl);
    password.focus();
  };

  cta.addEventListener('click', (e) => {
    // also stops the link from navigating when it is disabled
    e.preventDefault();
    submit();
  });
  cta.addEventListener('keydown', (e) => {
    if (e.key === ' ') {
      e.preventDefault();
      submit();
    }
  });
  // a form without a submit button does not submit on Enter by itself
  [email, password].forEach((input) => input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  }));
}
