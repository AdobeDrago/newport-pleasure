import { buildForm } from '../../scripts/form-fields.js';

/**
 * registration-wizard: email registration teaser ("Unlock More").
 * The bulleted field labels become inputs, the button link the REGISTER button,
 * and any text after the button is the legal notice.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const cell = block.querySelector(':scope > div > div');
  if (!cell) return;
  cell.classList.add('registration-wizard-content');
  const form = buildForm(cell, 'registration-wizard', 'secondary');

  if (form) {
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
  }
}
