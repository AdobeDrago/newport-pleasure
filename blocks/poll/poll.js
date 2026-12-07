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
 * poll: image poll with one or more questions. A row without images is the points
 * message shown above the questions (e.g. "Earn +25 Pts"); every other row is a question.
 * Voting and results need the signed-in rewards service, so choices are not submitted
 * and results are not shown.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const children = [...block.children].map((row) => {
    if (row.querySelector('img')) return buildQuestion(row);
    const text = row.textContent.trim();
    if (!text) return null;
    const note = document.createElement('p');
    note.className = 'poll-points';
    note.textContent = text;
    return note;
  }).filter(Boolean);
  block.replaceChildren(...children);
}
