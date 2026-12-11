import { articleStats, likeArticle } from '../../scripts/ugc-api.js';

const DEFAULT_PROGRAM = '79';
// fired on document by the comments block with { count }: the page's total comment count
const COMMENT_COUNT_EVENT = 'comments:count';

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
 * Previous / next arrow. Without an authored link it is shown disabled, as on the source.
 * @param {'previous'|'next'} key
 * @param {Element} [cell] Authored cell holding the link
 */
function buildArrow(key, cell) {
  const authored = cell && cell.querySelector('a[href]');
  const link = el('a', `content-toolbar-arrow content-toolbar-${key}`);
  const label = key === 'previous' ? 'Previous' : 'Next';
  link.append(el('span', 'content-toolbar-text', label));
  if (authored) {
    link.href = authored.href;
    link.title = authored.title || authored.textContent.trim() || label;
  } else {
    link.setAttribute('aria-disabled', 'true');
  }
  return link;
}

/**
 * A count with its icon. Hidden until its count arrives.
 * @param {'like'|'comments'|'views'} type
 * @param {string} tag Element to use (button for actions, span for a plain count)
 */
function buildCount(type, tag) {
  const item = el(tag, `content-toolbar-count content-toolbar-${type}`);
  if (tag === 'button') item.type = 'button';
  if (type !== 'views') {
    const icon = el('span', `ugc-icon ugc-icon-${type === 'like' ? 'like' : 'comment'}`);
    icon.setAttribute('aria-hidden', 'true');
    item.append(icon);
  }
  item.append(el('span', 'content-toolbar-value'));
  item.hidden = true;
  return item;
}

function setCount(item, value, label) {
  item.querySelector('.content-toolbar-value').textContent = value;
  item.setAttribute('aria-label', `${label}: ${value}`);
  item.hidden = false;
}

/**
 * Fills in the counts and wires the like toggle and the jump to the comments.
 */
async function loadCounts({
  like, comments, views, programId,
}) {
  // the comments block on the page knows the exact count (and its changes): it wins
  const { commentCount } = document.body.dataset;
  let commentTotal = commentCount ? Number(commentCount) : null;
  document.addEventListener(COMMENT_COUNT_EVENT, (e) => {
    commentTotal = Number(e.detail?.count) || 0;
    setCount(comments, commentTotal, 'Comments');
  });
  let stats;
  try {
    stats = await articleStats({ programId });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('content-toolbar: counts failed', e);
    return;
  }
  let { likes } = stats;
  setCount(like, likes, 'Likes');
  like.setAttribute('aria-pressed', String(stats.liked));
  setCount(comments, commentTotal ?? stats.comments, 'Comments');
  if (stats.views !== null) setCount(views, stats.views, 'Views');

  comments.addEventListener('click', () => {
    const target = document.getElementById('comments') || document.querySelector('.comments');
    if (target) target.scrollIntoView({ behavior: 'smooth' });
  });

  like.addEventListener('click', async () => {
    const liked = like.getAttribute('aria-pressed') !== 'true';
    like.disabled = true;
    try {
      await likeArticle(liked);
      likes = Math.max(0, likes + (liked ? 1 : -1));
      setCount(like, likes, 'Likes');
      like.setAttribute('aria-pressed', String(liked));
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('content-toolbar: like failed', e);
    } finally {
      like.disabled = false;
    }
  });
}

/**
 * content-toolbar: the article bar under a Lounge article header, with previous / next
 * links and the article's view, comment and like counts. Authored as key | value rows,
 * all optional:
 *   previous | link to the previous article
 *   next | link to the next article
 *   program | UGC program id for the comment count (default 79)
 * Counts come from the UGC service (scripts/ugc-api.js; mock data on local and preview
 * hosts). They load after the bar renders; the bar keeps its links if the service fails.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const config = readConfig(block);
  const programId = (config.program && config.program.textContent.trim()) || DEFAULT_PROGRAM;

  const previous = buildArrow('previous', config.previous);
  const next = buildArrow('next', config.next);
  const views = buildCount('views', 'span');
  const comments = buildCount('comments', 'button');
  const like = buildCount('like', 'button');
  like.setAttribute('aria-pressed', 'false');

  const bar = el('div', 'content-toolbar-bar');
  bar.append(previous, views, comments, like, next);
  block.replaceChildren(bar);
  loadCounts({
    like, comments, views, programId,
  });
}
