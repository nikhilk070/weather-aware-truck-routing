import { Bell, Brain, Search, X } from "lucide-react";
import type { CommandState } from "./useCommandState";

/** The Command header: title, demo clock and replay, fleet search, alerts. */
export function TopBar({ state }: { state: CommandState }) {
  const { approved, playing, query, setQuery, matches, openRecord, openPanel } = state;
  return (
    <header className="paper bar">
      <button className="mark" aria-label="Menu" onClick={() => openPanel("Wayline")}>
        W
      </button>
      <h2>Command</h2>
      <span>Fri, Nov 14 &nbsp;·&nbsp; 6:4{approved ? 3 : 2} AM CT</span>
      <button className="live" title="Play 22-second demo (P)" onClick={state.startReplay}>
        <b />
        {playing ? "Demo, updated 12s ago" : "Demo · Replay 22s"}
      </button>
      <div className="lookup">
        <Search />
        <input
          aria-label="Search fleet"
          placeholder="Search trucks, loads, drivers"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches[0]) openRecord(matches[0]);
          }}
        />
        {query && (
          <>
            <button aria-label="Clear search" onClick={() => setQuery("")}>
              <X />
            </button>
            <div className="results paper">
              {matches.length
                ? matches.map((row) => (
                    <button key={row} onClick={() => openRecord(row)}>
                      {row}
                    </button>
                  ))
                : "No matching trucks"}
            </div>
          </>
        )}
      </div>
      <button aria-label="Notifications" className="outline" onClick={() => openPanel("Notifications")}>
        <Bell />
      </button>
      <button className="black" onClick={() => openPanel("Ask Wayline")}>
        <Brain /> Ask Wayline
      </button>
    </header>
  );
}
