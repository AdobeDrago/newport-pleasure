import { createOptimizedPicture } from '../../scripts/aem.js';
import { articleListStats } from '../../scripts/ugc-api.js';

const DEFAULT_SOURCE = '/mocks/related-articles.json';
const MAX_ARTICLES = 3;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function readConfig(block) {
  const config = {};
  [...block.children].forEach((row) => {
    const [keyCell, valueCell] = [...row.children];
    if (keyCell && valueCell) config[keyCell.textContent.trim().toLowerCase()] = valueCell;
  });
  return config;
}

/**
 * The articles from a JSON source: an EDS sheet or query index (`{ data: [...] }`) or a plain
 * array. Rows need `path` and `title`; `image`, `description` and `cta` are optional.
 * The current page is left out.
 * @param {string} source URL of the JSON
 */
async function loadArticles(source) {
  const resp = await fetch(source);
  if (!resp.ok) throw new Error(`${source} ${resp.status}`);
  const json = await resp.json();
  const rows = Array.isArray(json) ? json : json?.data;
  const here = window.location.pathname.replace(/\.html$/, '');
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.path && row?.title && row.path.replace(/\.html$/, '') !== here)
    .slice(0, MAX_ARTICLES);
}

function countItem(label, type) {
  const item = el('p', 'related-articles-count');
  const icon = el('span', `ugc-icon ugc-icon-${type}`);
  icon.setAttribute('aria-hidden', 'true');
  const value = el('span', 'related-articles-count-value', '0');
  item.append(el('span', 'related-articles-count-label', label), icon, value);
  return item;
}

/**
 * EDS media gets an optimized picture; an image on another host (the live site's DAM, used by
 * the mock data) is used as is, since that host does not take the EDS image parameters.
 */
function buildImage(src) {
  const url = new URL(src, window.location.href);
  if (url.origin === window.location.origin) {
    return createOptimizedPicture(src, '', false, [{ width: '750' }]);
  }
  const img = el('img');
  img.src = url.href;
  img.alt = '';
  img.loading = 'lazy';
  return img;
}

function buildTeaser(article) {
  const li = el('li', 'related-articles-item');
  const image = el('a', 'related-articles-image');
  image.href = article.path;
  image.tabIndex = -1;
  image.setAttribute('aria-hidden', 'true');
  if (article.image) image.append(buildImage(article.image));

  const counts = el('div', 'related-articles-counts');
  counts.append(countItem('Like', 'like'), countItem('Comment', 'comment'));

  const title = el('h4', 'related-articles-title');
  const titleLink = el('a', '', article.title);
  titleLink.href = article.path;
  title.append(titleLink);

  const body = el('div', 'related-articles-body');
  body.append(title);
  if (article.description) body.append(el('p', 'related-articles-description', article.description));
  if (article.cta) {
    const p = el('p', 'related-articles-cta');
    const cta = el('a', 'button primary', article.cta);
    cta.href = article.path;
    cta.setAttribute('aria-label', `${article.cta}: ${article.title}`);
    p.append(cta);
    body.append(p);
  }
  li.dataset.path = article.path;
  li.append(image, counts, body);
  return li;
}

async function loadCounts(list) {
  const items = [...list.children];
  try {
    const stats = await articleListStats(items.map((li) => li.dataset.path));
    items.forEach((li) => {
      const { likes, comments } = stats.get(li.dataset.path) || {};
      const [likeValue, commentValue] = li.querySelectorAll('.related-articles-count-value');
      likeValue.textContent = likes ?? 0;
      commentValue.textContent = comments ?? 0;
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('related-articles: counts failed', e);
  }
}

/**
 * related-articles: up to three article teasers with like and comment counts.
 * Authored as key | value rows:
 *   title | heading (e.g. "You may also enjoy...")
 *   source | JSON with the articles (default /mocks/related-articles.json); an EDS sheet or
 *            query index works, with columns path, title, description, image, cta
 * Counts come from the UGC service (scripts/ugc-api.js; mock data on local and preview hosts).
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const config = readConfig(block);
  const heading = config.title ? config.title.textContent.trim() : '';
  const source = (config.source && config.source.textContent.trim()) || DEFAULT_SOURCE;
  block.replaceChildren();

  let articles;
  try {
    articles = await loadArticles(source);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('related-articles: load failed', e);
    articles = [];
  }
  if (!articles.length) {
    block.closest('.related-articles-wrapper')?.remove();
    return;
  }

  if (heading) block.append(el('h3', 'related-articles-heading', heading));
  const list = el('ul', 'related-articles-list');
  list.append(...articles.map(buildTeaser));
  block.append(list);
  loadCounts(list);
}
