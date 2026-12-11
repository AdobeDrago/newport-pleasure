const CONFIG_KEYS = ['intro', 'submit', 'success', 'error', 'endpoint', 'program', 'home'];
const TYPES = ['radio', 'checkbox', 'text', 'textarea'];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Options authored in one cell: list items, or one paragraph / line per option.
 * @param {Element} cell
 * @returns {string[]}
 */
function readOptions(cell) {
  if (!cell) return [];
  const items = [...cell.querySelectorAll('li')];
  if (items.length) return items.map((n) => n.textContent.trim()).filter(Boolean);
  // paragraphs and line breaks both separate options (DA delivers `Yes<br>No` in the cell)
  const copy = cell.cloneNode(true);
  copy.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  copy.querySelectorAll('p, div').forEach((n) => n.append('\n'));
  return copy.textContent.split('\n').map((v) => v.trim()).filter(Boolean);
}

/**
 * Reads the block table. Rows whose first cell is a known key (intro, submit, success, error,
 * endpoint, program) are settings; every other row is a question:
 *   question | type (radio, checkbox, text, textarea) | options | required
 * @param {Element} block
 */
function readSurvey(block) {
  const config = {};
  const questions = [];
  [...block.children].forEach((row) => {
    const [first, second, third, fourth, fifth] = [...row.children];
    if (!first) return;
    const key = first.textContent.trim().toLowerCase();
    if (CONFIG_KEYS.includes(key)) {
      if (second) config[key] = second;
      return;
    }
    const type = (second?.textContent.trim().toLowerCase()) || 'text';
    questions.push({
      label: first,
      type: TYPES.includes(type) ? type : 'text',
      options: readOptions(third),
      required: /^(true|yes|required|y)$/i.test(fourth?.textContent.trim() || ''),
      placeholder: fifth?.textContent.trim() || '',
    });
  });
  return { config, questions };
}

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function buildQuestion(question, index, formId) {
  const name = `q${index + 1}`;
  const group = el('fieldset', `survey-question survey-${question.type}`);
  group.dataset.name = name;
  group.dataset.required = String(question.required);
  const legend = el('legend', 'survey-label');
  legend.id = `${formId}-${name}-label`;
  legend.append(...[...question.label.childNodes].map((n) => n.cloneNode(true)));
  if (question.required) legend.append(el('span', 'survey-required', ' *'));
  group.append(legend);

  if (question.type === 'radio' || question.type === 'checkbox') {
    question.options.forEach((option, i) => {
      const id = `${formId}-${name}-${i}`;
      const field = el('div', 'survey-option');
      const input = el('input');
      input.type = question.type;
      input.name = name;
      input.id = id;
      input.value = slug(option) || option;
      const label = el('label', '', option);
      label.htmlFor = id;
      field.append(input, label);
      group.append(field);
    });
  } else {
    const input = el(question.type === 'textarea' ? 'textarea' : 'input', 'survey-input');
    if (question.type === 'text') input.type = 'text';
    if (question.placeholder) input.placeholder = question.placeholder;
    input.name = name;
    input.id = `${formId}-${name}`;
    input.setAttribute('aria-labelledby', legend.id);
    group.append(input);
  }
  return group;
}

function collect(form, questions) {
  return questions.map((question, i) => {
    const name = `q${i + 1}`;
    const fields = [...form.querySelectorAll(`[name="${name}"]`)];
    const value = (question.type === 'radio' || question.type === 'checkbox')
      ? fields.filter((f) => f.checked).map((f) => f.value)
      : (fields[0]?.value || '').trim();
    return { question: question.label.textContent.trim(), name, value };
  });
}

function isAnswered(answer) {
  return Array.isArray(answer.value) ? answer.value.length > 0 : Boolean(answer.value);
}

async function send(endpoint, program, answers) {
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ program, answers }),
  });
  if (!resp.ok) throw new Error(`${endpoint} ${resp.status}`);
}

/**
 * survey: reusable survey form. Authored as rows in the block table.
 *   Settings (key | value, all optional):
 *     intro | text shown above the questions
 *     submit | button label (default Submit)
 *     success | message shown after sending
 *     error | message shown when required questions are blank or sending fails
 *     endpoint | URL that receives the answers as JSON; without it the form runs in mock mode
 *     program | program id sent with the answers
 *     home | link (e.g. Rewards Home) shown as a button under the submit button
 *   Questions, one per row:
 *     question text | type (radio, checkbox, text, textarea) | options (list) | required (yes) |
 *     placeholder (text and textarea only)
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const { config, questions } = readSurvey(block);
  const formId = `survey-${Math.random().toString(36).slice(2, 8)}`;
  const text = (key, fallback) => config[key]?.textContent.trim() || fallback;

  const form = el('form', 'survey-form');
  form.noValidate = true;
  if (config.intro) {
    const intro = el('div', 'survey-intro');
    intro.append(...[...config.intro.childNodes].map((n) => n.cloneNode(true)));
    form.append(intro);
  }
  questions.forEach((q, i) => form.append(buildQuestion(q, i, formId)));

  const status = el('p', 'survey-status');
  status.setAttribute('role', 'status');
  const submit = el('button', 'survey-submit', text('submit', 'Submit'));
  submit.type = 'submit';
  form.append(status, submit);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const answers = collect(form, questions);
    const missing = questions.some((q, i) => q.required && !isAnswered(answers[i]));
    if (missing) {
      status.textContent = text('error', 'Please answer all required questions.');
      status.classList.add('is-error');
      return;
    }
    submit.disabled = true;
    status.classList.remove('is-error');
    status.textContent = '';
    try {
      const endpoint = config.endpoint?.textContent.trim();
      if (endpoint) await send(endpoint, text('program', ''), answers);
      // eslint-disable-next-line no-console
      else console.info('survey (mock): answers', answers);
      form.replaceChildren(el('p', 'survey-success', text('success', 'Thank you for your answers.')));
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('survey: submit failed', err);
      status.textContent = text('error', 'Something went wrong. Please try again.');
      status.classList.add('is-error');
      submit.disabled = false;
    }
  });

  const homeLink = config.home?.querySelector('a[href]');
  const home = homeLink ? el('a', 'survey-home', homeLink.textContent.trim() || 'Rewards Home') : null;
  if (home) home.href = homeLink.href;

  block.replaceChildren(...[form, home].filter(Boolean));
}
