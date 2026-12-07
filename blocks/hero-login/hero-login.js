/**
 * hero-login: background photo row + content row (brand wordmark).
 * The background picture is lifted out of the block flow so it can
 * cover the whole section, letting following blocks sit on top of it.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const rows = [...block.children];
  if (!rows.length) return;

  // A row holding nothing but a picture is the background, when another row follows.
  const isPictureOnly = (row) => {
    const pic = row.querySelector('picture');
    return pic && row.textContent.trim() === '';
  };

  let bgRow = null;
  if (rows.length > 1 && isPictureOnly(rows[0])) [bgRow] = rows;

  if (bgRow) {
    const pic = bgRow.querySelector('picture');
    pic.classList.add('hero-login-bg');
    const img = pic.querySelector('img');
    if (img) {
      img.alt = img.alt || '';
      img.loading = 'eager';
      img.fetchPriority = 'high';
    }
    block.prepend(pic);
    bgRow.remove();
    block.classList.add('hero-login-has-bg');
    const section = block.closest('.section');
    if (section) section.classList.add('hero-login-section');
  }

  [...block.children].forEach((row) => {
    if (row.classList.contains('hero-login-bg')) return;
    row.classList.add('hero-login-content');
  });
}
