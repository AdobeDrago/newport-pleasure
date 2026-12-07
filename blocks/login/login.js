import { addFloatingLabel, buildForm } from '../../scripts/form-fields.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ERROR_MESSAGE = 'Please enter a valid email address.';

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
 * Email validation: nothing is flagged until the field has been left once,
 * then every change re-validates. An invalid email disables the LOGIN button.
 * @param {Element} field The email .login-field wrapper
 * @param {Element|null} cta The LOGIN button
 */
function addEmailValidation(field, cta) {
  const input = field.querySelector('input');
  const error = document.createElement('p');
  error.className = 'login-error';
  error.id = `${input.id}-error`;
  error.setAttribute('role', 'alert');
  error.textContent = ERROR_MESSAGE;
  error.hidden = true;
  field.append(error);
  input.setAttribute('aria-describedby', error.id);

  let touched = false;
  const validate = () => {
    const invalid = touched && !EMAIL_PATTERN.test(input.value.trim());
    field.classList.toggle('login-field-invalid', invalid);
    input.setAttribute('aria-invalid', String(invalid));
    error.hidden = !invalid;
    if (!invalid) field.classList.remove('login-field-flash');
    if (cta) cta.setAttribute('aria-disabled', String(invalid));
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

  // a disabled link must not navigate from the keyboard either
  cta?.addEventListener('click', (e) => {
    if (cta.getAttribute('aria-disabled') === 'true') e.preventDefault();
  });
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
  const email = form.querySelector('.login-field-email');
  if (email) addEmailValidation(email, form.querySelector('.login-cta a.button'));
}
