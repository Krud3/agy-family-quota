/** Focuses the element unless the reader is already somewhere else, such as typing in a field. */
export function restoreFocus(element: HTMLElement | null) {
  if (document.activeElement === document.body) element?.focus();
}
