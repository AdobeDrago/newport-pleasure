/**
 * subnav: full-width tab bar linking the pages of a section (e.g. Rewards: Home, Earn, Catalog).
 * Each authored row holds one link; the tab for the current page is marked active.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const strip = (path) => path.replace(/\.html$/, '').replace(/\/$/, '');
  const current = strip(window.location.pathname);

  const list = document.createElement('ul');
  [...block.querySelectorAll('a[href]')].forEach((a) => {
    const li = document.createElement('li');
    a.title = a.title || a.textContent.trim();
    if (strip(new URL(a.href, window.location).pathname) === current) {
      li.classList.add('active');
      a.setAttribute('aria-current', 'page');
    }
    li.append(a);
    list.append(li);
  });

  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Rewards');
  nav.append(list);
  block.replaceChildren(nav);
}
