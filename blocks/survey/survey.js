/*
 * survey: a survey form (e.g. the Rewards welcome survey). Its status and questions come from
 * the survey service (scripts/survey-api.js: fetch-survey-details); the answers go to
 * survey-add. When the service sends no questions, the questions authored in the block show.
 *
 * Content model: one row per setting or question; authors may leave out any setting.
 *   Settings (key | value):
 *     intro     | text shown above the questions
 *     submit    | button text (default Submit)
 *     success   | message shown once the answers are received
 *     error     | message shown when required questions are not answered
 *     failure   | message shown when the answers cannot be sent
 *     expired   | message shown when the survey has ended
 *     completed | message shown when the member already answered the survey
 *     program   | survey program id (sent with the answers)
 *     home      | a link (e.g. Rewards Home) shown as a button under the survey
 *   Questions, one per row:
 *     question text | type | options | required (yes) | placeholder
 *   Types: radio (single choice), checkbox (multiple choice), text, textarea (free text) and
 *   rating (a scale; options give its ends, e.g. "1-5", or one label per point).
 *
 * Answers are sent as the live survey form sends them: keyed by question, one value or a list,
 * "No response" for a question left blank.
 */

import {
  surveyDetails, submitSurvey, questionType, NO_RESPONSE,
} from '../../scripts/survey-api.js';
import { BALANCE_EVENT } from '../../scripts/rewards-api.js';
import { safeRichText } from '../../scripts/rewards-ui.js';

