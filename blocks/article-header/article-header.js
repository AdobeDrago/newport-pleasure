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

const FALLBACK_STATS = { likes: 0, comments: 0, liked: false };
// fired on document by the comments block with { count }: the page's total comment count
const COMMENT_COUNT_EVENT = 'comments:count';

/**
 * Counts from the UGC service (mocks/ugc-article-stats.json on local and preview hosts).
 * The bar still renders, with zeros, if the service fails.
 */
async function loadStats() {
  try {
    return await articleStats();
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('article-header: counts failed', e);
    return FALLBACK_STATS;
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Content toolbar: previous / next links with mock view, comment and like counts.
 * The like button toggles locally.
 * @param {Object<string, Element>} config Authored cells by key
 * @param {{likes: number, comments: number, liked: boolean}} stats UGC counts
 * @returns {Element}
 */
function buildToolbar(config, stats) {
  const bar = el('div', 'article-header-bar');
  const arrow = (key) => {
    const link = config[key] && config[key].querySelector('a[href]');
    const a = el('a', `article-header-arrow article-header-${key}`);
    a.append(el('span', 'article-header-text', key === 'previous' ? 'Previous' : 'Next'));
    if (link) {
      a.href = link.href;
      a.title = link.title || link.textContent.trim();
    } else {
      a.setAttribute('aria-disabled', 'true');
    }
    return a;
  };

  const stat = (type, tag, value, label) => {
    const item = el(tag, `article-header-stat article-header-${type}`);
    if (tag === 'button') item.type = 'button';
    const icon = el('span', `ugc-icon ugc-icon-${type === 'likes' ? 'like' : 'comment'}`);
    icon.setAttribute('aria-hidden', 'true');
    item.append(icon);
    const num = el('span', 'article-header-value', value);
    item.append(num);
    item.setAttribute('aria-label', `${label}: ${value}`);
    return item;
  };

  const comments = stat('comments', 'button', stats.comments, 'Comments');
  // the comments block on the page knows the exact count (and its changes), as on the live site
  const setComments = (count) => {
    comments.querySelector('.article-header-value').textContent = count;
    comments.setAttribute('aria-label', `Comments: ${count}`);
  };
  if (document.body.dataset.commentCount) setComments(document.body.dataset.commentCount);
  document.addEventListener(COMMENT_COUNT_EVENT, (e) => setComments(Number(e.detail?.count) || 0));
  const likes = stat('likes', 'button', stats.likes, 'Likes');
  likes.setAttribute('aria-pressed', String(stats.liked));
  comments.addEventListener('click', () => {
    const target = document.getElementById('comments') || document.querySelector('.comments');
    if (target) target.scrollIntoView({ behavior: 'smooth' });
  });
  likes.addEventListener('click', async () => {
    const liked = likes.getAttribute('aria-pressed') !== 'true';
    const value = likes.querySelector('.article-header-value');
    likes.disabled = true;
    try {
      await likeArticle(liked);
      const count = Math.max(0, Number(value.textContent) + (liked ? 1 : -1));
      value.textContent = count;
      likes.setAttribute('aria-pressed', String(liked));
      likes.setAttribute('aria-label', `Likes: ${count}`);
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('article-header: like failed', e);
    } finally {
      likes.disabled = false;
    }
  });

  bar.append(arrow('previous'), likes, comments, arrow('next'));
  return bar;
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
 * Counts come from scripts/ugc-api.js.
 * @param {Element} block The block element
 */
export default async function decorate(block) {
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

  content.append(buildToolbar(config, await loadStats()));

  parts.push(content);
  block.replaceChildren(...parts);
}
