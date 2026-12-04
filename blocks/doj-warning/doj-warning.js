/**
 * doj-warning: court-ordered tobacco statement bar. Row 1 is the one-line
 * notice (its link opens the full statements); row 2 holds the statements,
 * shown in a modal.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const [noticeRow, statementsRow] = [...block.children];
  if (!noticeRow || !statementsRow) return;

  const notice = document.createElement('div');
  notice.className = 'doj-warning-notice';
  notice.append(...noticeRow.firstElementChild.childNodes);

  const overlay = document.createElement('div');
  overlay.className = 'doj-warning-overlay';
  overlay.hidden = true;
  const modal = document.createElement('div');
  modal.className = 'doj-warning-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Court-ordered statements');
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'doj-warning-close';
  close.setAttribute('aria-label', 'Close');
  const content = document.createElement('div');
  content.className = 'doj-warning-statements';
  content.append(...statementsRow.firstElementChild.childNodes);
  modal.append(close, content);
  overlay.append(modal);

  const open = () => {
    overlay.hidden = false;
    close.focus();
  };
  const dismiss = () => {
    overlay.hidden = true;
  };

  // the notice links to the statements; any link in it opens the modal
  notice.querySelectorAll('a').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      open();
    });
  });
  close.addEventListener('click', dismiss);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) dismiss();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.hidden) dismiss();
  });

  block.replaceChildren(notice, overlay);
}
