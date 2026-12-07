const PUNCH_COUNT = 5;

/**
 * Builds the row of punch icons shown on tiles that have no image.
 * @returns {Element} The punch row
 */
function buildPunches() {
  const punches = document.createElement('div');
  punches.className = 'activity-tiles-punches';
  punches.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < PUNCH_COUNT; i += 1) {
    punches.append(document.createElement('span'));
  }
  return punches;
}

/**
 * Builds one tile from an authored row.
 * Cells: image (optional) | points badge (e.g. "+25 PTS") | text.
 * The text cell holds the title (a heading, else the first paragraph), a description
 * paragraph and an optional call-to-action link paragraph.
 * @param {Element} row The authored row
 * @returns {Element} The tile
 */
function buildTile(row) {
  const [imageCell, pointsCell, textCell] = [...row.children];
  const tile = document.createElement('article');
  tile.className = 'activity-tiles-tile';

  const badge = pointsCell ? pointsCell.textContent.trim() : '';
  if (badge) {
    const points = document.createElement('p');
    points.className = 'activity-tiles-points';
    points.textContent = badge;
    tile.append(points);
  }

  const img = imageCell && imageCell.querySelector('img');
  if (img) {
    const media = document.createElement('div');
    media.className = 'activity-tiles-media';
    img.loading = 'lazy';
    media.append(img.closest('picture') || img);
    tile.append(media);
  } else {
    tile.classList.add('activity-tiles-punchcard');
    tile.append(buildPunches());
  }

  if (textCell) {
    const title = textCell.querySelector('h1, h2, h3, h4, h5, h6');
    const paragraphs = [...textCell.querySelectorAll('p')];
    const titleEl = document.createElement('h3');
    titleEl.className = 'activity-tiles-title';
    const titleSource = title || paragraphs.find((p) => !p.querySelector('a'));
    titleEl.textContent = titleSource ? titleSource.textContent.trim() : '';
    if (titleEl.textContent) tile.append(titleEl);

    const desc = paragraphs.find((p) => p !== titleSource && !p.querySelector('a'));
    // DA collapses a single-paragraph cell to a bare text node
    const descText = desc ? desc.textContent.trim() : '';
    if (descText) {
      const p = document.createElement('p');
      p.className = 'activity-tiles-description';
      p.textContent = descText;
      tile.append(p);
    }

    const cta = textCell.querySelector('a[href]');
    if (cta) {
      cta.classList.add('activity-tiles-cta');
      cta.title = cta.title || cta.textContent.trim();
      const wrap = document.createElement('p');
      wrap.className = 'activity-tiles-cta-wrapper';
      wrap.append(cta);
      tile.append(wrap);
    }
  }
  return tile;
}

/**
 * activity-tiles: stack of centered green tiles for ways to earn points
 * (bonus cards, videos, polls, surveys). One row per tile; a row without an image
 * becomes a punch-card tile with five empty punches. Completed state and counts are
 * personal to each member and are not part of the authored content.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const tiles = [...block.children].map(buildTile);
  block.replaceChildren(...tiles);
}
