/*
 * Survey API for the survey block: the survey's details (status and questions), whether the
 * member already answered it, and sending the answers.
 *
 * Two modes, picked by the page metadata `ugc-api` (mock on local and *.aem.page previews, live
 * everywhere else, when the setting is missing), as in ugc-api.js:
 *   mock - same response shapes as the live service, read from /mocks/survey-*.json. Preview
 *          parameters: `?survey=expired|completed|error` (details), `?survey=submit-error`
 *          (sending fails), `?survey=submitted` (the service says it was already answered),
 *          `?survey=authored` (no questions in the details: the authored ones show) and
 *          `?survey=all-types` (every question type, a rating scale included).
 *   live - calls the brandsite-api middleware; `ugc-api-base` (page metadata) is its base URL.
 *
 * Live endpoints, as used by www.newport-pleasure.com (responses wrapped in `data`):
 *   GET  /ugc/fetch-survey-details { resourcePath } -> [{ title, subTitle, status ("Completed"
 *        once answered), ctaLink, surveyImg, ... }]. The survey's questions are expected in the
 *        same entry (`questions`, see normalizeQuestion); until the service sends them the
 *        authored questions show.
 *   GET  /common/get-survey-count { programId, resourcePath } -> { count } (> 0: answered)
 *   POST /ugc/survey-add { programId, pagePath, content, isAnonymousSurvey } -> { success }
 *        `content` is the answers as a JSON string keyed by question: one value, a list for
 *        several, "No response" when left blank (as the live survey form sends them).
 * The question fields and the expiry fields (endDate, status "Expired") are not in the live
 * site's script: confirm them with the service before switching a page to live.
 */

import { getMetadata } from './aem.js';
import { resourcePathFor } from './ugc-api.js';

const MOCK_PATH = '/mocks';
const PREVIEW_HOST = /^(localhost|127\.0\.0\.1)$|\.(aem|hlx)\.page$/;
const MOCK_DONE_KEY = 'survey-mock-done';
export const NO_RESPONSE = 'No response';
export const QUESTION_TYPES = ['radio', 'checkbox', 'text', 'textarea', 'rating'];

function mode() {
  const setting = (getMetadata('ugc-api') || '').trim().toLowerCase();
  if (setting === 'live' || setting === 'mock') return setting;
  return PREVIEW_HOST.test(window.location.hostname) ? 'mock' : 'live';
}

function preview() {
  return mode() === 'live' ? '' : (new URLSearchParams(window.location.search).get('survey') || '');
}

async function loadMock(file) {
  const resp = await fetch(`${MOCK_PATH}/${file}`);
  if (!resp.ok) throw new Error(`mock ${file} ${resp.status}`);
  const json = await resp.json();
  return json?.data ?? json;
}