const PREFIX = 'survey';
const SETTINGS = ['intro', 'submit', 'success', 'error', 'failure', 'expired', 'completed', 'program', 'home'];
const TEXT = {
  submit: 'Submit',
  success: 'Thank you for your answers.',
  error: 'Please answer all required questions.',
  failure: 'We could not send your answers. Check your connection and try again.',
  expired: 'This survey has ended. Thank you for your interest.',
  completed: 'You have already completed this survey. Thank you!',
  unavailable: 'The survey cannot be loaded right now. Please try again later.',
  sending: 'Sending your answers…',
  required: 'This question is required.',
  requiredMark: '(required)',
  tooLong: (max) => `Please keep your answer to ${max} characters or fewer.`,
  format: 'Please check the format of your answer.',
  invalidCount: (n) => `${n} question${n === 1 ? ' needs' : 's need'} your attention.`,
};
let uid = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function slug(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Options authored in one cell: list items, or one paragraph / line per option. */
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

/** An authored rating scale: "1-5" (or "0 to 10"), or one label per point. */
function ratingScale(options) {
  const range = options.length === 1 && options[0].match(/^(\d+)\s*(?:-|–|to)\s*(\d+)$/i);
  if (range) return { min: Number(range[1]), max: Number(range[2]), options: [] };
  if (options.length >= 2) return { min: 1, max: options.length, options };
  return { min: 1, max: 5, options: [] };
}

/** The settings and questions authored in the block. */
function readContent(block) {
  const settings = {};
  const questions = [];
  [...block.children].forEach((row) => {
    const [first, second, third, fourth, fifth] = [...row.children];
    if (!first || !first.textContent.trim()) return;
    const key = first.textContent.trim().toLowerCase();
    if (SETTINGS.includes(key)) {
      if (second) settings[key] = second;
      return;
    }
    const type = questionType(second?.textContent);
    const options = readOptions(third);
    const scale = type === 'rating' ? ratingScale(options) : null;
    // the question text keeps its formatting (bold, italics), not its paragraphs
    const text = first.querySelector('p') && first.querySelectorAll('p').length === 1
      ? first.querySelector('p').innerHTML : first.innerHTML;
    questions.push({
      id: `Question ${questions.length + 1}`,
      text,
      type,
      required: /^(true|yes|required|y)$/i.test(fourth?.textContent.trim() || ''),
      options: (scale ? scale.options : options)
        .map((label) => ({ label, value: slug(label) || label })),
      placeholder: fifth?.textContent.trim() || '',
      maxLength: 0,
      pattern: '',
      patternMessage: '',
      requiredMessage: '',
      min: scale?.min ?? 1,
      max: scale?.max ?? 5,
      minLabel: scale && !scale.options.length ? '' : (scale?.options[0] || ''),
      maxLabel: scale && !scale.options.length ? '' : (scale?.options.at(-1) || ''),
    });
  });
  const text = (key) => settings[key]?.textContent.trim() || TEXT[key] || '';
  return { settings, questions, text };
}

function requiredMark() {
  const mark = el('span', `${PREFIX}-required`);
  const star = el('span', '', '*');
  star.setAttribute('aria-hidden', 'true');
  mark.append(' ', star, el('span', `${PREFIX}-sr-only`, TEXT.requiredMark));
  return mark;
}

function choice(type, name, id, value, labelNodes, className) {
  const option = el('div', className);
  const input = el('input', `${PREFIX}-control`);
  input.type = type;
  input.name = name;
  input.id = id;
  input.value = value;
  const label = el('label', `${PREFIX}-option-label`);
  label.htmlFor = id;
  label.append(...labelNodes);
  option.append(input, label);
  return option;
}

function ratingOptions(question, name, idBase) {
  const scale = el('div', `${PREFIX}-scale`);
  const points = [];
  if (question.options.length) {
    question.options.forEach((option, i) => points.push({
      value: option.value, label: option.label, n: String(i + 1),
    }));
  } else {
    for (let n = question.min; n <= question.max; n += 1) {
      points.push({ value: String(n), n: String(n) });
    }
  }
  points.forEach((point, i) => {
    const nodes = [el('span', `${PREFIX}-scale-number`, point.n)];
    // the ends say what they mean; a named point says its name
    let meaning = point.label || '';
    if (!meaning && i === 0) meaning = question.minLabel;
    if (!meaning && i === points.length - 1) meaning = question.maxLabel;
    if (meaning) nodes.push(el('span', `${PREFIX}-sr-only`, ` ${meaning}`));
    const id = `${idBase}-${i}`;
    scale.append(choice('radio', name, id, point.value, nodes, `${PREFIX}-scale-point`));
  });
  const ends = el('div', `${PREFIX}-scale-ends`);
  ends.setAttribute('aria-hidden', 'true');
  const minLabel = question.minLabel || question.options[0]?.label || '';
  const maxLabel = question.maxLabel || question.options.at(-1)?.label || '';
  ends.append(el('span', '', minLabel), el('span', '', maxLabel));
  // the end labels line up under the first and last points
  const wrap = el('div', `${PREFIX}-scale-wrap`);
  wrap.append(...(minLabel || maxLabel ? [scale, ends] : [scale]));
  return wrap;
}

function buildQuestion(question, index, formId) {
  const name = `q${index + 1}`;
  const idBase = `${formId}-${name}`;
  const grouped = ['radio', 'checkbox', 'rating'].includes(question.type);
  const wrapper = el(grouped ? 'fieldset' : 'div', `${PREFIX}-question ${PREFIX}-${question.type}`);
  wrapper.dataset.name = name;
  const heading = el(grouped ? 'legend' : 'label', `${PREFIX}-label`);
  heading.id = `${idBase}-label`;
  heading.append(safeRichText(question.text));
  if (question.required) heading.append(requiredMark());
  const error = el('p', `${PREFIX}-error`);
  error.id = `${idBase}-error`;
  error.hidden = true;
  wrapper.append(heading);

  if (question.type === 'radio' || question.type === 'checkbox') {
    question.options.forEach((option, i) => {
      const id = `${idBase}-${i}`;
      wrapper.append(choice(question.type, name, id, option.value, [option.label], `${PREFIX}-option`));
    });
  } else if (question.type === 'rating') {
    wrapper.append(ratingOptions(question, name, idBase));
  } else {
    const input = el(question.type === 'textarea' ? 'textarea' : 'input', `${PREFIX}-input`);
    if (question.type === 'text') input.type = 'text';
    input.name = name;
    input.id = `${idBase}-input`;
    heading.htmlFor = input.id;
    if (question.placeholder) input.placeholder = question.placeholder;
    if (question.maxLength > 0) input.maxLength = question.maxLength;
    if (question.required) input.setAttribute('aria-required', 'true');
    wrapper.append(input);
  }
  wrapper.append(error);
  return wrapper;
}

/** The question's answer: '' or a list of values; null when the question has no controls. */
function answerOf(form, name) {
  const fields = [...form.querySelectorAll(`[name="${name}"]`)];
  if (!fields.length) return null;
  if (fields[0].type === 'radio' || fields[0].type === 'checkbox') {
    return fields.filter((f) => f.checked).map((f) => f.value);
  }
  return fields[0].value.trim();
}

/** The problem with an answer, or '' when it is fine. */
function problemOf(question, answer) {
  const empty = Array.isArray(answer) ? !answer.length : !answer;
  if (empty) return question.required ? (question.requiredMessage || TEXT.required) : '';
  if (typeof answer !== 'string') return '';
  const { maxLength } = question;
  if (maxLength > 0 && answer.length > maxLength) return TEXT.tooLong(maxLength);
  if (question.pattern) {
    try {
      if (!new RegExp(question.pattern).test(answer)) return question.patternMessage || TEXT.format;
    } catch (e) {
      // a pattern the browser cannot read checks nothing
    }
  }
  return '';
}

function showProblem(form, name, problem) {
  const wrapper = form.querySelector(`[data-name="${name}"]`);
  const error = wrapper.querySelector(`.${PREFIX}-error`);
  wrapper.classList.toggle(`${PREFIX}-invalid`, Boolean(problem));
  error.textContent = problem;
  error.hidden = !problem;
  wrapper.querySelectorAll(`.${PREFIX}-control, .${PREFIX}-input`).forEach((control) => {
    if (problem) {
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', error.id);
    } else {
      control.removeAttribute('aria-invalid');
      control.removeAttribute('aria-describedby');
    }
  });
}

/** The answers as the live survey form sends them. */
function packAnswers(form, questions) {
  return Object.fromEntries(questions.map((question, i) => {
    const answer = answerOf(form, `q${i + 1}`);
    let value = NO_RESPONSE;
    if (Array.isArray(answer)) {
      if (answer.length) value = answer.length === 1 ? answer[0] : answer;
    } else if (answer) value = answer;
    return [question.id, value];
  }));
}

function homeLink(settings) {
  const link = settings.home?.querySelector('a[href]');
  if (!link) return null;
  const home = el('a', `${PREFIX}-home`, link.textContent.trim() || 'Rewards Home');
  home.href = link.href;
  return home;
}

/** A message in place of the form (sent, ended, already answered, cannot load). */
function showMessage(block, message, { kind = 'info', focus = false } = {}) {
  const box = el('div', `${PREFIX}-message ${PREFIX}-message-${kind}`);
  box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  box.tabIndex = -1;
  box.append(el('p', `${PREFIX}-message-text`, message));
  block.querySelector(`.${PREFIX}-form`)?.remove();
  block.querySelector(`.${PREFIX}-message`)?.remove();
  block.prepend(box);
  if (focus) box.focus();
}

function buildForm(block, content, questions, programId) {
  uid += 1;
  const formId = `${PREFIX}-${uid}`;
  const form = el('form', `${PREFIX}-form`);
  form.noValidate = true;
  if (content.settings.intro) {
    const intro = el('div', `${PREFIX}-intro`);
    intro.append(...[...content.settings.intro.childNodes].map((n) => n.cloneNode(true)));
    form.append(intro);
  }
  questions.forEach((q, i) => form.append(buildQuestion(q, i, formId)));

  const status = el('p', `${PREFIX}-status`);
  status.setAttribute('role', 'status');
  const submit = el('button', `${PREFIX}-submit`, content.text('submit'));
  submit.type = 'submit';
  form.append(status, submit);

  // the summary over the submit button: the authored message when answers are missing, and how
  // many questions are left to fix
  const summarize = () => {
    const invalid = [...form.querySelectorAll(`.${PREFIX}-invalid`)];
    const missing = invalid.some((wrapper) => {
      const i = Number(wrapper.dataset.name.slice(1)) - 1;
      const answer = answerOf(form, wrapper.dataset.name);
      return questions[i].required && (Array.isArray(answer) ? !answer.length : !answer);
    });
    status.textContent = invalid.length
      ? `${missing ? `${content.text('error')} ` : ''}${TEXT.invalidCount(invalid.length)}` : '';
    status.classList.toggle(`${PREFIX}-status-error`, invalid.length > 0);
    return invalid;
  };

  // an answer clears its error as soon as it is fixed
  form.addEventListener('change', (e) => {
    const wrapper = e.target.closest(`.${PREFIX}-question.${PREFIX}-invalid`);
    if (!wrapper) return;
    const i = Number(wrapper.dataset.name.slice(1)) - 1;
    const { name } = wrapper.dataset;
    showProblem(form, name, problemOf(questions[i], answerOf(form, name)));
    summarize();
  });

  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    questions.forEach((q, i) => showProblem(form, `q${i + 1}`, problemOf(q, answerOf(form, `q${i + 1}`))));
    const invalid = summarize();
    if (invalid.length) {
      invalid[0].querySelector(`.${PREFIX}-control, .${PREFIX}-input`)?.focus();
      return;
    }
    // one submission at a time; aria-disabled keeps the focus on the button while it sends
    sending = true;
    submit.setAttribute('aria-disabled', 'true');
    status.classList.remove(`${PREFIX}-status-error`);
    status.textContent = TEXT.sending;
    try {
      await submitSurvey({ programId, answers: packAnswers(form, questions) });
      showMessage(block, content.text('success'), { kind: 'success', focus: true });
      // survey points may change the balance in the header
      window.dispatchEvent(new CustomEvent(BALANCE_EVENT));
    } catch (error) {
      if (error.kind === 'submitted') {
        showMessage(block, content.text('completed'), { focus: true });
        return;
      }
      status.textContent = error.kind === 'network'
        ? content.text('failure') : (error.userMessage || content.text('failure'));
      status.classList.add(`${PREFIX}-status-error`);
    } finally {
      sending = false;
      submit.removeAttribute('aria-disabled');
    }
  });
  return form;
}

