import { addFloatingLabel, buildForm } from '../../scripts/form-fields.js';
import renderWizard from './wizard.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INVALID_EMAIL = 'Please enter a valid email address.';

/**
 * Wires the REGISTER button: it checks the email format, then goes to the registration page with
 * ?email= so the flow there starts with the address already filled in.
 */
function wireRegister(form, target) {
  const input = form.querySelector('input[type="email"]');
  const cta = form.querySelector('a.button');
  const error = document.createElement('p');
  error.className = 'registration-wizard-error';
  error.hidden = true;
  error.setAttribute('role', 'alert');
  if (input) input.closest('.registration-wizard-field').append(error);

  const showError = (message) => {
    error.textContent = message;
    error.hidden = !message;
    if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
  };

  const register = (e) => {
    e.preventDefault();
    const email = input ? input.value.trim() : '';
    if (email && !EMAIL_RE.test(email)) {
      showError(INVALID_EMAIL);
      input.focus();
      return;
    }
    showError('');

    const url = new URL(target);
    if (email) url.searchParams.set('email', email);
    window.location.assign(url);
  };

  // REGISTER is grey until the email looks valid, then turns orange (as on the live site)
  const syncCta = () => {
    const ready = !input || EMAIL_RE.test(input.value.trim());
    cta.classList.toggle('primary', ready);
    cta.classList.toggle('secondary', !ready);
  };
  syncCta();
  if (input) input.addEventListener('input', syncCta);

  cta.addEventListener('click', register);
  form.addEventListener('submit', register);
}

/**
 * registration-wizard has two uses, picked by what the author put in the block:
 * - with field labels and/or a button link: the email registration teaser ("Unlock More").
 *   The bulleted field labels become inputs, the button link the REGISTER button, and any text
 *   after the button is the legal notice. REGISTER goes to the link target with ?email=.
 * - empty: the whole registration flow, prefilled from ?email=. Nothing needs authoring.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const cell = block.querySelector(':scope > div > div');
  const form = cell ? buildForm(cell, 'registration-wizard', 'secondary') : null;

  if (!form) {
    const email = new URLSearchParams(window.location.search).get('email') || '';
    renderWizard(block, email);
    return;
  }

  cell.classList.add('registration-wizard-content');
  form.querySelectorAll('.registration-wizard-field').forEach((field) => {
    addFloatingLabel(field, 'registration-wizard');
  });
  let next = form.nextElementSibling;
  if (next) {
    const legal = document.createElement('div');
    legal.className = 'registration-wizard-legal';
    form.after(legal);
    while (next) {
      const current = next;
      next = next.nextElementSibling;
      legal.append(current);
    }
  }

  const cta = form.querySelector('a.button');
  if (cta) wireRegister(form, new URL(cta.href, window.location.href));
}
