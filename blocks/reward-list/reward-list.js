/**
 * Builds the "Starting at 550 PTS" line, splitting the number out so it can be sized separately.
 * Falls back to the plain authored text when it does not follow that pattern.
 * @param {string} text The authored points text
 * @returns {Element} The points paragraph
 */
function buildPoints(text) {
  const p = document.createElement('p');
  p.className = 'reward-list-points';
  const match = text.match(/^(starting at)?\s*([\d,]+)\s*(pts|points)?$/i);
  if (!match) {
    p.textContent = text;
    return p;
  }
  [['reward-list-label', match[1]], ['reward-list-amount', match[2]], ['reward-list-unit', match[3]]]
    .forEach(([cls, value]) => {
      if (!value) return;
      const span = document.createElement('span');
      span.className = cls;
      span.textContent = value;
      p.append(span);
    });
  return p;
}

/**
 * Builds one reward from an authored row.
 * Cells: image (usually wrapped in the reward link) | name | points ("Starting at 550 PTS").
 * @param {Element} row The authored row
 * @returns {Element} The reward <li>
 */
function buildItem(row) {
  const [imageCell, nameCell, pointsCell] = [...row.children];
  const li = document.createElement('li');
  li.className = 'reward-list-item';

  const img = imageCell && imageCell.querySelector('img');
  const link = (imageCell && imageCell.querySelector('a[href]'))
    || (nameCell && nameCell.querySelector('a[href]'));
  if (img) {
    img.loading = 'lazy';
    const media = document.createElement('div');
    media.className = 'reward-list-image';
    const picture = img.closest('picture') || img;
    if (link) {
      const a = document.createElement('a');
      a.href = link.href;
      a.title = link.title || (nameCell ? nameCell.textContent.trim() : '');
      a.append(picture);
      media.append(a);
    } else {
      media.append(picture);
    }
    li.append(media);
  }

  const name = nameCell ? nameCell.textContent.trim() : '';
  if (name) {
    const p = document.createElement('p');
    p.className = 'reward-list-name';
    p.textContent = name;
    li.append(p);
  }
  const points = pointsCell ? pointsCell.textContent.trim() : '';
  if (points) li.append(buildPoints(points));
  return li;
}

/**
 * reward-list: reward catalog. Rows with an image are rewards, other rows are text.
 * Default variant: text rows are the list heading and the "Featured Item" label; the first
 * reward is the featured item, and every reward (including the first) forms the tile grid.
 * Variant carousel: one text row (the heading, e.g. "Featured Items") and a single
 * scrollable row of rewards.
 * The member's points balance and lock state are personal and not part of this block.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const rows = [...block.children];
  const isItem = (row) => !!row.querySelector('img');
  const labels = rows.filter((row) => !isItem(row)).map((row) => row.textContent.trim());
  const itemRows = rows.filter(isItem);
  // the featured reward also appears in the tile grid, so it is built from a copy of its row
  const featuredItem = itemRows.length ? buildItem(itemRows[0].cloneNode(true)) : null;
  const items = itemRows.map(buildItem);
  const carousel = block.classList.contains('carousel');

  const parts = [];
  if (!carousel && labels.length > 1) {
    const heading = document.createElement('h2');
    heading.className = 'reward-list-heading';
    heading.textContent = labels[0];
    parts.push(heading);
  }

  const label = labels[labels.length - 1];
  const section = (cls) => {
    const el = document.createElement('div');
    el.className = cls;
    return el;
  };

  if (carousel) {
    const featured = section('reward-list-featured');
    if (label) {
      const title = document.createElement('p');
      title.className = 'reward-list-title';
      title.textContent = label;
      featured.append(title);
    }
    const list = document.createElement('ul');
    list.className = 'reward-list-items';
    list.append(...items);
    featured.append(list);
    parts.push(featured);
  } else {
    const featured = section('reward-list-featured');
    if (label) {
      const title = document.createElement('p');
      title.className = 'reward-list-title';
      title.textContent = label;
      featured.append(title);
    }
    if (featuredItem) {
      featuredItem.classList.add('reward-list-feature');
      featured.append(featuredItem);
    }
    parts.push(featured);
    if (items.length) {
      const grid = section('reward-list-grid');
      const list = document.createElement('ul');
      list.className = 'reward-list-items';
      list.append(...items);
      grid.append(list);
      parts.push(grid);
    }
  }
  block.replaceChildren(...parts);
}
