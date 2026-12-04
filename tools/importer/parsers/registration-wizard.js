/* eslint-disable */
/* global WebImporter */

/**
 * Parser for the registration-wizard block (Unlock More column of the logged-out homepage).
 * Source: .cmp-login__register on https://www.newport-pleasure.com/
 * One cell: heading, intro text, a bulleted list of field labels, the Register link
 * and the 21+ legal notice.
 */

function text(el) {
  return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
}

function make(document, tag, content) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  return node;
}

function paragraphs(document, scope, cell) {
  if (!scope) return;
  const paras = scope.querySelectorAll('p');
  (paras.length ? [...paras] : [scope]).forEach((p) => {
    const t = text(p);
    if (t) cell.push(make(document, 'p', t));
  });
}

export default function parse(element, { document }) {
  const cell = [];

  const heading = text(element.querySelector('.cmp-login__login-heading, h1, h2, h3'));
  if (heading) cell.push(make(document, 'h2', heading));

  paragraphs(document, element.querySelector('.cmp-login__register-text'), cell);

  const labels = [...element.querySelectorAll('form label')].map(text).filter(Boolean);
  if (labels.length) {
    const ul = document.createElement('ul');
    labels.forEach((l) => ul.append(make(document, 'li', l)));
    cell.push(ul);
  }

  // The register <a> wraps a <button> (invalid nesting); read the label from the button text.
  const regA = element.querySelector('a.cmp-login__register-link, a[href*="registration"]');
  const regLabel = text(element.querySelector('.cmp-button__text')) || text(regA) || 'Register';
  if (regA || element.querySelector('form')) {
    const p = document.createElement('p');
    const a = document.createElement('a');
    a.href = (regA && regA.getAttribute('href')) || '/registration.html';
    a.textContent = regLabel;
    p.append(a);
    cell.push(p);
  }

  paragraphs(document, element.querySelector('.cmp-login__register-legalNotice'), cell);

  if (!cell.length) {
    element.remove();
    return;
  }

  const block = WebImporter.Blocks.createBlock(document, { name: 'registration-wizard', cells: [[cell]] });
  element.replaceWith(block);
}
