/*
 * rewards-redeem: the redeem page of one reward (mobile coupon, digital gift card, ...). The
 * reward, its values and the member's points come from the rewards service
 * (scripts/rewards-api.js); the block only holds the authored text, so one block serves every
 * redeem page.
 *
 * The reward is the one in the page address (`?id=7264`), as linked from rewards-catalog.
 *
 * Content model: one row per view, labelled in a first column (Reward, Confirmation, Success,
 * Error, SMS Sign-up) so rows can be left out or reordered; unlabelled rows are read in this
 * order (keep a row, even empty, so the ones after it stay in place):
 *   1. reward       ### Coupon Value                       value list label
 *                   (paragraphs)                           instructions ("Follow instructions...")
 *                   **Redeem**                             button label
 *   2. confirm      ## You are about to redeem...
 *                   Once you confirm, go to coupons...
 *                   **Confirm & Redeem**
 *   3. success      ## All set!
 *                   (paragraphs)
 *                   [links]                                a bold link is the main action
 *   4. error        ## Sorry! An error occured!            the service's message replaces it
 *                   [links]
 *   5. sms          ### Get texts from newport             mobile coupon page only, optional:
 *                   Enter your mobile number...            the SMS sign-up after redeeming
 *                   I certify ... [Text Messaging Terms]   consent (the last paragraph, with
 *                   **Subscribe**                          its links), then the button label
 *
 * After redeeming, by reward type, as the live site fulfils them:
 *   digital item   the e-code from the member's fulfilments (looked up for a few seconds), to
 *                  copy; the authored email notice either way
 *   mobile coupon  View Coupon in Mobile Wallet (the live site's coupon wallet, where the
 *                  barcode is shown in store) and, when the member gets no texts yet, the SMS
 *                  sign-up
 *
 * Redeeming, as on the live site, is one request for every reward type; the rewards service
 * fulfils it by type (the gift card's email, the mobile coupon in Coupons). Confirm & Redeem
 * sends it once: the first tap locks the popup until the service answers, taps right after the
 * popup opens are ignored (the second tap of a double-tap on Redeem), and after a success the
 * page cannot redeem again. "All set!" shows a receipt (reward, points, remaining balance, date)
 * and the claim details of the reward type (below); a failure says what to
 * do next: earn more points, pick another reward, sign in again, check the redemption history
 * after a dropped connection, or try again.
 */

import {
  catalog, fulfilledCode, membership, openCouponWallet, redeem, reward, isMock, smsOptIn,
  textSubscription, DEFAULT_ERROR,
} from '../../scripts/rewards-api.js';
import createRewardsDialog from '../../scripts/rewards-dialog.js';
import { loginUrl } from '../../scripts/secure-guard.js';
import {
  el, formatPoints, isCouponGroup, isLabelParagraph, isLinkParagraph, labelledRow, pointsLine,
  redeemPage, rewardImage, safeRichText, CATALOG_PAGE, POINTS_LABEL,
} from '../../scripts/rewards-ui.js';

const PREFIX = 'rewards-redeem';
const PLACEHOLDER = 'Select...';
const OPTION_ERROR = 'Your request couldn\'t be processed. Please try again later';
// taps on Confirm & Redeem this soon after the popup opens are the rest of a double-tap on Redeem
const OPEN_GUARD_MS = 600;
const EARN_PAGE = '/secure/rewards/earn';
// the live SMS sign-up's messages (secure/sms.html, cmp-sms-opt-in-two)
const SMS_TEXT = {
  phoneLabel: 'Mobile Phone Number',
  phoneError: 'Please provide a valid phone number in xxx-xxx-xxxx format.',
  consentError: 'Please confirm you agree to receive text messages.',
  submitError: 'There was an error submitting the phone number. Please try again.',
  success: 'Thanks, we\'ll drop you a text!',
  already: 'Thanks, You\'re already signed up for texts.',
};
const PHONE_PATTERN = /^\d{3}-\d{3}-\d{4}$/;
const HISTORY_PAGE = '/secure/rewards/redemption-history';

