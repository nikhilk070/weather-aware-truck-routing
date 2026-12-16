import { useEffect, type RefObject } from "react";

/**
 * Focus for a modal layer: when `open` turns on, the first button inside
 * `ref` gets focus, and focus returns to where it was once it closes. While
 * the layer is in the page, Tab and Shift+Tab cycle inside it.
 */
export function useDialogFocus(ref: RefObject<HTMLElement>, open: boolean) {
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    return () => previous?.focus({ preventScroll: true });
  }, [open, ref]);

  useEffect(() => {
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !ref.current) return;
      const focusable = ref.current.querySelectorAll<HTMLElement>("button:not(:disabled),input,textarea");
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        last?.focus();
        e.preventDefault();
      } else if (!e.shiftKey && document.activeElement === last) {
        first?.focus();
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", trap);
    return () => window.removeEventListener("keydown", trap);
  }, [ref]);
}
