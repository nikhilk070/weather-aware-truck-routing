import { useState } from "react";
import { Command } from "./command/Command";
import { useCommandState } from "./command/useCommandState";
import Planner from "./Planner";
import { tripFromQuery, type TripInput, type TripRequest } from "./lib/trip";
import "./command/command.css";

// The route planner is the home page. The Command demo lives at #command
// (#replay plays it). A shared trip link (?o=…&d=…) plans that trip.
const sharedTrip = tripFromQuery(location.search);
const replayLink = () => location.hash === "#replay";
const commandLink = () => location.hash === "#command" || replayLink();
const plannerLink = () => sharedTrip !== null || !commandLink();

/** Point the address bar at the current screen, so a reload stays there. */
function showInUrl(hash: "" | "#command") {
  if (location.hash !== hash || location.search) history.replaceState(null, "", location.pathname + hash);
}

export default function App() {
  const [plannerShown, setPlannerShown] = useState(plannerLink);
  // Once opened, the planner stays mounted (hidden) so its trip and results
  // are still there when the dispatcher comes back to it.
  const [plannerMounted, setPlannerMounted] = useState(plannerLink);
  const [tripRequest, setTripRequest] = useState<TripRequest | null>(null);
  const command = useCommandState({ startPlaying: replayLink, active: !plannerShown });

  const showPlanner = () => {
    command.close();
    showInUrl("");
    setPlannerMounted(true);
    setPlannerShown(true);
  };
  // The map's "Where to?" search hands its trip to the planner to plan.
  const planTrip = (trip: TripInput) => {
    setTripRequest({ trip, id: Date.now() });
    showPlanner();
  };

  return (
    <>
      {plannerMounted && (
        <div style={{ display: plannerShown ? "block" : "none" }}>
          <Planner
            active={plannerShown}
            initialTrip={sharedTrip}
            requestedTrip={tripRequest}
            back={() => {
              setPlannerShown(false);
              showInUrl("#command");
            }}
          />
        </div>
      )}
      {!plannerShown && <Command state={command} showPlanner={showPlanner} planTrip={planTrip} />}
    </>
  );
}