/*
 * What a failed redeem tells the member, by kind (scripts/rewards-api.js redeem()). The heading
 * is the service's message when it sends one (as on the live site), else the authored error
 * heading or the one here. `retry` offers a way back to the reward (Try Again, or the label
 * given; `valuesOnly` when that only helps a reward with several values); never after a dropped
 * connection or an expired session, where the redeem may have gone through or cannot be sent.
 */
const FAILURES = {
  points: {
    text: 'You don\'t have enough points for this value yet. Earn more with pack codes and activities, or choose a lower value.',
    action: { label: 'Earn More Points', href: EARN_PAGE },
    // a lower value may still be in reach (only when the reward has values)
    retry: 'Choose Another Value',
    valuesOnly: true,
  },
  stock: {
    text: 'This reward isn\'t available right now. No points were taken. Choose another reward or check back later.',
    action: { label: 'Choose Another Reward', href: CATALOG_PAGE },
    retry: 'Choose Another Value',
    valuesOnly: true,
  },
  session: {
    heading: 'Your session has expired',
    text: 'For your security you were signed out. No points were taken. Sign in again to redeem this reward.',
    // the login page brings the member back to this reward
    action: { label: 'Sign In', href: () => loginUrl(window.location) },
  },
  network: {
    heading: 'We couldn\'t confirm your redemption',
    text: 'The connection dropped before we heard back, so your reward may still be on its way. Check your redemption history before you try again.',
    action: { label: 'Redemption History', href: HISTORY_PAGE },
  },
  offline: {
    heading: 'You\'re offline',
    text: 'Nothing was redeemed. Check your connection, then try again.',
    retry: true,
  },
  server: {
    text: 'Nothing was redeemed. Please try again in a few minutes.',
    retry: true,
  },
};
let uid = 0;

/**
 * Splits one authored row (or the content cell of a labelled row) into heading, text paragraphs,
 * button label and links.
 */
function readRow(row, { cell: given = null } = {}) {
  const parts = {
    heading: null, paragraphs: [], label: '', links: [],
  };
  const cell = given || [...row.children].find((child) => child.textContent.trim()) || row;
  [...cell.children].forEach((child) => {
    if (/^H[1-6]$/.test(child.tagName)) {
      if (!parts.heading) parts.heading = child.textContent.trim();
    } else if (child.tagName === 'P' && isLabelParagraph(child)) {
      parts.label = child.textContent.trim();
    } else if (child.tagName === 'P' && isLinkParagraph(child)) {
      const a = child.querySelector('a[href]');
      parts.links.push({ link: a, primary: Boolean(a.closest('strong')) || a.classList.contains('primary') });
    } else if (child.textContent.trim()) {
      parts.paragraphs.push(child);
    }
  });
  return parts;
}

// row labels (as labelKey makes them) -> views
const ROW_LABELS = {
  reward: 'reward',
  confirmation: 'confirm',
  confirm: 'confirm',
  success: 'success',
  'all-set': 'success',
  error: 'failure',
  failure: 'failure',
  'sms-sign-up': 'sms',
  'sms-signup': 'sms',
  sms: 'sms',
};
const ORDER = ['reward', 'confirm', 'success', 'failure', 'sms'];

/** Labelled rows by their label; unlabelled ones in order. Missing views use the defaults. */
function readContent(block) {
  const views = {};
  const unlabelled = [];
  [...block.children].forEach((row) => {
    const match = labelledRow(row, ROW_LABELS);
    if (match) views[match.part] = readRow(row, { cell: match.cell });
    else unlabelled.push(readRow(row));
  });
  // unlabelled rows fill the views not labelled, in the authored order
  ORDER.filter((view) => !views[view]).forEach((view) => {
    if (unlabelled.length) views[view] = unlabelled.shift();
  });
  const empty = {
    heading: null, paragraphs: [], label: '', links: [],
  };
  return {
    reward: views.reward || empty,
    confirm: views.confirm || empty,
    success: views.success || empty,
    failure: views.failure || empty,
    // mobile coupons only, optional: the SMS sign-up (heading, intro, consent, button label)
    sms: views.sms && views.sms.paragraphs.length ? views.sms : null,
  };
}

