import React from 'react';

const FOCUSABLE = 'a[href],button,input:not([type="hidden"]),select,textarea,summary,[tabindex],[contenteditable="true"]';
type Layer = { panel: HTMLElement; previous: HTMLElement | null };
const layers: Layer[] = [];
let previousOverflow = '';

function canFocus(node: HTMLElement | null): node is HTMLElement {
  return Boolean(node?.isConnected && node.getClientRects().length &&
    getComputedStyle(node).visibility === 'visible' &&
    !node.matches(':disabled') && !node.closest('[inert]'));
}
function tabbables(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter(node => node.tabIndex >= 0 && canFocus(node));
}
function firstFocus(panel: HTMLElement, initial?: HTMLElement | null) {
  const explicit = initial ?? panel.querySelector<HTMLElement>('[data-autofocus]');
  const target = canFocus(explicit) ? explicit : tabbables(panel)[0] ?? panel;
  target.focus();
}

/**
 * Shared keyboard/scroll lifecycle for the application's portalled overlays.
 * Only the top layer handles Escape or Tab. This also preserves the original
 * page overflow when a modal replaces a drawer or a confirmation is nested.
 * These are accessibility controls, not exam security boundaries.
 */
export function useDialogInteraction(
  ref: React.RefObject<HTMLElement | null>, active: boolean,
  onDismiss: (() => void) | undefined,
  initialFocus?: React.RefObject<HTMLElement | null>,
) {
  const dismiss = React.useRef(onDismiss);
  dismiss.current = onDismiss;
  React.useEffect(() => {
    if (!active || !ref.current) return;
    const panel = ref.current;
    const entry: Layer = { panel, previous: document.activeElement instanceof HTMLElement ? document.activeElement : null };
    if (layers.length === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    layers.push(entry);
    const top = () => layers[layers.length - 1] === entry;
    firstFocus(panel, initialFocus?.current);

    const onKey = (e: KeyboardEvent) => {
      if (!top() || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (dismiss.current) {
          e.preventDefault();
          e.stopPropagation();
          dismiss.current();
        }
        return;
      }
      if (e.key !== 'Tab') return;
      const items = tabbables(panel);
      const current = document.activeElement;
      if (!items.length) {
        e.preventDefault();
        panel.focus();
      } else if (!panel.contains(current) || !items.includes(current as HTMLElement)) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0]).focus();
      } else if (e.shiftKey && current === items[0]) {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (!e.shiftKey && current === items[items.length - 1]) {
        e.preventDefault();
        items[0].focus();
      }
    };
    const onFocus = (e: FocusEvent) => {
      if (top() && !panel.contains(e.target as Node)) firstFocus(panel);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocus);
      const wasTop = top();
      const index = layers.indexOf(entry);
      if (index >= 0) layers.splice(index, 1);
      // If an underlying layer goes away first, don't restore focus into its
      // disconnected panel when the top layer later closes.
      for (const layer of layers) {
        if (layer.previous && panel.contains(layer.previous)) layer.previous = entry.previous;
      }
      if (!layers.length) document.body.style.overflow = previousOverflow;
      if (!wasTop) return;
      const underlying = layers[layers.length - 1]?.panel;
      if (canFocus(entry.previous) && (!underlying || underlying.contains(entry.previous))) {
        entry.previous.focus();
      } else if (underlying) {
        firstFocus(underlying);
      } else {
        // Responsive drawers can close because their opener became hidden.
        document.getElementById('main-content')?.focus();
      }
    };
  }, [active, ref, initialFocus]);
}
