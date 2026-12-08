/*
 * Shared step carousel for the rewards blocks: shows one slide at a time with a row of dots.
 * Used by rewards-enroll (welcome steps, moved on with each slide's own button) and meant for
 * the rewards-catalog Featured Items strip. Styling stays with the block that uses it; the
 * classes are `<prefix>-slides`, `<prefix>-slide`, `<prefix>-dots`, `<prefix>-dot` and
 * `<prefix>-dot active`.
 */

/**
 * @param {Element[]} slides Slide elements, in order
 * @param {object} [options]
 * @param {string} [options.prefix] Class prefix of the block using it
 * @param {string} [options.label] Accessible name of the carousel
 * @returns {{element: Element, dots: Element, show: (i: number) => void,
 *   next: () => boolean, index: () => number, count: number}}
 */
export default function createCarousel(slides, { prefix = 'carousel', label = '' } = {}) {
  const element = document.createElement('div');
  element.className = `${prefix}-slides`;
  element.setAttribute('role', 'group');
  element.setAttribute('aria-roledescription', 'carousel');
  if (label) element.setAttribute('aria-label', label);

  const dots = document.createElement('div');
  dots.className = `${prefix}-dots`;
  // the dots only show progress; the slides' own buttons move between steps
  dots.setAttribute('aria-hidden', 'true');

  slides.forEach((slide, i) => {
    slide.classList.add(`${prefix}-slide`);
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', 'slide');
    slide.setAttribute('aria-label', `${i + 1} of ${slides.length}`);
    element.append(slide);
    const dot = document.createElement('span');
    dot.className = `${prefix}-dot`;
    dots.append(dot);
  });

  let current = 0;
  const show = (i) => {
    current = Math.max(0, Math.min(i, slides.length - 1));
    slides.forEach((slide, n) => { slide.hidden = n !== current; });
    [...dots.children].forEach((dot, n) => dot.classList.toggle('active', n === current));
  };
  show(0);

  return {
    element,
    dots,
    show,
    next: () => {
      if (current >= slides.length - 1) return false;
      show(current + 1);
      return true;
    },
    index: () => current,
    count: slides.length,
  };
}
