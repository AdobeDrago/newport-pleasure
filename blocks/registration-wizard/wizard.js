/*
 * Multi-step registration flow that the registration-wizard block shows once REGISTER is clicked.
 * Field names, limits and patterns mirror the live www.newport-pleasure.com/registration.html.
 * Steps that need the backend (identity quiz, unable-to-verify, server-side email and username
 * checks, the preferences survey) are not part of this module: every completed step is announced
 * with a cancelable 'registration-wizard:step' event so the backend can be plugged in there.
 */

const PREFIX = 'registration-wizard';
const MIN_AGE = 21;
const OLDEST_YEAR = 1926;
const MAX_LENGTH = 75;

const STATES = ('AL AK AR AZ CA CO CT DC DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS '
  + 'MT NC NE NH NJ NM NV NY ND OH OK OR PA RI SC SD TN TX UT VT VA WA WI WV WY').split(' ');

const SECURITY_QUESTIONS = [
  'What was the name of your first school?',
  'How old were you when you learned how to ride a bicycle?',
  "What is your father's middle name?",
  'Who was your childhood hero?',
  'What was your high school mascot?',
  'What was the first name of your first girlfriend or boyfriend?',
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_RE = /^[A-Za-z][A-Za-z '.-]*$/;
const ZIP_RE = /^[0-9]{5}$/;
const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)[A-Za-z\d$=!#%?]{8,12}$/;
const SSN_RE = /^\d{4}$/;
const PHONE_RE = /^\d{3}-\d{3}-\d{4}$/;

// Texts from the live site, except where marked as ours.
const TEXT = {
  intro: 'Get $2.50 off when you sign up, and be the first to get exclusive access to coupons, '
    + 'content, cash prizes and more.',
  privacy: "We're serious about your privacy - this site is encrypted. ",
  summary: 'We were not able to validate your information. Please check the fields and try again.',
  special: 'Special or accented characters are not allowed.',
  ssn: 'Your entry must include four numbers. It cannot include letters or special characters.',
  phone: 'Please provide a valid phone number in xxx-xxx-xxxx format.',
  firstName: 'First name is required.',
  lastName: 'Last name is required.',
  street: 'Street address is required.',
  zip: 'Please enter a valid zip code.',
  city: 'Please enter a valid city.',
  state: 'Please select a state from the dropdown.',
  email: 'Please enter a valid email address.',
  month: 'Please select a month from the dropdown.',
  day: 'Please select a date from the dropdown.',
  year: 'Please select a year from the dropdown.',
  required: 'This field is required.', // ours
  date: 'Please enter a valid date of birth.', // ours
  age: `You must be ${MIN_AGE} or older to register.`, // ours
  password: 'Password must contain 8-12 characters with at least one capital letter and one '
    + 'number.',
  match: "Oops, that password doesn't match. Please try again.",
  consent: 'Please check this box to continue.', // ours
  certify: 'I certify that I am a tobacco consumer 21 years of age or older and want to receive '
    + 'premiums, offers, coupons and information from R.J. Reynolds Tobacco Co., R.J. Reynolds '
    + 'Vapor Company, RJR Vapor Co., LLC, American Snuff Co., Modoral Brands Inc., Santa Fe '
    + 'Natural Tobacco Co. and/or their affiliates. I authorize such companies and their agents '
    + 'to confirm the accuracy of the information I have submitted with third party databases. '
    + 'I understand that providing false information may constitute a violation of law.',
  smsConsent: 'I certify that I am a tobacco, vapor or nicotine consumer age 21 or older and '
    + 'want to receive premiums, offers, coupons and information from R. J. Reynolds Tobacco '
    + 'Company, American Snuff Company, LLC, R. J. Reynolds Vapor Company, RJR Vapor Co., LLC, '
    + 'Santa Fe Natural Tobacco Company, Inc., and Modoral Brands Inc. and/or certain of their '
    + 'respective U.S. affiliates (the Companies) by mail, email or text message. I understand '
    + 'that the information I provide may be subject to verification from third-party public '
    + 'records or other means. I understand that providing false information may constitute a '
    + 'violation of law. By providing my mobile number, I agree to receive recurring marketing '
    + 'messages from the Companies at the number I provided. I acknowledge that those messages '
    + 'may be sent using an automatic telephone dialing system. Message and data rates may '
    + 'apply. Consent is not a condition of purchase. I agree that I can reply STOP to prevent '
    + 'future messages and that I can reply HELP to contact Customer Service. I have reviewed, '
    + 'understand and consent to the Text Messaging Terms and Conditions and Privacy Policy.',
};

const filled = (v) => String(v).trim() !== '';
const required = (v) => (filled(v) ? '' : TEXT.required);
const need = (message) => (v) => (filled(v) ? '' : message);
const checked = (v) => (v ? '' : TEXT.consent);
const nameRule = (message) => (v) => {
  if (!filled(v)) return message;
  return NAME_RE.test(v.trim()) ? '' : TEXT.special;
};
const optionalName = (v) => (!v.trim() || NAME_RE.test(v.trim()) ? '' : TEXT.special);

function dateOfBirth(values) {
  const year = Number(values.regYear);
  const month = Number(values.regMonth);
  const day = Number(values.regDay);
  if (!year || !month || !day) return '';
  const dob = new Date(year, month - 1, day);
  if (dob.getFullYear() !== year || dob.getMonth() !== month - 1 || dob.getDate() !== day) {
    return TEXT.date;
  }
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - MIN_AGE);
  return dob <= cutoff ? '' : TEXT.age;
}

/**
 * Looks up the city and state for a US ZIP code.
 * Live uses the Google Maps geocoder; this free service stands in for it during development.
 * Swap only this function to change provider: it resolves to { city, state } or null.
 * @param {string} zip Five-digit ZIP code
 * @returns {Promise<{city: string, state: string}|null>}
 */
async function lookupZip(zip) {
  try {
    const resp = await fetch(`https://api.zippopotam.us/us/${zip}`);
    if (!resp.ok) return null;
    const [place] = (await resp.json()).places || [];
    return place ? { city: place['place name'], state: place['state abbreviation'] } : null;
  } catch (e) {
    return null;
  }
}

function pad(n) {
  return String(n).padStart(2, '0');
}

const range = (from, to) => Array.from(
  { length: Math.abs(to - from) + 1 },
  (_, i) => (from <= to ? from + i : from - i),
);

function formatPhone(input) {
  const digits = input.value.replace(/\D/g, '').slice(0, 10);
  input.value = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)].filter(Boolean).join('-');
}

