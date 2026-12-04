/* eslint-disable */
/* global WebImporter */

/**
 * Parser for the login block (Sign in column of the logged-out homepage).
 * Source: .cmp-login__login on https://www.newport-pleasure.com/
 * One cell: heading, description, "Forgot Your Username or Password?" links,
 * a bulleted list of field labels and the LOGIN link.
 * The source's "Not Registered?" link is hidden at every breakpoint, so it is left out.
 */

const ORIGIN = 'https://www.newport-pleasure.com';

function text(el) {
  return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
}

function make(document, tag, content) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  return node;
}

function link(document, href, label) {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = label;
  return a;
}

export default function parse(element, { document }) {
  const cell = [];

  const heading = text(element.querySelector('.cmp-login__login-heading, h1, h2, h3'));
  if (heading) cell.push(make(document, 'h2', heading));

  const desc = text(element.querySelector('.cmp-login__login-description'));
  if (desc) cell.push(make(document, 'p', desc));

  const forget = element.querySelector('.cmp-login__login-forgetCred');
  if (forget) {
    const userA = forget.querySelector('a[href*="forgot-username"]');
    const passA = forget.querySelector('a[href*="forgot-password"]');
    if (userA || passA) {
      const p = document.createElement('p');
      p.append('Forgot Your ');
      if (userA) p.append(link(document, userA.getAttribute('href'), text(userA) || 'Username'));
      if (userA && passA) p.append(' or ');
      if (passA) p.append(link(document, passA.getAttribute('href'), text(passA) || 'Password'));
      p.append('?');
      cell.push(p);
    }
  }

  const labels = [...element.querySelectorAll('form label')].map(text).filter(Boolean);
  if (labels.length) {
    const ul = document.createElement('ul');
    labels.forEach((l) => ul.append(make(document, 'li', l)));
    cell.push(ul);
  }

  const btn = element.querySelector('form .cmp-button__text, form button');
  if (btn || element.querySelector('form')) {
    const p = document.createElement('p');
    p.append(link(document, `${ORIGIN}/`, text(btn) || 'LOGIN'));
    cell.push(p);
  }

  if (!cell.length) {
    element.remove();
    return;
  }

  const block = WebImporter.Blocks.createBlock(document, { name: 'login', cells: [[cell]] });
  element.replaceWith(block);
}