function textBlock(className, paragraphs) {
  if (!paragraphs.length) return null;
  const node = el('div', className);
  node.append(...paragraphs);
  return node;
}

function serviceText(className, html) {
  if (!html) return null;
  // reward descriptions come from the rewards service as rich text: keep its formatting only
  const node = el('div', className);
  node.append(safeRichText(html));
  return node;
}

function actionLinks(links) {
  if (!links.length) return null;
  const list = el('div', `${PREFIX}-links`);
  const seen = new Set();
  links.forEach(({
    link, href = link?.getAttribute('href'), label = link?.textContent.trim(), primary,
  }) => {
    const path = new URL(href, window.location.href).pathname.replace(/\.html$/, '');
    if (seen.has(path)) return;
    seen.add(path);
    const a = el('a', `${PREFIX}-link`);
    a.setAttribute('href', href);
    a.textContent = label;
    a.classList.toggle(`${PREFIX}-link-primary`, Boolean(primary));
    list.append(a);
  });
  return list;
}

function media(item, { eager = false } = {}) {
  const box = el('div', `${PREFIX}-media`);
  if (item.image) {
    const img = rewardImage(item.image, item.title, { eager });
    if (eager) img.fetchPriority = 'high';
    box.append(img);
  }
  return box;
}

/** The reward view: image, name, points, the value list and the Redeem button. */
function buildReward(item, content, points) {
  const view = el('div', `${PREFIX}-view ${PREFIX}-reward`);
  const details = el('div', `${PREFIX}-details`);
  details.append(
    el('h1', `${PREFIX}-title`, item.title),
    pointsLine({ points: item.points, startingAt: item.options.length > 1 }, { prefix: PREFIX, className: `${PREFIX}-cost` }),
  );

  let select = null;
  let optionError = null;
  if (item.options.length) {
    uid += 1;
    const field = el('div', `${PREFIX}-value`);
    const label = el('label', `${PREFIX}-value-label`, content.reward.heading || 'Value');
    label.htmlFor = `${PREFIX}-value-${uid}`;
    select = el('select', `${PREFIX}-select`);
    select.id = label.htmlFor;
    const placeholder = el('option', '', PLACEHOLDER);
    placeholder.value = '';
    placeholder.selected = true;
    placeholder.hidden = true;
    select.append(placeholder);
    item.options.forEach((option, i) => {
      const node = el('option', '', option.text);
      node.value = String(i);
      // as on the live site, values above the member's balance cannot be picked
      node.disabled = option.points > points;
      select.append(node);
    });
    optionError = el('p', `${PREFIX}-value-error`, OPTION_ERROR);
    optionError.hidden = true;
    optionError.setAttribute('role', 'alert');
    field.append(label, select, optionError);
    details.append(field);
  }

  details.append(...[
    serviceText(`${PREFIX}-description`, item.description),
    serviceText(`${PREFIX}-description`, item.shortLegalDescription),
    serviceText(`${PREFIX}-description`, item.shortDescription),
    textBlock(`${PREFIX}-instructions`, content.reward.paragraphs),
  ].filter(Boolean));

  const button = el('button', `${PREFIX}-button`, content.reward.label || 'Redeem');
  button.type = 'button';
  // without a value list the reward itself is redeemed, which needs its id from the service
  button.disabled = item.points > points || Boolean(select) || (!select && !item.externalId);
  details.append(el('div', `${PREFIX}-actions`));
  details.lastElementChild.append(button);
  const disclaimer = serviceText(`${PREFIX}-disclaimer`, item.legalDescription);
  if (disclaimer) details.append(disclaimer);

  view.append(media(item, { eager: true }), details);
  return {
    view, button, select, optionError,
  };
}

