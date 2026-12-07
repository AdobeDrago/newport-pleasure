import { buildForm } from '../../scripts/form-fields.js';

/**
 * login: sign-in panel. Heading, intro text and links stay as authored;
 * the bulleted field labels become inputs and the last link the LOGIN button.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const cell = block.querySelector(':scope > div > div');
  if (!cell) return;
  cell.classList.add('login-content');
  buildForm(cell, 'login', 'primary');
}
