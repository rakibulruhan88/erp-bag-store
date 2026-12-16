/**
 * A barcode scanner is a keyboard: it types the code into whatever has focus
 * and presses Enter. At the counter, focus often sits on a button the cashier
 * just pressed (Cash, +, a cart row), so a scan would go nowhere. These rules
 * decide when a key press belongs to the search box instead.
 */

export type KeyPress = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isComposing?: boolean;
};

export type FocusPlace = {
  /** Focus is in a field that takes typing (input, textarea, select, editable text). */
  typing: boolean;
  /** A dialog or menu is open; keys belong to it. */
  overlayOpen: boolean;
};

/**
 * True when a key should move focus to the search box before it is typed:
 * a printable character (not a space, which presses buttons), with no
 * shortcut modifier, while nothing that takes typing has focus and no
 * dialog or menu is open. Focus moves during keydown, so the browser types
 * the character into the search box itself.
 */
export function belongsToSearch(press: KeyPress, focus: FocusPlace): boolean {
  if (focus.typing || focus.overlayOpen || press.isComposing) {
    return false;
  }
  if (press.ctrlKey || press.metaKey || press.altKey) {
    return false;
  }
  return press.key.length === 1 && press.key !== ' ';
}

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const OVERLAY =
  '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"]';

/** Where focus is now, read from the page. */
export function focusPlace(target: EventTarget | null, page: Document): FocusPlace {
  const element = target instanceof HTMLElement ? target : null;
  return {
    typing: element !== null && (TYPING_TAGS.has(element.tagName) || element.isContentEditable),
    overlayOpen: page.querySelector(OVERLAY) !== null,
  };
}
