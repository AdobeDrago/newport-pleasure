/* eslint-disable */
/* global WebImporter */

/**
 * Cleanup transformer for www.newport-pleasure.com (AEM 6.x core components).
 *
 * Removes non-authorable chrome and hidden UI state. The sign-in band
 * (.cmp-section--background-img:has(.cmp-login), its background picture,
 * #np-logo, #find-your-logo and .cmp-login) is preserved for the
 * hero-login, login and registration-wizard parsers.
 */

const PROTECTED = '.cmp-section--background-img:has(.cmp-login), #np-logo, #find-your-logo, .cmp-login';

function isProtected(el) {
  try {
    // Never remove an element that is, or contains, protected sign-in band content.
    return el.matches(PROTECTED) || !!el.querySelector(PROTECTED);
  } catch (e) {
    // :has() unsupported: fall back to checking the leaf selectors only.
    return el.matches('#np-logo, #find-your-logo, .cmp-login')
      || !!el.querySelector('#np-logo, #find-your-logo, .cmp-login');
  }
}

function removeSafe(element, selectors) {
  selectors.forEach((selector) => {
    let nodes;
    try {
      nodes = element.querySelectorAll(selector);
    } catch (e) {
      return;
    }
    nodes.forEach((el) => {
      if (!isProtected(el)) el.remove();
    });
  });
}

export default function transform(hookName, element, payload) {
  if (hookName === 'beforeTransform') {
    // Experience fragments: footer, tobacco preferences survey, modal disruptor.
    // The footer is migrated separately as a fragment; there is no header XF on
    // the logged-out page, but a header XF is removed too if present.
    removeSafe(element, [
      '.experiencefragment:has(.cmp-experiencefragment--footer)',
      '.experiencefragment:has(.cmp-experiencefragment--header)',
      '.experiencefragment:has(.cmp-experiencefragment--tobacco-preference-notification)',
      '.experiencefragment:has(.cmp-experiencefragment--modal-disruptor)',
      '.cmp-experiencefragment--footer',
      '.cmp-experiencefragment--header',
      '.cmp-experiencefragment--tobacco-preference-notification',
      '.cmp-experiencefragment--modal-disruptor',
      'footer',
      'header',
    ]);

    // Popups / modals: "Summer Recap Episode 3" / "Let's Go" disruptor,
    // preferences survey, MFA passcode step.
    removeSafe(element, [
      '.modal-disruptor',
      '.cmp-modal-disruptor',
      '#episode-three',
      '.tobacco-preferences-update-reminder',
      '.cmp-tobacco-preferences-update-reminder',
      '.mfa-dialog-container',
    ]);

    // Hidden login state messages inside .cmp-login (removed individually so
    // the login component itself survives).
    removeSafe(element, [
      '.cmp-login .alreadyRegisteredOtherBrand',
      '.cmp-login .alreadyRegistered',
      '.cmp-login .cmp-login__login-error',
      '.cmp-login .validation',
    ]);

    // Cookie / consent banners (OneTrust and generic).
    removeSafe(element, [
      '#onetrust-consent-sdk',
      '#onetrust-banner-sdk',
      '.onetrust-pc-dark-filter',
      '[class*="cookie-banner"]',
      '[id*="cookie-banner"]',
      '[class*="cookie-consent"]',
      '[id*="consent-banner"]',
    ]);
  }

  if (hookName === 'afterTransform') {
    // Scripts, styles, tracking pixels and other non-content elements.
    removeSafe(element, [
      'script',
      'style',
      'noscript',
      'link',
      'iframe',
      'img[width="1"][height="1"]',
      'img[src*="pixel"]',
      'img[src*="doubleclick"]',
      'img[src*="facebook.com/tr"]',
    ]);

    // Spacers and empty raw-html containers.
    removeSafe(element, [
      '.spacer',
      '.cmp-spacer',
      '.raw-html:not(:has(img, a, picture, video, iframe))',
      '.cmp-raw-html:not(:has(img, a, picture, video, iframe))',
    ]);

    // Strip tracking / data-layer attributes.
    element.querySelectorAll('*').forEach((el) => {
      Array.from(el.attributes).forEach((attr) => {
        const n = attr.name;
        if (
          n.startsWith('data-cmp-')
          || n.startsWith('data-analytics')
          || n.startsWith('data-track')
          || n === 'data-resource-path'
          || n === 'onclick'
        ) {
          el.removeAttribute(n);
        }
      });
    });
  }
}
