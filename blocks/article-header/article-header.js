import { articleStats, likeArticle } from '../../scripts/ugc-api.js';

/**
 * Builds a responsive <picture> from authored images: first image is the desktop version,
 * an optional second image the mobile version.
 * @param {Element[]} imgs Authored <img> elements
 * @param {string} className Class for the picture
 * @returns {Element|null} The picture, or null when nothing was authored
 */
function buildPicture(imgs, className) {
  const [desktop, mobile] = imgs;
  if (!desktop) return null;
  const picture = document.createElement('picture');
  picture.className = className;
  if (mobile) {
    const source = document.createElement('source');
    source.media = '(max-width: 575px)';
    source.srcset = mobile.currentSrc || mobile.src;
    picture.append(source);
  }
  const img = document.createElement('img');
  img.src = (desktop.currentSrc || desktop.src).replace('width=750', 'width=2000');
  img.alt = desktop.alt || '';
  img.loading = 'eager';
  picture.append(img);
  return picture;
}

function countButton(type, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `article-header-${type}`;
  button.setAttribute('aria-label', label);
  const icon = document.createElement('span');
  icon.className = `ugc-icon ugc-icon-${type === 'like' ? 'like' : 'comment'}`;
  icon.setAttribute('aria-hidden', 'true');
  const count = document.createElement('span');
  count.className = 'article-header-count';
  button.append(icon, count);
  button.hidden = true;
  return button;
}

/**
 * Like and comment buttons; hidden until their counts arrive.
 * @returns {{like: HTMLButtonElement, comments: HTMLButtonElement}}
 */
function buildCounts() {
  const like = countButton('like', 'Like');
  like.setAttribute('aria-pressed', 'false');
  const comments = countButton('comments', 'Comments');
  comments.addEventListener('click', () => {
    const target = document.getElementById('comments') || document.querySelector('.comments');
    if (target) target.scrollIntoView({ behavior: 'smooth' });
  });
  return { like, comments };
}

function setCount(button, value) {
  button.querySelector('.article-header-count').textContent = value;
}

/**
 * Fills in the like and comment counts and wires the like toggle.
 * @param {HTMLButtonElement} like
 * @param {HTMLButtonElement} comments
 */
async function loadCounts(like, comments) {
  let stats;
  try {
    stats = await articleStats();
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('article-header: counts failed', e);
    return;
  }
  let { likes } = stats;
  setCount(like, likes);
  like.setAttribute('aria-pressed', String(stats.liked));
  setCount(comments, stats.comments);
  like.hidden = false;
  comments.hidden = false;
  // the comments block posts a new comment
  let commentCount = stats.comments;
  window.addEventListener('ugc:comment-added', () => {
    commentCount += 1;
    setCount(comments, commentCount);
  });

  like.addEventListener('click', async () => {
    const liked = like.getAttribute('aria-pressed') !== 'true';
    like.disabled = true;
    try {
      await likeArticle(liked);
      likes = Math.max(0, likes + (liked ? 1 : -1));
      setCount(like, likes);
      like.setAttribute('aria-pressed', String(liked));
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('article-header: like failed', e);
    } finally {
      like.disabled = false;
    }
  });
}

/**
 * article-header: Lounge article header with the section logo, headline, lead image
 * and a previous / next bar. Authored as key | value rows:
 *   logo | desktop image, then optional mobile image
 *   link | link the logo points to (e.g. back to the Lounge)
 *   title | headline
 *   image | lead image
 *   previous | link to the previous article
 *   next | link to the next article
 * The bar also shows the article's like and comment counts from the UGC service
 * (scripts/ugc-api.js; mock data on local and preview hosts). They load after the header
 * renders, and the bar keeps the previous / next links if the service fails.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const config = {};
  [...block.children].forEach((row) => {
    const [keyCell, valueCell] = [...row.children];
    if (keyCell && valueCell) config[keyCell.textContent.trim().toLowerCase()] = valueCell;
  });
  const parts = [];

  const logo = config.logo && buildPicture([...config.logo.querySelectorAll('img')], 'article-header-logo');
  if (logo) {
    const href = config.link && config.link.querySelector('a[href]');
    if (href) {
      const a = document.createElement('a');
      a.href = href.href;
      a.title = href.textContent.trim();
      a.append(logo);
      parts.push(a);
    } else {
      parts.push(logo);
    }
  }

  const content = document.createElement('div');
  content.className = 'article-header-content';
  const title = config.title ? config.title.textContent.trim() : '';
  if (title) {
    const h1 = document.createElement('h1');
    h1.textContent = title;
    content.append(h1);
  }
  const lead = config.image && config.image.querySelector('img');
  if (lead) {
    const figure = document.createElement('div');
    figure.className = 'article-header-image';
    lead.loading = 'eager';
    figure.append(lead.closest('picture') || lead);
    content.append(figure);
  }

  const bar = document.createElement('div');
  bar.className = 'article-header-bar';
  const [previous, next] = ['previous', 'next'].map((key) => {
    const link = config[key] && config[key].querySelector('a[href]');
    if (!link) return null;
    link.classList.add(`article-header-${key}`);
    link.title = link.title || link.textContent.trim();
    return link;
  });
  const { like, comments } = buildCounts();
  bar.append(...[previous, like, comments, next].filter(Boolean));
  content.append(bar);

  parts.push(content);
  block.replaceChildren(...parts);
  loadCounts(like, comments);
}