/** The confirmation popup: heading, image, the chosen value, its points and Confirm & Redeem. */
function buildConfirm(item, content) {
  const heading = el('h2', `${PREFIX}-heading`, content.confirm.heading || 'You are about to redeem...');
  const title = el('p', `${PREFIX}-title`);
  const amount = el('p', `${PREFIX}-amount`);
  const amountPoints = el('span', `${PREFIX}-amount-points`);
  amount.append(amountPoints, el('span', `${PREFIX}-amount-label`, POINTS_LABEL));
  const button = el('button', `${PREFIX}-button`, content.confirm.label || 'Confirm & Redeem');
  button.type = 'button';
  // read out while the request runs; the button keeps its label, as on the live site
  const status = el('p', `${PREFIX}-status`);
  status.setAttribute('role', 'status');
  const text = textBlock(`${PREFIX}-text`, content.confirm.paragraphs);
  const panel = el('div', `${PREFIX}-confirm`);
  panel.append(...[
    heading, media(item), title, amount, text, el('div', `${PREFIX}-actions`), status,
  ].filter(Boolean));
  panel.querySelector(`.${PREFIX}-actions`).append(button);
  const popup = createRewardsDialog({
    prefix: PREFIX, content: [panel], labelledBy: heading, bottomGap: 10,
  });
  // the chosen value and its points describe the dialog
  uid += 1;
  title.id = `${PREFIX}-confirm-title-${uid}`;
  amount.id = `${PREFIX}-confirm-amount-${uid}`;
  popup.dialog.setAttribute('aria-describedby', `${title.id} ${amount.id}`);
  let openedAt = 0;
  const justOpened = () => performance.now() - openedAt < OPEN_GUARD_MS;
  // taps that arrive too soon after opening belong to the tap that opened the popup: they must
  // not confirm, close it or follow a link in it (the footer copy has some)
  popup.dialog.addEventListener('click', (event) => {
    if (!justOpened()) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  return {
    popup,
    button,
    justOpened,
    setBusy: (busy) => {
      popup.setBusy(busy);
      button.disabled = busy;
      button.setAttribute('aria-busy', String(busy));
      status.textContent = busy ? 'Redeeming, please wait.' : '';
    },
    show: (selection) => {
      title.textContent = selection.label;
      amountPoints.textContent = formatPoints(selection.points);
      button.disabled = false;
      openedAt = performance.now();
      popup.open();
    },
  };
}

/** One "label: value" line of the receipt; nothing when the value is empty. */
function receiptLine(list, label, value) {
  if (value === '' || value === null || value === undefined) return null;
  const term = el('dt', `${PREFIX}-receipt-label`, label);
  const detail = el('dd', `${PREFIX}-receipt-value`, String(value));
  list.append(term, detail);
  return detail;
}

/** A code to copy, with its label. */
function codeBox(code) {
  const box = el('div', `${PREFIX}-claim`);
  box.append(el('p', `${PREFIX}-claim-label`, 'Your code'), el('p', `${PREFIX}-claim-code`, code));
  if (navigator.clipboard) {
    const copy = el('button', `${PREFIX}-claim-copy`, 'Copy Code');
    copy.type = 'button';
    copy.addEventListener('click', () => {
      navigator.clipboard.writeText(code)
        .then(() => { copy.textContent = 'Copied'; })
        .catch(() => { copy.textContent = 'Copy Code'; });
    });
    box.append(copy);
  }
  return box;
}

/**
 * The digital item's code, once the service has fulfilled it: a status line while it is looked
 * up, then the code, or nothing (the email notice stays) when it does not come.
 * @param {Promise<string>} lookup
 */
function fulfilledCodeBox(lookup) {
  const slot = el('div', `${PREFIX}-claim-slot`);
  slot.setAttribute('aria-live', 'polite');
  const waiting = el('p', `${PREFIX}-claim-waiting`, 'Getting your code…');
  slot.append(waiting);
  lookup.then((code) => {
    if (code) slot.replaceChildren(codeBox(code));
    else slot.remove();
  });
  return slot;
}

/** View Coupon in Mobile Wallet: opens the member's coupons, once per tap. */
function walletButton(fallback) {
  const box = el('div', `${PREFIX}-wallet`);
  const button = el('button', `${PREFIX}-button ${PREFIX}-wallet-button`, 'View Coupon in Mobile Wallet');
  button.type = 'button';
  const error = el('p', `${PREFIX}-wallet-error`, 'We couldn\'t open your coupons right now. Please use Go to coupons below.');
  error.setAttribute('role', 'alert');
  error.hidden = true;
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    const opened = await openCouponWallet(fallback);
    if (!opened) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      error.hidden = false;
    }
  });
  box.append(button, error);
  return box;
}

