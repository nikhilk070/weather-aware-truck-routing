import { useRef } from "react";
import { Check, X } from "lucide-react";
import type { TripInput } from "../lib/trip";
import { cards, PRIMARY_DRIVER } from "./data";
import { Decisions, Review } from "./Decisions";
import { MapStage } from "./Map";
import { PanelContent } from "./PanelContent";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { Truck } from "./Truck";
import { useDialogFocus } from "./useDialogFocus";
import type { CommandState } from "./useCommandState";
import { useWindowSize } from "./useWindowSize";

/** The layout is drawn for this screen size and scaled to the window. */
const DESIGN_WIDTH = 1440;
const DESIGN_HEIGHT = 1024;
/** Below this width the screen shows one section at a time. */
const COMPACT_BELOW = 1000;
const MOBILE_SECTIONS = ["Map", "Decisions", "T-214", "Planner"];

/** The fleet Command screen: decisions, map and the selected truck. */
export function Command({
  state,
  showPlanner,
  planTrip,
}: {
  state: CommandState;
  showPlanner: () => void;
  planTrip: (trip: TripInput) => void;
}) {
  const { playing, moment, approved, late, panel, reviewShown, toastShown, close, openPanel } = state;
  const { width, height } = useWindowSize();
  const compact = width < COMPACT_BELOW && !playing;
  // The replay always fits the whole design on screen; otherwise the
  // layout grows with the window, up to 118%.
  const zoom = playing
    ? Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT) * 0.96
    : compact
      ? 1
      : Math.min(1.18, width / DESIGN_WIDTH);
  const layer = useRef<HTMLDivElement>(null);
  useDialogFocus(layer, state.overlay);
  const reroutePrefs = state.prefsShown(0);

  return (
    <div className={playing ? "cinema" : "workspace"}>
      <div
        className={
          "fleet " +
          (compact ? "compact " : "") +
          (playing ? "playing " : "") +
          (playing && moment < 3 ? "opening" : "")
        }
        data-section={state.section}
        style={{
          width: playing ? DESIGN_WIDTH : width / zoom,
          height: playing ? DESIGN_HEIGHT : height / zoom,
          zoom,
        }}
        // Starting or ending the replay, or a reset, redraws the screen fresh.
        key={state.epoch + Number(playing) * 10000}
      >
        <Sidebar openPanel={openPanel} showCommand={state.showCommand} showPlanner={showPlanner} />
        <TopBar state={state} />
        <Decisions
          pending={state.pending}
          handled={state.handled}
          review={state.review}
          decide={state.decide}
          reset={state.reset}
          expandAll={playing}
        />
        <MapStage
          open={openPanel}
          review={state.inspect}
          approved={approved}
          late={late}
          pending={state.pending.length}
          handled={state.handled}
          notify={reroutePrefs.notify}
          planner={showPlanner}
          onPlanTrip={planTrip}
          playing={playing}
          intro={playing && moment === 0}
        />
        <Truck
          open={openPanel}
          approved={approved}
          late={late}
          prefs={reroutePrefs}
          message={() => state.messageDriver(PRIMARY_DRIVER)}
          playing={playing}
        />
        {compact && (
          <div className="mobile-nav paper">
            {MOBILE_SECTIONS.map((section) => (
              <button
                key={section}
                aria-pressed={state.section === section}
                onClick={() => (section === "Planner" ? showPlanner() : state.setSection(section))}
              >
                {section}
              </button>
            ))}
          </div>
        )}
        {(reviewShown !== null || panel) && (
          <div
            className={"dimmer " + (playing && moment >= 14 ? "dispatching" : "")}
            ref={layer}
            onClick={(e) => {
              if (e.target === e.currentTarget) close();
            }}
          >
            {reviewShown !== null ? (
              <Review
                id={reviewShown}
                close={close}
                edit={state.editing}
                setEdit={state.setEditing}
                decide={state.decide}
                done={playing ? approved : state.decided[reviewShown] === true}
                prefs={state.prefsShown(reviewShown)}
                save={(prefs) => state.savePrefs(reviewShown, prefs)}
              />
            ) : (
              <section role="dialog" aria-modal="true" aria-label={panel} className="paper popup">
                <div className="line">
                  <h2>{panel}</h2>
                  <button onClick={close} aria-label="Close">
                    <X />
                  </button>
                </div>
                <PanelContent state={state} showPlanner={showPlanner} />
              </section>
            )}
          </div>
        )}
        {reviewShown === 0 && approved && (
          <div className="outgoing">
            {reroutePrefs.notify && <span>TX-6 route to Rajesh</span>}
            {reroutePrefs.email && <span>New ETA to Bluebonnet Foods</span>}
          </div>
        )}
        {toastShown !== null && reviewShown === null && (
          <div role="status" className="toast">
            <i>
              <Check />
            </i>
            {toastShown === 0 && approved
              ? "Reroute approved. " +
                (reroutePrefs.notify ? "Rajesh has the new route." : "Driver alerts off.")
              : `${cards[toastShown].agent} plan ${state.decided[toastShown] ? "approved" : "rejected"}.`}
            <button onClick={() => state.undo(toastShown)}>Undo</button>
          </div>
        )}
        {playing && (
          <div className="pointer">
            <svg viewBox="0 0 24 30">
              <path d="M2 2L22 18H13L9 27Z" stroke="white" strokeWidth="2" fill="black" />
            </svg>
          </div>
        )}
      </div>
      {playing && (
        <button className="exit-film" onClick={state.stopReplay}>
          Exit replay <X size={14} />
        </button>
      )}
    </div>
  );
}
