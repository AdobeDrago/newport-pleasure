/*
 * Shared helpers for the login and registration-wizard blocks.
 * Authors list field labels as a bulleted list and the submit button as a link
 * in its own paragraph; these helpers turn that into (non-submitting) form UI.
 */

let fieldCount = 0;

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'field';
}

/**
 * Builds a form control from an authored field label.
 * "remember" -> checkbox, "password" -> password input, anything else -> email input.
 * @param {string} label The authored label
 * @param {string} prefix Class prefix (block name)
 * @returns {Element}
 */
export function buildField(label, prefix) {
  fieldCount += 1;
  const id = `${prefix}-field-${fieldCount}`;
  const lower = label.toLowerCase();
  const field = document.createElement('div');
  field.className = `${prefix}-field`;

  if (lower.includes('remember')) {
    field.classList.add(`${prefix}-field-checkbox`);
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = id;
    input.name = slug(label);
    const lbl = document.createElement('label');
    lbl.htmlFor = id;
    lbl.textContent = label;
    field.append(input, lbl);
    return field;
  }

  const input = document.createElement('input');
  input.id = id;
  input.name = slug(label);
  input.placeholder = label;
  input.setAttribute('aria-label', label);
  if (lower.includes('password')) {
    field.classList.add(`${prefix}-field-password`);
    input.type = 'password';
    input.autocomplete = 'current-password';
  } else {
    field.classList.add(`${prefix}-field-email`);
    input.type = 'email';
    input.autocomplete = 'email';
  }
  field.append(input);
  return field;
}

/**
 * Finds the CTA: the last paragraph whose only content is a link.
 * @param {Element} cell
 * @returns {{p: Element, a: Element}|null}
 */
export function findCta(cell) {
  const links = [...cell.querySelectorAll('a[href]')].reverse();
  const a = links.find((link) => {
    const p = link.closest('p');
    return p && cell.contains(p) && !link.querySelector('img')
      && p.textContent.trim() === link.textContent.trim();
  });
  if (!a) return null;
  return { p: a.closest('p'), a };
}

/**
 * Turns the cell's first list into form fields and its CTA link into a button,
 * wrapped in a form that never submits.
 * @param {Element} cell The block cell
 * @param {string} prefix Class prefix (block name)
 * @param {string} buttonStyle 'primary' | 'secondary'
 * @returns {Element|null} The form, or null when the cell has no list and no CTA
 */
export function buildForm(cell, prefix, buttonStyle) {
  const list = [...cell.children].find((el) => el.tagName === 'UL' || el.tagName === 'OL');
  const cta = findCta(cell);
  if (!list && !cta) return null;

  const form = document.createElement('form');
  form.className = `${prefix}-form`;
  form.noValidate = true;
  form.addEventListener('submit', (e) => e.preventDefault());

  if (list) {
    list.before(form);
    const fields = document.createElement('div');
    fields.className = `${prefix}-fields`;
    [...list.querySelectorAll(':scope > li')].forEach((li) => {
      const label = li.textContent.trim();
      if (label) fields.append(buildField(label, prefix));
    });
    form.append(fields);
    list.remove();
  } else {
    cta.p.before(form);
  }

  if (cta) {
    const { p, a } = cta;
    a.className = `button ${buttonStyle}`;
    a.title = a.title || a.textContent.trim();
    p.replaceChildren(a);
    p.className = `button-wrapper ${prefix}-cta`;
    form.append(p);
  }
  return form;
}

/**
 * Floating label for a text input: the authored label text moves from inside the field
 * to the top border (CSS, driven by :focus and :placeholder-shown).
 * @param {Element} field The `<prefix>-field` wrapper
 * @param {string} prefix Class prefix (block name)
 */
export function addFloatingLabel(field, prefix) {
  const input = field.querySelector('input');
  const label = document.createElement('label');
  label.className = `${prefix}-label`;
  label.htmlFor = input.id;
  label.textContent = input.placeholder;
  // a single space keeps :placeholder-shown working while the label does the "placeholder" job
  input.placeholder = ' ';
  input.removeAttribute('aria-label');
  input.after(label);
}