/** Step definitions. `values` holds everything entered so far, keyed by field name. */
function buildSteps(prefill) {
  const maxYear = new Date().getFullYear() - MIN_AGE;
  return [
    {
      id: 'details',
      title: 'Never miss out',
      message: TEXT.intro,
      privacy: true,
      summary: TEXT.summary,
      button: 'Next Step',
      sections: [
        {
          heading: 'Legal Name',
          intro: 'Please enter your full name as it appears on your government-issued ID',
          fields: [
            {
              name: 'regFirstName',
              label: 'First Name',
              autocomplete: 'given-name',
              validate: nameRule(TEXT.firstName),
            },
            {
              name: 'regLastName',
              label: 'Last Name',
              autocomplete: 'family-name',
              validate: nameRule(TEXT.lastName),
            },
          ],
        },
        {
          heading: 'Preferred First Name',
          fields: [{
            name: 'regPreferredName',
            label: 'Preferred First Name',
            autocomplete: 'given-name',
            validate: optionalName,
          }],
        },
        {
          heading: 'Current Address',
          fields: [
            {
              name: 'regStreetAddress',
              label: 'Street Address',
              autocomplete: 'street-address',
              size: 'w75',
              validate: need(TEXT.street),
            },
            {
              name: 'regApt', label: 'Apt (Optional)', size: 'w23', autocomplete: 'address-line2',
            },
            {
              name: 'regZipCode',
              label: 'ZIP Code',
              autocomplete: 'postal-code',
              maxLength: 5,
              inputMode: 'numeric',
              size: 'w30',
              validate: (v) => (ZIP_RE.test(v.trim()) ? '' : TEXT.zip),
            },
            {
              name: 'regCity',
              label: 'City',
              autocomplete: 'address-level2',
              size: 'w43',
              validate: (v) => (NAME_RE.test(v.trim()) ? '' : TEXT.city),
            },
            {
              name: 'regState',
              label: 'State',
              options: STATES,
              size: 'w23',
              validate: need(TEXT.state),
            },
          ],
        },
        {
          heading: 'Email',
          intro: 'Your email address will be your username.',
          fields: [{
            name: 'regEmail',
            label: 'Email',
            type: 'email',
            autocomplete: 'email',
            value: prefill,
            validate: (v) => (EMAIL_RE.test(v.trim()) ? '' : TEXT.email),
          }],
        },
        {
          heading: 'Date of Birth',
          dob: true,
          fields: [
            {
              name: 'regMonth',
              label: 'Month',
              options: range(1, 12).map(pad),
              size: 'w27',
              validate: need(TEXT.month),
            },
            {
              name: 'regDay',
              label: 'Date',
              options: range(1, 31).map(pad),
              size: 'w27',
              validate: need(TEXT.day),
            },
            {
              name: 'regYear',
              label: 'Year',
              options: range(maxYear, OLDEST_YEAR),
              size: 'w38',
              validate: (v, all) => need(TEXT.year)(v) || dateOfBirth(all),
            },
          ],
        },
        {
          fields: [{
            name: 'regTos', label: TEXT.certify, type: 'checkbox', validate: checked,
          }],
        },
      ],
    },
    {
      id: 'account',
      title: 'Account set up',
      button: 'Continue to Next Step',
      sections: [
        {
          heading: 'Username',
          intro: 'Your email address will be your username.',
          fields: [{
            name: 'regUsername',
            label: 'Email',
            type: 'email',
            readOnly: true,
            autocomplete: 'off',
            from: 'regEmail',
          }],
        },
        {
          heading: 'Password',
          intro: 'Please choose a password that is:',
          list: [
            'a combination of 8-12 characters',
            'at least one capital letter',
            'at least one number',
            'acceptable symbols (optional): $=!#%?',
          ],
          fields: [
            {
              name: 'regPassword',
              label: 'Password',
              type: 'password',
              maxLength: 12,
              autocomplete: 'new-password',
              validate: (v) => required(v) || (PASSWORD_RE.test(v) ? '' : TEXT.password),
            },
            {
              name: 'regConfirmPassword',
              label: 'Confirm Password',
              type: 'password',
              maxLength: 12,
              autocomplete: 'new-password',
              validate: (v, all) => required(v) || (v === all.regPassword ? '' : TEXT.match),
            },
          ],
        },
        {
          heading: 'Security Question',
          intro: 'Security answer is case sensitive.',
          fields: [
            {
              name: 'regSecurityQuestion',
              label: 'Select a Question',
              options: SECURITY_QUESTIONS,
              autocomplete: 'off',
              validate: required,
            },
            {
              name: 'regSecurityAnswer',
              label: 'Answer',
              type: 'password',
              maxLength: 20,
              autocomplete: 'off',
              validate: required,
            },
          ],
        },
      ],
    },
    {
      id: 'verify',
      title: 'Verify your identity',
      button: 'Continue to Next Step',
      sections: [{
        heading: 'Social Security Digits',
        intro: 'Enter the last four digits of your Social Security Number.',
        fields: [{
          name: 'regSSN',
          label: 'Last 4 SSN',
          type: 'password',
          maxLength: 4,
          inputMode: 'numeric',
          autocomplete: 'off',
          hint: TEXT.ssn,
          validate: (v) => (SSN_RE.test(v) ? '' : TEXT.ssn),
        }],
      }],
    },
    {
      id: 'sms',
      title: 'Sign up for Newport Texts',
      button: 'Subscribe',
      sections: [{
        heading: 'Mobile Number',
        fields: [
          {
            name: 'regSmsOptInMobilePhone',
            label: 'xxx-xxx-xxxx',
            type: 'tel',
            maxLength: 12,
            inputMode: 'numeric',
            autocomplete: 'tel-national',
            hint: TEXT.phone,
            format: formatPhone,
            validate: (v) => (PHONE_RE.test(v) ? '' : TEXT.phone),
          },
          {
            name: 'subscription', label: TEXT.smsConsent, type: 'checkbox', validate: checked,
          },
        ],
      }],
    },
  ];
}