async function callLive(path, { params = {}, body } = {}) {
  const base = getMetadata('ugc-api-base') || window.location.origin;
  const url = new URL(path.replace(/^\//, ''), `${base.replace(/\/$/, '')}/`);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  });
  const resp = await fetch(url, {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  if (!resp.ok) {
    const error = new Error(`${path} ${resp.status}`);
    error.status = resp.status;
    throw error;
  }
  const json = await resp.json();
  return json?.data ?? json;
}

// the survey answered in this browser session (mock): a reload shows it as completed
function mockDone(key) {
  try {
    return JSON.parse(sessionStorage.getItem(MOCK_DONE_KEY) || '[]').includes(key);
  } catch (e) {
    return false;
  }
}

function rememberMockDone(key) {
  try {
    const done = JSON.parse(sessionStorage.getItem(MOCK_DONE_KEY) || '[]');
    if (!done.includes(key)) sessionStorage.setItem(MOCK_DONE_KEY, JSON.stringify([...done, key]));
  } catch (e) {
    // storage unavailable: the mock forgets the answer on reload
  }
}

const TYPE_ALIASES = {
  single: 'radio',
  'single-choice': 'radio',
  radio: 'radio',
  multiple: 'checkbox',
  'multiple-choice': 'checkbox',
  checkbox: 'checkbox',
  text: 'text',
  'free-text': 'text',
  textarea: 'textarea',
  'long-text': 'textarea',
  rating: 'rating',
  'rating-scale': 'rating',
  scale: 'rating',
};

/** "Single Choice" -> "radio"; an unknown type is free text. */
export function questionType(value) {
  const key = String(value || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  return TYPE_ALIASES[key] || 'text';
}

const number = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

/**
 * A question of the service's schema, in the block's shape:
 * { id, text, type, required, options: [{ value, label }], placeholder, maxLength, pattern,
 *   patternMessage, requiredMessage, min, max, minLabel, maxLabel }
 */
function normalizeQuestion(q, index) {
  const type = questionType(q?.type ?? q?.inputType);
  const options = (q?.options || q?.answers || []).map((option) => {
    const label = typeof option === 'object' ? (option.label ?? option.text ?? option.value) : option;
    const value = typeof option === 'object' ? (option.value ?? option.id ?? label) : option;
    return { label: String(label ?? ''), value: String(value ?? '') };
  }).filter((option) => option.label);
  const validation = q?.validation || {};
  return {
    id: String(q?.id ?? q?.name ?? `Question ${index + 1}`),
    text: String(q?.text ?? q?.question ?? q?.label ?? ''),
    type,
    required: Boolean(q?.required ?? validation.required),
    options,
    placeholder: String(q?.placeholder ?? ''),
    maxLength: number(q?.maxLength ?? validation.maxLength, 0),
    pattern: String(q?.pattern ?? validation.pattern ?? ''),
    patternMessage: String(q?.patternMessage ?? validation.patternMessage ?? ''),
    requiredMessage: String(q?.requiredMessage ?? validation.requiredMessage ?? ''),
    min: number(q?.min ?? q?.scale?.min, 1),
    max: number(q?.max ?? q?.scale?.max, 5),
    minLabel: String(q?.minLabel ?? q?.scale?.minLabel ?? ''),
    maxLabel: String(q?.maxLabel ?? q?.scale?.maxLabel ?? ''),
  };
}

function statusOf(entry) {
  const status = String(entry?.status || '').trim().toLowerCase();
  if (status === 'completed' || status === 'submitted') return 'completed';
  if (['expired', 'closed', 'ended', 'inactive'].includes(status)) return 'expired';
  const end = entry?.endDate ? new Date(entry.endDate) : null;
  if (end && !Number.isNaN(end.getTime()) && end < new Date()) return 'expired';
  return 'open';
}

/**
 * The survey of this page: its status and, when the service sends them, its questions.
 * Rejects when the details cannot be read.
 * @param {{programId: string}} survey
 * @returns {Promise<{status: 'open'|'completed'|'expired', title: string, programId: string,
 *   questions: Array<object>}>} questions is empty when the service sends none
 */
export async function surveyDetails({ programId }) {
  const resourcePath = resourcePathFor();
  const view = preview();
  let entries;
  let count = 0;
  if (mode() === 'live') {
    const [details, answered] = await Promise.all([
      callLive('/ugc/fetch-survey-details', { params: { resourcePath } }),
      // a failed count does not block the survey: the service still refuses a second answer
      programId
        ? callLive('/common/get-survey-count', { params: { programId, resourcePath } }).catch(() => null)
        : null,
    ]);
    entries = details;
    count = number(answered?.count, 0);
  } else {
    if (view === 'error') throw new Error('mock survey details error');
    const file = {
      expired: 'survey-details-expired.json',
      'all-types': 'survey-details-all-types.json',
      authored: 'survey-details-authored.json',
    }[view] || 'survey-details.json';
    entries = await loadMock(file);
    if (view === 'completed' || mockDone(resourcePath)) count = 1;
  }
  const list = Array.isArray(entries) ? entries : [entries].filter(Boolean);
  // the entry of this page (the service may list several surveys)
  const page = resourcePath.replace(/^\/content\/newport\/en/, '');
  const entry = list.find((e) => [e?.resourcePath, e?.pagePath, e?.ctaLink]
    .some((path) => path && String(path).replace(/\.html$/, '').endsWith(page)))
    || (list.length === 1 ? list[0] : null);
  let status = statusOf(entry);
  if (count > 0 && status === 'open') status = 'completed';
  return {
    status,
    title: String(entry?.title || ''),
    programId: String(entry?.programId || ''),
    questions: (entry?.questions || []).map(normalizeQuestion).filter((q) => q.text),
  };
}

/**
 * Sends the answers. Resolves when they were received; rejects otherwise, with
 * `kind` 'submitted' when the survey was already answered, 'network' when the service could
 * not be reached and 'error' for anything else (`userMessage` when the service says why).
 * @param {{programId: string, answers: Object<string, string|string[]>}} submission
 */
export async function submitSurvey({ programId, answers }) {
  const pagePath = resourcePathFor();
  const body = {
    programId,
    pagePath,
    content: JSON.stringify(answers),
    isAnonymousSurvey: 'false',
  };
  let result;
  try {
    if (mode() === 'live') {
      result = await callLive('/ugc/survey-add', { body });
    } else {
      const view = preview();
      if (view === 'submit-error') {
        const error = new TypeError('Failed to fetch');
        throw error;
      }
      result = await loadMock(view === 'submitted' ? 'survey-add-submitted.json' : 'survey-add.json');
      // eslint-disable-next-line no-console
      console.info('survey (mock): survey-add', body);
    }
  } catch (cause) {
    const error = new Error(cause?.message || 'survey-add failed');
    // fetch rejects with a TypeError when the request never reached the service
    error.kind = cause instanceof TypeError ? 'network' : 'error';
    throw error;
  }
  if (!result?.success) {
    const message = String(result?.errorMessage || result?.message || '');
    const error = new Error(message || 'survey-add failed');
    error.kind = /already|duplicate|submitted|completed/i.test(`${result?.errorCode} ${message}`)
      ? 'submitted' : 'error';
    if (message) error.userMessage = message;
    throw error;
  }
  if (mode() !== 'live') rememberMockDone(pagePath);
}
