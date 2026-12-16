import { useCallback, useState } from "react";
import type { Prefs } from "./Decisions";

export const DEFAULT_PREFS: Prefs = { notify: true, email: true, note: "" };

/**
 * The dispatcher's calls on the agents' proposals: approved (true), rejected
 * (false) or still open (absent), the notification preferences saved per
 * proposal, and which decision the undo toast is about.
 */
export function useDecisions() {
  const [decided, setDecided] = useState<Record<number, boolean>>({});
  const [prefs, setPrefs] = useState<Record<number, Prefs>>({});
  const [toast, setToast] = useState<number | null>(null);

  const decide = useCallback((id: number, accept: boolean) => {
    setDecided((prev) => ({ ...prev, [id]: accept }));
    setToast(id);
  }, []);

  /** Put a decided proposal back in the queue. */
  const reopen = useCallback((id: number) => {
    setDecided((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const undo = useCallback(
    (id: number) => {
      reopen(id);
      setToast(null);
    },
    [reopen],
  );

  const savePrefs = useCallback((id: number, next: Prefs) => {
    setPrefs((prev) => ({ ...prev, [id]: next }));
  }, []);

  const prefsFor = (id: number) => prefs[id] ?? DEFAULT_PREFS;

  const dismissToast = useCallback(() => setToast(null), []);

  const clear = useCallback(() => {
    setDecided({});
    setPrefs({});
    setToast(null);
  }, []);

  return { decided, decide, reopen, undo, prefsFor, savePrefs, toast, dismissToast, clear };
}