/** "xxx-xxx-xxxx" as the member types digits, as the live sign-up formats the number. */
function formatPhone(value) {
  let digits = value.replace(/\D/g, '');
  // +1 (555) 123-4567 pasted or autofilled: the country code is not part of the number
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  digits = digits.slice(0, 10);
  return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)].filter(Boolean).join('-');
}

/**
 * The SMS sign-up after redeeming a mobile coupon, as the live SMS sign-up: a member who already
 * gets texts is told so; anyone else can give a number and agree to the authored consent.
 * @param {{heading: string, paragraphs: Element[], label: string}} parts
 */
function smsSignup(parts) {
  const box = el('div', `${PREFIX}-sms`);
  uid += 1;
  const headingId = `${PREFIX}-sms-heading-${uid}`;
  const heading = el('h3', `${PREFIX}-sms-heading`, parts.heading || 'Get texts from newport');
  heading.id = headingId;
  // the message replaces the form: it is announced, and takes the focus when the member was in
  // the form (disabling Subscribe while sending drops its focus, so the caller says so)
  const done = (message, { focus = false } = {}) => {
    const note = el('p', `${PREFIX}-sms-message`, message);
    note.setAttribute('role', 'status');
    note.tabIndex = -1;
    box.replaceChildren(heading, note);
    if (focus) note.focus();
  };

  // one paragraph is the consent; with more, the first is the intro and the last the consent
  const paragraphs = parts.paragraphs.length > 1 ? parts.paragraphs : [null, ...parts.paragraphs];
  const [intro, ...rest] = paragraphs;
  const consentText = rest[rest.length - 1];
  const form = el('form', `${PREFIX}-sms-form`);
  form.noValidate = true;
  form.setAttribute('aria-labelledby', headingId);
  const phoneId = `${PREFIX}-sms-phone-${uid}`;
  const label = el('label', `${PREFIX}-sms-label`, SMS_TEXT.phoneLabel);
  label.htmlFor = phoneId;
  const phone = el('input', `${PREFIX}-sms-phone`);
  Object.assign(phone, {
    id: phoneId,
    type: 'tel',
    name: 'phone',
    placeholder: 'xxx-xxx-xxxx',
    autocomplete: 'tel-national',
    required: true,
  });
  phone.setAttribute('inputmode', 'numeric');
  const phoneError = el('p', `${PREFIX}-sms-error`, SMS_TEXT.phoneError);
  phoneError.id = `${phoneId}-error`;
  phoneError.hidden = true;
  phone.setAttribute('aria-describedby', phoneError.id);
  phone.addEventListener('input', () => {
    phone.value = formatPhone(phone.value);
    if (PHONE_PATTERN.test(phone.value)) {
      phoneError.hidden = true;
      phone.removeAttribute('aria-invalid');
    }
  });

  const consent = el('label', `${PREFIX}-sms-consent`);
  const agree = el('input', `${PREFIX}-sms-agree`);
  Object.assign(agree, { type: 'checkbox', name: 'consent', required: true });
  const consentCopy = el('span', `${PREFIX}-sms-consent-text`);
  if (consentText) consentCopy.append(...[...consentText.cloneNode(true).childNodes]);
  // the terms open beside the page: following them must not lose the redeem result
  consentCopy.querySelectorAll('a[href]').forEach((a) => {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  });
  consent.append(agree, consentCopy);
  const consentError = el('p', `${PREFIX}-sms-error`, SMS_TEXT.consentError);
  consentError.hidden = true;
  agree.addEventListener('change', () => { if (agree.checked) consentError.hidden = true; });

  const submitError = el('p', `${PREFIX}-sms-error`, SMS_TEXT.submitError);
  submitError.setAttribute('role', 'alert');
  submitError.hidden = true;
  const submit = el('button', `${PREFIX}-button ${PREFIX}-sms-submit`, parts.label || 'Subscribe');
  submit.type = 'submit';

  form.append(...[
    intro ? el('p', `${PREFIX}-sms-intro`, intro.textContent.trim()) : null,
    label, phone, phoneError, consent, consentError, submitError, submit,
  ].filter(Boolean));

  let sending = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;
    const phoneOk = PHONE_PATTERN.test(phone.value);
    phoneError.hidden = phoneOk;
    phone.toggleAttribute('aria-invalid', !phoneOk);
    consentError.hidden = agree.checked;
    if (!phoneOk) { phone.focus(); return; }
    if (!agree.checked) { agree.focus(); return; }
    sending = true;
    const hadFocus = form.contains(document.activeElement);
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
    submitError.hidden = true;
    const ok = await smsOptIn(phone.value).catch(() => false);
    if (ok) {
      done(SMS_TEXT.success, { focus: hadFocus });
      return;
    }
    sending = false;
    submit.disabled = false;
    submit.removeAttribute('aria-busy');
    submitError.hidden = false;
    // back to the button that was pressed, so the member can try again from there
    if (hadFocus) submit.focus();
  });

  box.append(heading);
  // as on the live site, a status that cannot be read shows the sign-up
  textSubscription().catch(() => false).then((subscribed) => {
    if (subscribed) done(SMS_TEXT.already);
    else box.append(form);
  });
  return box;
}

