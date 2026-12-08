/*
 * Shared popup of the rewards blocks (rewards-enroll welcome steps, rewards-redeem confirmation):
 * a native modal dialog with a close button and, as on the live site, a copy of the page footer
 * so the Surgeon General's warning stays visible above the scrim. From the md breakpoint the
 * panel sits under the sticky header and its scroll area stops above the pinned footer copy.
 *
 * Styling stays with the block that uses it; the classes are `<prefix>-dialog`, `<prefix>-modal`,
 * `<prefix>-close` and `<prefix>-footer`.
 */

// md breakpoint (system.layout.breakpoint.md)
const DESKTOP = window.matchMedia('(width >= 768px)');
let uid = 0;

/**
 * @param {object} options
 * @param {string} options.prefix Class prefix of the block using it
 * @param {Element[]} options.content Panel content, after the close button
 * @param {Element} [options.labelledBy] Heading that names the dialog
 * @param {string} [options.label] Accessible name when there is no heading
 * @param {Element} [options.scrollArea] Element that scrolls when the panel is too tall
 *   (the whole panel when left out)
 * @param {number} [options.bottomGap] Space kept between the scroll area and the footer copy
 * @param {boolean} [options.closeOnBackdrop] Close on an outside tap below the md breakpoint
 * @param {() => void} [options.onClose]
 * @returns {{dialog: HTMLDialogElement, modal: Element, open: () => void, close: () => void,
 *   setBusy: (busy: boolean) => void}}
 */
export default function createRewardsDialog({
  prefix, content, labelledBy, label = '', scrollArea, bottomGap = 20,
  closeOnBackdrop = false, onClose = () => {},
}) {
  const dialog = document.createElement('dialog');
  dialog.className = `${prefix}-dialog`;
  const modal = document.createElement('div');
  modal.className = `${prefix}-modal`;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = `${prefix}-close`;
  close.setAttribute('aria-label', 'Close');
  modal.append(close, ...content);
  dialog.append(modal);
  const scroller = scrollArea || modal;

  if (labelledBy) {
    uid += 1;
    labelledBy.id = labelledBy.id || `${prefix}-dialog-${uid}`;
    dialog.setAttribute('aria-labelledby', labelledBy.id);
  } else if (label) dialog.setAttribute('aria-label', label);

  // while busy (a request is running) the popup cannot be closed
  let busy = false;
  close.addEventListener('click', () => {
    if (!busy) dialog.close();
  });
  dialog.addEventListener('cancel', (event) => {
    if (busy) event.preventDefault();
  });
  let previousOverflow = '';
  dialog.addEventListener('close', () => {
    document.body.style.overflowY = previousOverflow;
    onClose();
  });

  // The dialog fills the viewport to centre the panel, so an outside tap lands on the dialog.
  if (closeOnBackdrop) {
    dialog.addEventListener('click', (event) => {
      if (!busy && !DESKTOP.matches && event.target === dialog) dialog.close();
    });
  }

  const place = () => {
    if (!dialog.open) return;
    if (DESKTOP.matches) {
      // as the live site's enrollment script: the panel starts 10px under the header, and its
      // scroll area ends `bottomGap` above the page footer's height (the page footer, not the copy)
      const header = document.querySelector('header nav');
      const bottom = header ? header.getBoundingClientRect().bottom : 0;
      const headerBottom = Math.max(0, Math.round(bottom));
      const footer = document.querySelector('footer .footer-band')
        || modal.querySelector('.footer-band');
      const footerHeight = footer ? footer.getBoundingClientRect().height : 0;
      modal.style.marginTop = `${headerBottom + 10}px`;
      scroller.style.maxHeight = `${Math.max(240, window.innerHeight - headerBottom - footerHeight - bottomGap)}px`;
    } else {
      modal.style.marginTop = '';
      scroller.style.maxHeight = '';
    }
  };
  window.addEventListener('resize', place);

  return {
    dialog,
    modal,
    open: () => {
      const footer = document.querySelector('footer .footer');
      if (footer && !modal.querySelector('.footer')) {
        const copy = footer.cloneNode(true);
        copy.querySelectorAll('img').forEach((img) => { img.loading = 'eager'; });
        // the page footer stays on the page: its ids (and references to them) must stay unique
        [copy, ...copy.querySelectorAll('*')].forEach((node) => {
          ['id', 'aria-controls', 'aria-labelledby', 'aria-describedby'].forEach((attr) => node.removeAttribute(attr));
        });
        const wrapper = document.createElement('div');
        wrapper.className = `${prefix}-footer`;
        wrapper.append(copy);
        modal.append(wrapper);
      }
      // the header's mobile menu locks scrolling the same way; keep whatever it set
      previousOverflow = document.body.style.overflowY;
      document.body.style.overflowY = 'hidden';
      dialog.showModal();
      place();
    },
    close: () => dialog.close(),
    setBusy: (value) => {
      busy = value;
      close.disabled = value;
    },
  };
}
