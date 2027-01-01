/**
 * Gives the focus to what has just appeared, with its beginning in sight. The browser's own way would scroll to the end of a box that
 * is taller than the window, as it is at high zoom.
 */
export function focusFromTop(box: HTMLElement) {
  box.focus({ preventScroll: true });
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(document.documentElement);
  const free = innerHeight - (parseFloat(scrollPaddingTop) || 0) - (parseFloat(scrollPaddingBottom) || 0);
  box.scrollIntoView({ block: box.getBoundingClientRect().height > free ? "start" : "nearest" });
}