/** "All set!": the chosen value, the receipt, any claim details, the instructions and links. */
function buildSuccess(item, parts, smsParts) {
  const coupon = isCouponGroup(item.group);
  const view = el('div', `${PREFIX}-view ${PREFIX}-result ${PREFIX}-success`);
  view.hidden = true;
  const heading = el('h2', `${PREFIX}-heading`, parts.heading || 'All set!');
  heading.tabIndex = -1;
  const title = el('p', `${PREFIX}-title`);
  const details = el('div', `${PREFIX}-details`);
  view.append(heading, media(item), details);
  return {
    view,
    /**
     * @param {{label: string, points: number}} selection
     * @param {object} claim
     * @param {Promise<number>} remaining The balance after redeeming
     * @param {Promise<string>} [code] The digital item's code, being looked up
     */
    show: (selection, claim, remaining, code) => {
      title.textContent = selection.label;
      const receipt = el('dl', `${PREFIX}-receipt`);
      receiptLine(receipt, 'Reward', item.title);
      receiptLine(receipt, 'Points redeemed', `${formatPoints(selection.points)} ${POINTS_LABEL}`);
      const balance = receiptLine(receipt, 'Remaining balance', '…');
      remaining.then((points) => {
        // no balance to show (it could not be read before or after redeeming): no line
        if (points === null || !Number.isFinite(points)) {
          balance.previousElementSibling?.remove();
          balance.remove();
          return;
        }
        balance.textContent = `${formatPoints(points)} ${POINTS_LABEL}`;
      });
      receiptLine(receipt, 'Date', new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }));
      receiptLine(receipt, 'Confirmation', claim.confirmation);
      const email = claim.email
        ? el('p', `${PREFIX}-claim-email`, `A confirmation email is on its way to ${claim.email}.`) : null;
      // the authored "Go to coupons" link is where the wallet button falls back to on previews
      const couponsLink = parts.links.find(({ primary }) => primary)?.link?.getAttribute('href');
      details.replaceChildren(...[
        title,
        receipt,
        // a code in the redeem answer itself, else the one from the fulfilment
        claim.code ? codeBox(claim.code) : null,
        !claim.code && code ? fulfilledCodeBox(code) : null,
        email,
        textBlock(`${PREFIX}-text`, parts.paragraphs.map((p) => p.cloneNode(true))),
        coupon ? walletButton(couponsLink || undefined) : null,
        actionLinks(parts.links),
        coupon && smsParts ? smsSignup(smsParts) : null,
      ].filter(Boolean));
      view.hidden = false;
      heading.focus({ preventScroll: true });
    },
  };
}