/**
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const content = readContent(block);
  const authoredProgram = content.settings.program?.textContent.trim() || '';
  const home = homeLink(content.settings);
  block.replaceChildren(...[home].filter(Boolean));
  block.classList.add(`${PREFIX}-loading`);
  block.setAttribute('aria-busy', 'true');

  // not awaited: the rest of the page carries on loading while the survey is read
  surveyDetails({ programId: authoredProgram })
    .then((details) => {
      if (details.status === 'expired') return showMessage(block, content.text('expired'));
      if (details.status === 'completed') return showMessage(block, content.text('completed'));
      const questions = details.questions.length ? details.questions : content.questions;
      if (!questions.length) return showMessage(block, TEXT.unavailable, { kind: 'error' });
      const programId = details.programId || authoredProgram;
      return block.prepend(buildForm(block, content, questions, programId));
    })
    .catch(() => {
      // the details cannot be read: the authored questions still let the member answer (the
      // service refuses a second answer); without them there is nothing to show
      if (!content.questions.length) {
        showMessage(block, TEXT.unavailable, { kind: 'error' });
        return;
      }
      block.prepend(buildForm(block, content, content.questions, authoredProgram));
    })
    .finally(() => {
      block.classList.remove(`${PREFIX}-loading`);
      block.removeAttribute('aria-busy');
    });
}