function create(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

let uid = 0;

/** Builds one field: control, optional hint and the error line. */
function buildField(spec, value) {
  uid += 1;
  const id = `${PREFIX}-flow-${uid}`;
  const wrap = create('div', `${PREFIX}-field`);
  if (spec.size) wrap.classList.add(`${PREFIX}-${spec.size}`);
  const error = create('p', `${PREFIX}-error`);
  error.id = `${id}-error`;
  error.hidden = true;
  let control;

  if (spec.type === 'checkbox') {
    wrap.classList.add(`${PREFIX}-field-checkbox`);
    control = create('input');
    control.type = 'checkbox';
    const label = create('label', '', spec.label);
    label.htmlFor = id;
    wrap.append(control, label);
  } else if (spec.options) {
    wrap.classList.add(`${PREFIX}-field-select`);
    control = create('select');
    control.append(new Option(spec.label, ''));
    spec.options.forEach((o) => control.append(new Option(o, o)));
    control.value = value || '';
    wrap.append(control);
  } else {
    control = create('input');
    control.type = spec.type || 'text';
    control.placeholder = spec.label;
    control.value = value || '';
    if (spec.maxLength) control.maxLength = spec.maxLength;
    else if (!spec.readOnly) control.maxLength = MAX_LENGTH;
    if (spec.inputMode) control.inputMode = spec.inputMode;
    if (spec.readOnly) control.readOnly = true;
    wrap.append(control);
  }

  control.id = id;
  control.name = spec.name;
  if (spec.type !== 'checkbox') control.setAttribute('aria-label', spec.label);
  if (spec.autocomplete) control.autocomplete = spec.autocomplete;
  if (spec.hint) {
    const hint = create('p', `${PREFIX}-hint`, spec.hint);
    hint.id = `${id}-hint`;
    control.setAttribute('aria-describedby', hint.id);
    wrap.append(hint);
  }
  wrap.append(error);
  if (spec.format) control.addEventListener('input', () => spec.format(control));
  return { spec, control, error };
}

function setError(field, message) {
  field.error.textContent = message;
  field.error.hidden = !message;
  field.control.setAttribute('aria-invalid', message ? 'true' : 'false');
  const hint = field.control.getAttribute('aria-describedby');
  const ids = [hint && hint.endsWith('-hint') ? hint : '', message ? field.error.id : '']
    .filter(Boolean).join(' ');
  if (ids) field.control.setAttribute('aria-describedby', ids);
  else field.control.removeAttribute('aria-describedby');
}

function readValues(fields) {
  return Object.fromEntries(fields.map(({ spec, control }) => [
    spec.name,
    spec.type === 'checkbox' ? control.checked : control.value,
  ]));
}

function buildMessage(step) {
  if (!step.message) return null;
  const message = create('p', `${PREFIX}-message`, step.message);
  if (step.privacy) {
    const link = create('a', '', 'Read our Privacy Statement');
    link.href = '/footer-links/privacy-policy';
    message.append(
      document.createElement('br'),
      document.createElement('br'),
      TEXT.privacy,
      link,
    );
  }
  return message;
}

function buildStep(step, state, onDone) {
  const section = create('section', `${PREFIX}-step ${PREFIX}-step-${step.id}`);
  section.hidden = true;
  const title = create('h3', `${PREFIX}-title`, step.title);
  title.tabIndex = -1;
  const summary = create('p', `${PREFIX}-summary`, step.summary || '');
  summary.hidden = true;
  summary.setAttribute('role', 'alert');
  const form = create('form', `${PREFIX}-flow-form`);
  form.noValidate = true;
  section.append(title, summary);
  const message = buildMessage(step);
  if (message) section.append(message);
  // without an intro, the title margin must not collapse into the first heading's margin
  // (the live header is a flex box)
  if (!message) section.classList.add(`${PREFIX}-no-message`);
  section.append(form);

  const fields = [];
  step.sections.forEach((def, i) => {
    const group = create('div', `${PREFIX}-group`);
    group.setAttribute('role', 'group');
    if (def.heading) {
      const heading = create('h4', `${PREFIX}-heading`, def.heading);
      heading.id = `${PREFIX}-${step.id}-heading-${i}`;
      group.setAttribute('aria-labelledby', heading.id);
      group.append(heading);
    }
    if (def.intro) group.append(create('p', `${PREFIX}-intro`, def.intro));
    if (def.list) {
      const ul = create('ul', `${PREFIX}-requirements`);
      def.list.forEach((item) => ul.append(create('li', '', item)));
      group.append(ul);
    }
    const body = create('div', `${PREFIX}-group-fields`);
    if (def.dob) body.classList.add(`${PREFIX}-group-dob`);
    def.fields.forEach((spec) => {
      const field = buildField(spec, spec.value);
      fields.push(field);
      body.append(field.control.closest(`.${PREFIX}-field`));
    });
    group.append(body);
    form.append(group);
  });

  const button = create('button', 'button', step.button);
  button.type = 'submit';
  const buttonWrap = create('div', `${PREFIX}-button`);
  buttonWrap.append(button);
  form.append(buttonWrap);

  // A complete ZIP fills in City and State, as on the live site. Failures leave them for the user.
  const byName = (name) => fields.find((f) => f.spec.name === name);
  const zipField = byName('regZipCode');
  const cityField = byName('regCity');
  const stateField = byName('regState');
  if (zipField && cityField && stateField) {
    zipField.control.addEventListener('input', async () => {
      const value = zipField.control.value.trim();
      if (!ZIP_RE.test(value)) return;
      const place = await lookupZip(value);
      // ignore the answer if the ZIP changed while waiting
      if (!place || zipField.control.value.trim() !== value) return;
      cityField.control.value = place.city;
      if (STATES.includes(place.state)) stateField.control.value = place.state;
      [cityField, stateField].forEach(({ control }) => {
        control.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
  }

  const messageFor = (field) => {
    const { name, validate } = field.spec;
    const values = readValues(fields);
    return validate ? validate(values[name], values) : '';
  };
  const check = (field) => {
    const error = messageFor(field);
    setError(field, error);
    return error;
  };
  // like the live site, the button stays disabled until every field passes
  const update = () => {
    const ready = fields.every((field) => !messageFor(field));
    button.disabled = !ready;
    button.classList.toggle('primary', ready);
  };
  update();

  fields.forEach((field) => {
    const revalidate = () => check(field);
    field.control.addEventListener('blur', revalidate);
    field.control.addEventListener('change', revalidate);
    field.control.addEventListener('input', () => {
      if (field.control.getAttribute('aria-invalid') === 'true') revalidate();
    });
    ['input', 'change'].forEach((type) => field.control.addEventListener(type, update));
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const failed = fields.filter((field) => check(field));
    summary.hidden = !(failed.length && step.summary);
    if (failed.length) {
      failed[0].control.focus();
      return;
    }
    onDone(readValues(fields));
  });

  // fields that echo an earlier answer (the username) are filled when the step opens
  // Fields start empty: the browser must not fill saved passwords or answers into them.
  const clearAutofill = () => {
    fields.forEach(({ spec, control }) => {
      if (spec.from || !control.matches(':autofill, :-webkit-autofill')) return;
      if (control.tagName === 'SELECT') control.selectedIndex = 0;
      else control.value = spec.value || '';
    });
    update();
  };
  const enter = () => {
    fields.forEach(({ spec, control }) => {
      if (spec.from) control.value = state[spec.from] || '';
    });
    update();
    // autofill can land a moment after the step is shown
    [0, 100, 400, 1000].forEach((delay) => setTimeout(clearAutofill, delay));
  };

  return { section, title, enter };
}

/**
 * Replaces the block content with the registration flow.
 * @param {Element} block The registration-wizard block
 * @param {string} email Email carried over from the teaser or the ?email= parameter
 */
export default function renderWizard(block, email = '') {
  const state = {};
  const flow = create('div', `${PREFIX}-flow`);
  const panels = [];

  const show = (index) => {
    if (!panels[index].section.isConnected) flow.append(panels[index].section);
    panels.forEach((panel, i) => { panel.section.hidden = i !== index; });
    if (panels[index].enter) panels[index].enter();
    panels[index].title.focus();
  };

  const steps = buildSteps(email);
  steps.forEach((step, index) => {
    const panel = buildStep(step, state, (values) => {
      Object.assign(state, values);
      const proceed = block.dispatchEvent(new CustomEvent('registration-wizard:step', {
        bubbles: true,
        cancelable: true,
        detail: { step: step.id, values: { ...state } },
      }));
      if (!proceed) return;
      show(index + 1);
    });
    panels.push(panel);
  });

  const done = create('section', `${PREFIX}-step ${PREFIX}-step-done`);
  done.hidden = true;
  const doneTitle = create('h3', `${PREFIX}-title`, 'Congratulations!');
  doneTitle.tabIndex = -1;
  done.append(doneTitle);
  panels.push({ section: done, title: doneTitle });

  block.replaceChildren(flow);
  block.classList.add(`${PREFIX}-active`);
  flow.append(panels[0].section);
  panels[0].section.hidden = false;
}