/** The label of the way back to the reward after this failure, or '' when there is none. */
function canRetry(failure, hasValues) {
  if (!failure.retry || (failure.valuesOnly && !hasValues)) return '';
  return failure.retry === true ? 'Try Again' : failure.retry;
}

/** The error view: what went wrong, what to do next, and Try Again when that is safe. */
function buildFailure(item, parts) {
  const hasValues = item.options.length > 0;
  const view = el('div', `${PREFIX}-view ${PREFIX}-result ${PREFIX}-error`);
  view.hidden = true;
  const heading = el('h2', `${PREFIX}-heading`);
  heading.tabIndex = -1;
  const title = el('p', `${PREFIX}-title`);
  const guidance = el('p', `${PREFIX}-guidance`);
  const retry = el('button', `${PREFIX}-button ${PREFIX}-retry`, 'Try Again');
  retry.type = 'button';
  const details = el('div', `${PREFIX}-details`);
  view.append(heading, media(item), details);
  return {
    view,
    retry,
    /**
     * @param {{label: string}} selection
     * @param {{kind: string, errorMessage?: string}} result
     */
    show: (selection, result) => {
      const failure = FAILURES[result.kind] || FAILURES.server;
      const retryLabel = canRetry(failure, hasValues);
      retry.textContent = retryLabel;
      // as on the live site, the service's own message heads the view (redeem() stands in
      // DEFAULT_ERROR when it sends none: the authored heading is used then)
      const serviceMessage = result.errorMessage !== DEFAULT_ERROR ? result.errorMessage : '';
      heading.textContent = failure.heading || serviceMessage || parts.heading || 'Sorry! An error occured!';
      title.textContent = selection.label;
      guidance.textContent = failure.text;
      const links = [
        ...(failure.action ? [{
          ...failure.action,
          href: typeof failure.action.href === 'function' ? failure.action.href() : failure.action.href,
          primary: !retryLabel,
        }] : []),
        ...parts.links,
      ];
      const actions = retryLabel ? el('div', `${PREFIX}-actions`) : null;
      if (actions) actions.append(retry);
      details.replaceChildren(...[title, guidance, actions, actionLinks(links)].filter(Boolean));
      view.hidden = false;
      heading.focus({ preventScroll: true });
    },
  };
}

/** The reward in the page address; on previews, the first mock reward of this page's type. */
async function rewardId() {
  const id = new URLSearchParams(window.location.search).get('id');
  if (id || !isMock()) return id;
  const items = await catalog();
  // local previews may add .html
  const here = window.location.pathname.replace(/\/$/, '').replace(/\.html$/, '');
  const match = items.find((item) => here.endsWith(redeemPage(item.group)));
  return match ? match.id : '';
}

function catalogLink(content) {
  const links = [...content.success.links, ...content.failure.links].map(({ link }) => link);
  const back = links.find((a) => new URL(a.href).pathname.replace(/\.html$/, '') === CATALOG_PAGE);
  return back ? back.href : CATALOG_PAGE;
}

