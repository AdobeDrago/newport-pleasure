function toClassName(name) {
  return typeof name === 'string'
    ? name.toLowerCase().replace(/[^0-9a-z]/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
    : '';
}

function toCamelCase(name) {
  return toClassName(name).replace(/-([a-z])/g, (g) => g[1].toUpperCase());
}

/**
 * section-metadata: applies authored section settings to the parent section.
 * "Style" values become section classes; other keys become data attributes.
 * The block (and its wrapper) is removed afterwards.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const section = block.closest('.section');
  if (section) {
    [...block.children].forEach((row) => {
      const [keyCell, valueCell] = row.children;
      if (!keyCell || !valueCell) return;
      const key = toClassName(keyCell.textContent.trim());
      const value = valueCell.textContent.trim();
      if (!key || !value) return;
      if (key === 'style') {
        value.split(',').map((v) => toClassName(v.trim())).filter(Boolean)
          .forEach((cls) => section.classList.add(cls));
      } else {
        section.dataset[toCamelCase(key)] = value;
      }
    });
  }
  const wrapper = block.parentElement;
  if (wrapper && wrapper.classList.contains('section-metadata-wrapper')) wrapper.remove();
  else block.remove();
}
