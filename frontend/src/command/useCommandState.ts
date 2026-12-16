import { useCallback, useEffect, useRef, useState } from "react";
import { cards, directory, fleet, PRIMARY_DRIVER } from "./data";
import { DEFAULT_PREFS, useDecisions } from "./useDecisions";
import { useReplay } from "./useReplay";

const ALL_PROPOSALS = cards.map((_, i) => i);
/** T-214's reroute, the proposal the demo story is about. */
const REROUTE = 0;
/** How long a decision's toast stays, and when its review sheet slides away. */
const TOAST_MS = 5600;
const SLIDE_AWAY_MS = 1700;

export type Alert = { text: string; time: string; go: () => void };

/**
 * Everything the Command screen remembers, and what the dispatcher can do
 * there. It lives above the screen (in App) so decisions survive a trip to
 * the route planner, which unmounts the screen.
 *
 * During the replay the scripted `moment` stands in for the dispatcher, so
 * the derived values below read from it instead of the decisions made.
 */
export function useCommandState({ startPlaying, active }: { startPlaying: () => boolean; active: boolean }) {
  const replay = useReplay(startPlaying);
  const decisions = useDecisions();
  const { decided, prefsFor } = decisions;
  const { playing, moment, start, stop } = replay;

  /** Which part of the screen is shown on small screens. */
  const [section, setSection] = useState("Map");
  /** The popup open over the screen ("" for none). */
  const [panel, openPanel] = useState("");
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [contact, setContact] = useState(PRIMARY_DRIVER);
  /** Bumped to remount the screen, which resets the map and the lists. */
  const [epoch, setEpoch] = useState(0);

  const late = (playing && moment < 6) || decided[REROUTE] === false;
  const approved = playing ? moment >= 14 : decided[REROUTE] === true;
  const pending = ALL_PROPOSALS.filter((id) =>
    playing ? id !== REROUTE || (!late && !approved) : decided[id] === undefined,
  );
  const handled = playing ? Number(approved) : Object.values(decided).filter(Boolean).length;
  const reviewShown = playing ? (moment >= 10 && moment < 17 ? REROUTE : null) : reviewing;
  const toastShown = playing ? (moment >= 17 ? REROUTE : null) : decisions.toast;
  const prefsShown = (id: number) => (playing ? DEFAULT_PREFS : prefsFor(id));
  const overlay = panel !== "" || reviewing !== null;

  const close = useCallback(() => {
    openPanel("");
    setReviewing(null);
    setEditing(false);
  }, []);

  const review = useCallback((id: number, edit = false) => {
    openPanel("");
    setReviewing(id);
    setEditing(edit);
  }, []);

  const decide = (id: number, accept: boolean) => {
    decisions.decide(id, accept);
    if (!accept) close();
  };

  /** Open a proposal again, putting it back in the queue if it was rejected. */
  const reconsider = (id: number) => {
    if (decided[id] === false) decisions.reopen(id);
    review(id);
  };

  /** The reroute, or what happened to it once rejected. */
  const inspect = () => {
    if (decided[REROUTE] === false) openPanel("Rejected reroute");
    else review(REROUTE);
  };

  const openRecord = (record: string) => {
    setQuery("");
    openPanel(record.startsWith("T-214") ? "Truck details" : record.split(" · ")[0]);
  };

  const messageDriver = (name: string) => {
    if (name !== contact) setDraft("");
    setContact(name);
    openPanel("Message driver");
  };

  const startReplay = useCallback(() => {
    close();
    start();
  }, [close, start]);

  const reset = () => {
    close();
    decisions.clear();
    setSection("Map");
    setQuery("");
    setDraft("");
    setEpoch((v) => v + 1);
  };

  const showCommand = () => {
    close();
    setSection("Map");
    setEpoch((v) => v + 1);
  };

  // Newest first; each alert opens what it is about.
  const alerts: Alert[] = [
    ...(approved
      ? [{ text: "TX-6 reroute approved for T-214", time: "6:43 AM", go: () => openPanel("Truck details") }]
      : []),
    { text: "I-35 closed near Waco, T-214 affected", time: "6:31 AM", go: inspect },
    { text: "T-118 reported a DPF pressure fault", time: "6:31 AM", go: () => review(1) },
    ...fleet
      .filter(([, , , status]) => status === "At risk")
      .map(([id, , , , name]) => ({
        text: `${id} may miss its delivery window, ${name}`,
        time: "6:20 AM",
        go: () => openPanel(id),
      })),
  ];

  const matches = directory.filter((row) => row.toLowerCase().includes(query.trim().toLowerCase()));

  // Escape closes everything and stops the replay; P plays it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stop();
        close();
        setQuery("");
      }
      const typing = e.target instanceof HTMLInputElement;
      if ((e.key === "p" || e.key === "P") && !e.ctrlKey && !e.metaKey && !overlay && active && !typing)
        startReplay();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overlay, active, close, startReplay, stop]);

  // A decision's toast goes after a while; if its review sheet is still
  // open, the sheet slides away first.
  const reviewingNow = useRef(reviewing);
  useEffect(() => {
    reviewingNow.current = reviewing;
  }, [reviewing]);
  const { toast, dismissToast } = decisions;
  useEffect(() => {
    if (toast === null) return;
    const dismiss = window.setTimeout(dismissToast, TOAST_MS);
    const slide = window.setTimeout(() => {
      if (reviewingNow.current === toast) close();
    }, SLIDE_AWAY_MS);
    return () => {
      clearTimeout(dismiss);
      clearTimeout(slide);
    };
  }, [toast, dismissToast, close]);

  return {
    // replay
    playing,
    moment,
    startReplay,
    stopReplay: stop,
    // what the screen shows
    section,
    setSection,
    panel,
    openPanel,
    overlay,
    epoch,
    late,
    approved,
    pending,
    handled,
    alerts,
    // proposals
    decided,
    reviewShown,
    toastShown,
    editing,
    setEditing,
    prefsShown,
    savePrefs: decisions.savePrefs,
    undo: decisions.undo,
    review,
    reconsider,
    decide,
    inspect,
    // search and messages
    query,
    setQuery,
    matches,
    openRecord,
    contact,
    draft,
    setDraft,
    messageDriver,
    // navigation
    close,
    reset,
    showCommand,
  };
}

export type CommandState = ReturnType<typeof useCommandState>;
