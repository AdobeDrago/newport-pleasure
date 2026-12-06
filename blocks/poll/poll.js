import { pollResults, previousVote, vote } from '../../scripts/ugc-api.js';

// shown beside "You Voted!" under every result, as on the live poll
const VOTE_ICON = 'https://www.newport-pleasure.com/content/dam/newport/website/lounge/spinnaker-circle-poll-count.png';
const VOTED_LABEL = 'You Voted!';
const TOTAL_LABEL = '{votes} total votes casted';

let pollCount = 0;

/**
 * Builds one question from an authored row.
 * Cells: question text | one cell per answer image (the image alt text is the answer label).
 * @param {Element} row The authored row
 * @returns {Element} The question wrapper
 */
function buildQuestion(row) {
  pollCount += 1;
  const [questionCell, ...optionCells] = [...row.children];
  const wrapper = document.createElement('div');
  wrapper.className = 'poll-question';

  const question = document.createElement('p');
  question.className = 'poll-question-text';
  question.textContent = questionCell ? questionCell.textContent.trim() : '';
  wrapper.append(question);

  const options = document.createElement('div');
  options.className = 'poll-options';
  optionCells.forEach((cell, i) => {
    const img = cell.querySelector('img');
    if (!img) return;
    const label = document.createElement('label');
    label.className = 'poll-option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = `poll-${pollCount}`;
    input.value = img.alt || `Option ${i + 1}`;
    img.loading = 'lazy';
    label.append(input, img.closest('picture') || img);
    options.append(label);
  });
  wrapper.append(options);
  return wrapper;
}

/**
 * Result card: one bar per answer, then the "You Voted!" line and the vote total.
 * @param {string[]} answers
 * @param {{percentages: Object<string, number>, totalVotes: number}} results
 * @returns {Element}
 */
function buildResults(answers, { percentages, totalVotes }) {
  const card = document.createElement('div');
  card.className = 'poll-results';
  answers.forEach((answer, i) => {
    const pct = Math.max(0, Math.min(100, percentages[answer] || 0));
    const item = document.createElement('div');
    item.className = 'poll-result';
    const row = document.createElement('div');
    row.className = 'poll-result-row';
    const bar = document.createElement('div');
    bar.className = 'poll-result-bar';
    const fill = document.createElement('div');
    fill.className = 'poll-result-fill';
    fill.style.width = `${pct}%`;
    bar.append(fill);
    const value = document.createElement('span');
    value.className = 'poll-result-percentage';
    value.textContent = `${pct}%`;
    row.append(bar, value);
    const label = document.createElement('p');
    label.className = 'poll-result-label';
    label.textContent = `${i + 1}. ${answer.toLowerCase()}`;
    item.append(row, label);
    card.append(item);
  });

  const info = document.createElement('div');
  info.className = 'poll-vote-info';
  const icon = document.createElement('img');
  icon.className = 'poll-vote-icon';
  icon.src = VOTE_ICON;
  icon.alt = '';
  icon.loading = 'lazy';
  const voted = document.createElement('p');
  voted.className = 'poll-voted';
  voted.textContent = VOTED_LABEL;
  info.append(icon, voted);
  if (totalVotes) {
    const total = document.createElement('p');
    total.className = 'poll-total';
    total.textContent = TOTAL_LABEL.replace('{votes}', totalVotes.toLocaleString('en-US'));
    info.append(total);
  }
  card.append(info);
  return card;
}

/**
 * Locks a question on the chosen answer and shows its results.
 * @param {Element} wrapper The question wrapper
 * @param {string} answer The chosen answer
 */
async function showResults(wrapper, answer) {
  const inputs = [...wrapper.querySelectorAll('.poll-option input')];
  inputs.forEach((input) => {
    input.checked = input.value === answer;
    input.disabled = true;
    input.closest('.poll-option').classList.toggle('poll-option-chosen', input.checked);
  });
  wrapper.classList.add('poll-question-voted');
  const answers = inputs.map((input) => input.value);
  const results = await pollResults(answers);
  wrapper.querySelector('.poll-results')?.remove();
  wrapper.append(buildResults(answers, results));
}

/**
 * Once every question is answered, the points message becomes the earned message.
 * @param {Element} block
 */
function updatePoints(block) {
  const points = block.querySelector('.poll-points');
  const questions = [...block.querySelectorAll('.poll-question')];
  if (!points || !questions.every((q) => q.classList.contains('poll-question-voted'))) return;
  const earned = points.dataset.text.match(/\d[\d,]*/);
  if (!earned) return;
  points.textContent = `You've earned ${earned[0]} Pts`;
  points.classList.add('poll-points-earned');
}

/**
 * Wires voting on a question, or shows the results of an earlier vote.
 * @param {Element} block
 * @param {Element} wrapper The question wrapper
 */
async function wireQuestion(block, wrapper) {
  const question = wrapper.querySelector('.poll-question-text').textContent;
  const earlier = previousVote(question);
  if (earlier) {
    try {
      await showResults(wrapper, earlier);
      updatePoints(block);
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('poll: results failed', e);
    }
    return;
  }
  wrapper.addEventListener('change', async (e) => {
    const input = e.target.closest('.poll-option input');
    if (!input || wrapper.classList.contains('poll-question-voted')) return;
    try {
      await vote(question, input.value);
      await showResults(wrapper, input.value);
      updatePoints(block);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('poll: vote failed', err);
    }
  });
}

/**
 * poll: image poll with one or more questions. A row without images is the points
 * message shown above the questions (e.g. "Earn +25 Pts"); every other row is a question.
 * Choosing an answer records the vote and shows the results through scripts/ugc-api.js
 * (mock data on local and preview hosts). Each question is voted on once.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const children = [...block.children].map((row) => {
    if (row.querySelector('img')) return buildQuestion(row);
    const text = row.textContent.trim();
    if (!text) return null;
    const note = document.createElement('p');
    note.className = 'poll-points';
    note.dataset.text = text;
    note.textContent = text;
    return note;
  }).filter(Boolean);
  block.replaceChildren(...children);
  block.querySelectorAll('.poll-question').forEach((wrapper) => wireQuestion(block, wrapper));
}
