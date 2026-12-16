import { ArrowUpRight, CloudSun, Play, RotateCcw } from "lucide-react";
import { cards, directory, drivers, fleet, t214Status, USER_NAME } from "./data";
import type { CommandState } from "./useCommandState";

const ASK_WAYLINE = ["Why TX-6?", "Who gets notified?", "What is the weather risk?"];
/** Sections whose popup lists only their own agent's proposals. */
const AGENT_SECTIONS = ["Compliance", "Maintenance", "Billing"];

/** A row in a popup's list that opens what it names. */
function RecordLink({ label, detail, onClick }: { label: string; detail?: string; onClick: () => void }) {
  return (
    <button className="record" onClick={onClick}>
      {detail === undefined ? (
        label
      ) : (
        <span>
          {label}
          <small>{detail}</small>
        </span>
      )}
      <ArrowUpRight />
    </button>
  );
}

function decisionLabel(decision: boolean | undefined) {
  if (decision === undefined) return "Needs review";
  return decision ? "Approved" : "Rejected · Click to reopen";
}

/** What the popup named `state.panel` shows. */
export function PanelContent({ state, showPlanner }: { state: CommandState; showPlanner: () => void }) {
  const { panel, openPanel, approved, late, inspect } = state;
  // A truck's popup is named after the truck.
  const truck = fleet.find(([id]) => id === panel);

  if (truck) {
    const [, , , status, name] = truck;
    return (
      <>
        <h3>{name}</h3>
        <p>{status} · Texas fleet</p>
        <button className="black" onClick={() => state.messageDriver(name)}>
          Message {name.split(" ")[0]}
        </button>
        <button className="outline" onClick={() => openPanel("Fleet")}>
          View fleet
        </button>
      </>
    );
  }

  switch (panel) {
    case "Drivers":
      return (
        <>
          {drivers.map(([name, id, status]) => (
            <RecordLink
              key={name}
              label={name}
              detail={`${id} · ${id === "T-214" ? t214Status(approved, late) : status}`}
              onClick={() => openPanel(id === "T-214" ? "Truck details" : id)}
            />
          ))}
        </>
      );
    case "Notifications":
      return (
        <>
          {state.alerts.map((alert) => (
            <RecordLink key={alert.text} label={alert.text} detail={alert.time} onClick={alert.go} />
          ))}
        </>
      );
    case "Fleet":
      return (
        <>
          {directory.map((row) => (
            <RecordLink key={row} label={row} onClick={() => state.openRecord(row)} />
          ))}
        </>
      );
    case "Settings":
    case "Profile":
    case "Wayline":
      return (
        <>
          {panel === "Profile" && <h3>{USER_NAME}</h3>}
          <p>Dispatch workspace · Central time</p>
          <p>Demo fleet and simulated approvals. The route planner can connect to your Django backend.</p>
          <button className="black" onClick={state.startReplay}>
            <Play /> Replay 22s demo
          </button>
          <button className="outline" onClick={showPlanner}>
            <CloudSun /> Weather & route planner
          </button>
          <button className="outline" onClick={state.reset}>
            <RotateCcw /> Reset demo
          </button>
        </>
      );
    case "Rejected reroute":
      return (
        <>
          <p>T-214 remains on I-35 with a projected 2:14 PM arrival.</p>
          <button className="outline" onClick={() => state.reconsider(0)}>
            Reopen proposal
          </button>
        </>
      );
    case "Analytics":
      return (
        <>
          <h2>94.2% on time</h2>
          <p>Up 2.4 points today. {approved ? 2 : 3} loads are at risk.</p>
          <p>42 moving · 13 stopped · 58 total</p>
          <button onClick={() => openPanel("Fleet")} className="outline">
            View fleet
          </button>
        </>
      );
    case "Message driver":
      return (
        <>
          <p>
            {state.contact} · {drivers.find(([name]) => name === state.contact)?.[1]} · Demo conversation
          </p>
          <textarea
            aria-label="Message"
            placeholder={`Write to ${state.contact.split(" ")[0]}…`}
            value={state.draft}
            onChange={(e) => state.setDraft(e.target.value)}
          />
          <button className="black" disabled={!state.draft.trim()} onClick={() => openPanel("Draft saved")}>
            Save local draft
          </button>
        </>
      );
    case "Draft saved":
      return (
        <>
          <p>{state.draft}</p>
          <small>Saved for this session. No message was sent.</small>
        </>
      );
    case "Truck details":
    case "Load LD-48190":
      return (
        <>
          <h3>T-214 · Rajesh Sharma</h3>
          <p>LD-48190 · Produce, 41,200 lb · 36.4°F</p>
          <p>Fort Worth yard to Bluebonnet Foods DC, Austin</p>
          <p>112 miles remaining · {late ? "2:14 PM" : "1:36 PM"} ETA</p>
          <button className="black" onClick={inspect}>
            Review reroute
          </button>
          <button className="outline" onClick={showPlanner}>
            Compare weather routes
          </button>
        </>
      );
    case "Ask Wayline":
      return (
        <>
          <p>Choose a question about this demo trip.</p>
          {ASK_WAYLINE.map((question) => (
            <RecordLink
              key={question}
              label={question}
              // The weather question is answered by the route planner itself.
              onClick={() => (question === "What is the weather risk?" ? showPlanner() : openPanel(question))}
            />
          ))}
        </>
      );
    case "Why TX-6?":
      return (
        <>
          <p>
            The I-35 closure near Waco adds 52 minutes. TX-6 adds 14 miles and saves 38 minutes, keeping the 2
            PM window.
          </p>
          <button className="black" onClick={inspect}>
            View comparison
          </button>
        </>
      );
    case "Who gets notified?": {
      const prefs = state.prefsShown(0);
      return (
        <>
          <p>
            Driver notification {prefs.notify ? "enabled" : "disabled"}. Customer email{" "}
            {prefs.email ? "enabled" : "disabled"}.
          </p>
          <button className="outline" onClick={inspect}>
            Review plan
          </button>
        </>
      );
    }
    default:
      // Agent actions, or one agent's section: their proposals.
      return (
        <>
          {cards.map((card, id) =>
            AGENT_SECTIONS.includes(panel) && card.agent !== panel ? null : (
              <RecordLink
                key={id}
                label={card.title}
                detail={decisionLabel(state.decided[id])}
                onClick={() => state.reconsider(id)}
              />
            ),
          )}
        </>
      );
  }
}
