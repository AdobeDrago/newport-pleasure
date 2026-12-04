/**
 * Builds one slide from an authored row.
 * Cells: image | badge (optional, e.g. "+25 Points") | meta (date, category)
 * | body (title link, summary, CTA link).
 * The tile shows the image, badge and engagement row; the text stays in the DOM, hidden,
 * and the whole tile links to the article through the title link.
 * @param {Element} row The authored row
 * @returns {Element} The slide <li>
 */
function buildSlide(row) {
  const [imageCell, badgeCell, metaCell, bodyCell] = [...row.children];
  const li = document.createElement('li');
  li.className = 'article-carousel-slide';

  const card = document.createElement('article');
  card.className = 'article-carousel-card';

  const media = document.createElement('div');
  media.className = 'article-carousel-image';
  const img = imageCell && imageCell.querySelector('img');
  if (img) {
    img.loading = 'lazy';
    media.append(img.closest('picture') || img);
  }
  const badgeText = badgeCell ? badgeCell.textContent.trim() : '';
  if (badgeText) {
    const badge = document.createElement('span');
    badge.className = 'article-carousel-badge';
    badge.textContent = badgeText;
    media.append(badge);
  }
  card.append(media);

  // like / comment labels; the counts come from a live service and are not authored
  const engagement = document.createElement('p');
  engagement.className = 'article-carousel-engagement';
  ['like', 'comment'].forEach((kind) => {
    const item = document.createElement('span');
    item.className = `article-carousel-${kind}`;
    item.textContent = kind === 'like' ? 'Like' : 'Comment';
    engagement.append(item);
  });
  card.append(engagement);

  const body = document.createElement('div');
  body.className = 'article-carousel-body';
  if (metaCell) {
    const meta = document.createElement('p');
    meta.className = 'article-carousel-meta';
    [...metaCell.querySelectorAll('p')].forEach((p) => {
      const span = document.createElement('span');
      span.textContent = p.textContent.trim();
      meta.append(span);
    });
    body.append(meta);
  }
  if (bodyCell) {
    const title = bodyCell.querySelector('h1, h2, h3, h4, h5, h6');
    if (title) {
      title.className = 'article-carousel-title';
      body.append(title);
      const link = title.querySelector('a');
      if (link) {
        const overlay = document.createElement('a');
        overlay.className = 'article-carousel-link';
        overlay.href = link.href;
        overlay.title = link.textContent.trim();
        overlay.setAttribute('aria-label', link.textContent.trim());
        card.append(overlay);
      }
    }
    [...bodyCell.querySelectorAll('p')].filter((p) => p.textContent.trim()).forEach((p) => {
      p.className = p.querySelector('a') ? 'article-carousel-action' : 'article-carousel-summary';
      body.append(p);
    });
  }
  card.append(body);
  li.append(card);
  return li;
}

/**
 * article-carousel: looping row of article tiles. The authored slides are repeated before and
 * after so the row scrolls endlessly; one bullet per authored slide shows and sets the position.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const slides = [...block.children].map(buildSlide);
  const count = slides.length;
  if (!count) return;

  const clone = (slide) => {
    const copy = slide.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    copy.querySelectorAll('a, button').forEach((el) => el.setAttribute('tabindex', '-1'));
    return copy;
  };
  const track = document.createElement('ul');
  track.className = 'article-carousel-track';
  track.append(...slides.map(clone), ...slides, ...slides.map(clone));
  const all = [...track.children];

  const bullets = document.createElement('div');
  bullets.className = 'article-carousel-bullets';
  const bulletButtons = slides.map((slide, i) => {
    const bullet = document.createElement('button');
    bullet.type = 'button';
    bullet.setAttribute('aria-label', `Go to slide ${i + 1}`);
    bullets.append(bullet);
    return bullet;
  });

  const stride = () => all[1].offsetLeft - all[0].offsetLeft;
  const peek = () => parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
  // absolute index (0..3n-1) of the slide sitting at the left snap position
  const currentIndex = () => Math.round((track.scrollLeft + peek() - all[0].offsetLeft) / stride());
  const scrollToIndex = (index, behavior = 'smooth') => {
    track.scrollTo({ left: all[0].offsetLeft + index * stride() - peek(), behavior });
  };
  const update = () => {
    const active = ((currentIndex() % count) + count) % count;
    bulletButtons.forEach((b, i) => b.classList.toggle('active', i === active));
  };

  // keep the position inside the middle set so the row never runs out of slides
  let settle;
  const recenter = () => {
    const index = currentIndex();
    if (index < count) scrollToIndex(index + count, 'instant');
    else if (index >= count * 2) scrollToIndex(index - count, 'instant');
  };
  track.addEventListener('scroll', () => {
    window.requestAnimationFrame(update);
    window.clearTimeout(settle);
    settle = window.setTimeout(recenter, 120);
  }, { passive: true });

  bulletButtons.forEach((b, i) => b.addEventListener('click', () => {
    const current = currentIndex();
    const currentSlide = ((current % count) + count) % count;
    const half = Math.floor(count / 2);
    const delta = ((i - currentSlide + count + half) % count) - half;
    scrollToIndex(current + delta);
  }));

  block.replaceChildren(track, bullets);

  // start with the first authored slide at the snap position, the previous one peeking in;
  // the block CSS may not be applied yet, so wait until the slides have a layout
  let ready = false;
  const init = () => {
    if (ready || !(all[1].offsetLeft > all[0].offsetLeft)) return;
    ready = true;
    scrollToIndex(count, 'instant');
    update();
  };
  new ResizeObserver(init).observe(track);
  init();
}