async function load(block, content) {
  // as on the live site, a balance that cannot be read locks nothing: the service still checks
  const balance = membership().then((member) => member.points)
    .catch(() => Number.POSITIVE_INFINITY);
  let item;
  try {
    const id = await rewardId();
    if (!id) throw new Error('no reward');
    item = await reward(id);
  } catch (e) {
    // as on the live site, a reward that cannot be found sends the visitor back to the catalog
    window.location.replace(catalogLink(content));
    return;
  }
  const points = await balance;

  const view = buildReward(item, content, points);
  const confirm = buildConfirm(item, content);
  const success = buildSuccess(item, content.success, content.sms);
  const failure = buildFailure(item, content.failure);
  block.replaceChildren(view.view, success.view, failure.view, confirm.popup.dialog);

  // without a value list, the reward itself is redeemed
  const choice = ({ externalId, label, points: cost }) => ({ externalId, label, points: cost });
  let selection = view.select ? null : choice({ ...item, label: item.name });
  if (view.select) {
    view.select.addEventListener('change', () => {
      const option = item.options[Number(view.select.value)];
      const usable = Boolean(option && option.externalId);
      selection = usable ? choice(option) : null;
      view.optionError.hidden = usable;
      view.button.disabled = !usable;
    });
  }

  /*
   * One redeem per page: `idle` until Confirm & Redeem is tapped, `sending` until the service
   * answers (every further tap is ignored and the popup cannot close), then `done` after a
   * success or an answer that makes trying again unsafe; back to `idle` only through Try Again.
   */
  let state = 'idle';

  view.button.addEventListener('click', () => {
    if (state !== 'idle' || !selection || confirm.popup.dialog.open) return;
    confirm.show(selection);
  });

  confirm.button.addEventListener('click', async () => {
    if (state !== 'idle' || !selection || confirm.justOpened()) return;
    state = 'sending';
    const chosen = selection;
    const sentAt = new Date();
    confirm.setBusy(true);
    // offline: nothing is sent, so trying again later is safe
    const result = navigator.onLine === false
      ? { success: false, kind: 'offline' }
      : await redeem(chosen.externalId, { points: chosen.points });
    const kind = FAILURES[result.kind] ? result.kind : 'server';
    state = result.success || !canRetry(FAILURES[kind], item.options.length > 0) ? 'done' : 'idle';
    confirm.setBusy(false);
    // the button stays disabled once the page is done redeeming
    confirm.button.disabled = state === 'done';
    confirm.popup.close();
    view.view.hidden = true;
    if (result.success) {
      view.button.disabled = true;
      // the balance is read again after a redeem; without it, the cost comes off the old one
      const remaining = membership().then((member) => member.points)
        .catch(() => (Number.isFinite(points) ? Math.max(0, points - chosen.points) : null));
      // a digital item's code comes from its fulfilment, which can take a moment
      const code = isCouponGroup(item.group) ? null
        : fulfilledCode({ rewardId: item.id, externalId: chosen.externalId, since: sentAt });
      success.show(chosen, result.claim || {}, remaining, code);
    } else {
      failure.show(chosen, { ...result, kind });
    }
  });

  failure.retry.addEventListener('click', async () => {
    if (state !== 'idle') return;
    // the balance may have moved: values out of reach are locked again, as when the page opened
    const now = await membership().then((member) => member.points).catch(() => points);
    if (view.select) {
      [...view.select.options].forEach((node) => {
        const option = item.options[Number(node.value)];
        if (node.value !== '' && option) node.disabled = option.points > now;
      });
      if (view.select.selectedOptions[0]?.disabled) {
        view.select.value = '';
        selection = null;
        view.button.disabled = true;
      }
    }
    failure.view.hidden = true;
    view.view.hidden = false;
    (view.select || view.button).focus();
  });
}

/**
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const content = readContent(block);
  block.replaceChildren();
  // the reward image (the largest thing on the page) comes from Scene7 once the reward is
  // known: open the connection while the reward is fetched
  if (!document.head.querySelector('link[rel="preconnect"][href="https://s7d2.scene7.com"]')) {
    const preconnect = document.createElement('link');
    preconnect.rel = 'preconnect';
    preconnect.href = 'https://s7d2.scene7.com';
    document.head.append(preconnect);
  }
  // not awaited: the page carries on loading while the reward is fetched
  // while the reward loads, the block keeps the room it will take, so the footer below does
  // not jump when it arrives
  block.classList.add(`${PREFIX}-loading`);
  load(block, content).catch((e) => {
    // eslint-disable-next-line no-console
    console.error('rewards-redeem', e);
  }).finally(() => block.classList.remove(`${PREFIX}-loading`));
}
