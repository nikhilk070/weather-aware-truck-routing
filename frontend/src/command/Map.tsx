import { useState, useRef } from "react";
import {
  Brain,
  ChevronDown,
  ChevronUp,
  Clock3,
  Layers,
  MapPin,
  Minus,
  Plus,
  Route,
  TriangleAlert,
  Truck,
} from "lucide-react";
import { fleet } from "./data";
import { TripSearch } from "./TripSearch";
import type { TripInput } from "../lib/trip";
import driver from "../assets/marcus.webp";
import avatar from "../assets/avatar.webp";
type P = {
  open: (s: string) => void;
  review: () => void;
  approved: boolean;
  late: boolean;
  pending: number;
  handled: number;
  notify: boolean;
  planner: () => void;
  onPlanTrip: (trip: TripInput) => void;
  playing: boolean;
  intro: boolean;
};
export function MapStage({
  open,
  review,
  approved,
  late,
  pending,
  handled,
  notify,
  planner,
  onPlanTrip,
  playing,
  intro,
}: P) {
  const [filter, setFilter] = useState("All"),
    [menu, setMenu] = useState(false),
    [traffic, setTraffic] = useState(true),
    [summary, setSummary] = useState(false);
  const [scale, setScale] = useState(1),
    [pos, setPos] = useState([0, 0]);
  const dragging = useRef<number[] | null>(null);
  const reset = () => {
    setPos([0, 0]);
    setScale(1);
  };
  const risk = approved ? 2 : 3;
  const selected =
    filter === "All" ||
    (filter === "At risk" && !approved) ||
    filter === "Moving";
  const label = late ? "2:14 PM" : "1:36 PM";
  // Outside the replay, the map shows only what the dispatcher needs now:
  // other trucks as dots, details on hover, the fleet summary on request.
  const tidy = !playing;
  const quiet = tidy && filter === "All";
  const stats = playing || summary;
  return (
    <main
      className={
        "map-stage" + (tidy ? " tidy" : "") + (stats ? " stats-open" : "")
      }
      aria-label="Fleet map"
    >
      <div
        className="drag"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragging.current = [e.clientX - pos[0], e.clientY - pos[1]];
          setMenu(false);
        }}
        onPointerMove={(e) => {
          if (!dragging.current) return;
          const bound = (n: number) =>
            Math.max(-200 * scale, Math.min(200 * scale, n));
          setPos([
            bound(e.clientX - dragging.current[0]),
            bound(e.clientY - dragging.current[1]),
          ]);
        }}
        onPointerUp={() => (dragging.current = null)}
        onPointerCancel={() => (dragging.current = null)}
      >
        <div
          className="world"
          style={{
            transform:
              "translate(" +
              pos[0] +
              "px," +
              pos[1] +
              "px) scale(" +
              scale +
              ")",
          }}
        >
          <div className="city" />
          {selected && (
            <svg
              className="roads"
              viewBox="0 0 596 916"
              preserveAspectRatio="none"
              fill="none"
              strokeLinecap="round"
            >
              <path
                d="M98 200 C158 250 205 307 243 391 Q302 507 333 572 L438 702"
                stroke="#84898f"
                strokeWidth="2.3"
                strokeDasharray="2 8"
              />
              {traffic && (
                <path
                  d="M243 391 Q302 507 333 572"
                  stroke="#f56727"
                  strokeWidth="3"
                  strokeDasharray="6 7"
                />
              )}
              <path
                className="journey"
                d="M98 200 C165 318 122 427 206 488"
                stroke="white"
                strokeWidth="9"
              />
              <path
                className="journey"
                d="M98 200 C165 318 122 427 206 488"
                stroke="#101217"
                strokeWidth="5"
              />
              {!late && (
                <>
                  <path
                    d="M206 488 Q306 567 438 702"
                    stroke="white"
                    strokeWidth="9"
                  />
                  <path
                    className="detour"
                    d="M206 488 Q306 567 438 702"
                    stroke="#ff610b"
                    strokeWidth="5"
                  />
                </>
              )}
            </svg>
          )}
          {fleet
            .filter((f) => filter === "All" || f[3] === filter)
            .map(([id, x, y, status, name]) => (
              <button
                key={id}
                aria-label={id + " " + name}
                title={id + " · " + name}
                className={
                  "unit " + status.split(" ")[0] + (quiet ? " quiet" : "")
                }
                style={{ left: x + "%", top: y + "%" }}
                onClick={() => open(id)}
              >
                <Truck />
              </button>
            ))}
          {(filter === "All" || filter === "Moving") && (
            <button
              className={"unit cluster" + (quiet ? " quiet" : "")}
              aria-label="6 more trucks"
              onClick={() => open("Fleet")}
            >
              6
            </button>
          )}
          {selected && (
            <>
              <button
                className="origin pin"
                onClick={() => open("Load LD-48190")}
              >
                <span>
                  Fort Worth yard<small>Left 6:12 AM</small>
                </span>
              </button>
              <button
                className="destination pin"
                onClick={() => open("Load LD-48190")}
              >
                <span>
                  Bluebonnet Foods DC<small>Window 2:00 PM</small>
                </span>
              </button>
              {traffic && (
                <>
                  <i className="closed" />
                  <button className="incident" onClick={review}>
                    <i>
                      <TriangleAlert />
                    </i>
                    <span>
                      I-35 closed near Waco
                      <small>Until 11 AM, 2 trucks affected</small>
                    </span>
                  </button>
                </>
              )}
              <button
                className="unit primary"
                aria-label="T-214"
                onClick={() => open("Truck details")}
              >
                <Truck />
              </button>
              <button className="bubble" onClick={review}>
                <span className="line">
                  <img src={driver} alt="" />
                  <span>
                    T-214, Rajesh Sharma<small>61 mph, heading south</small>
                  </span>
                </span>
                <span className="line">
                  ETA {label}
                  <span>{late ? "14 min late" : "24 min early"}</span>
                </span>
                <span className="progress-line">
                  <i />
                </span>
              </button>
              {!late && (
                <button className="saving" onClick={review}>
                  <Route />
                  {approved
                    ? notify
                      ? "New route sent to Rajesh"
                      : "TX-6 approved"
                    : "Via TX-6, saves 38 min"}
                </button>
              )}
              {playing && late && <i className="sweep" />}
            </>
          )}
        </div>
      </div>
      <div className="tools">
        <div className="filters paper">
          {["All", "Moving", "Stopped", "At risk"].map((name, i) => (
            <button
              key={name}
              aria-pressed={filter === name}
              onClick={() => {
                setFilter(name);
                reset();
              }}
            >
              {!!i && <i />}
              {name}
              <span>{[58, 42, 13, risk][i]}</span>
            </button>
          ))}
        </div>
        <button
          className="layers paper"
          onClick={() => setMenu(!menu)}
          aria-expanded={menu}
        >
          <Layers />
          {traffic ? "Traffic" : "Layers"}
          <ChevronDown />
        </button>
        {menu && (
          <div className="layer-menu paper">
            <label>
              <input
                type="checkbox"
                checked={traffic}
                onChange={() => setTraffic(!traffic)}
              />{" "}
              Traffic alerts
            </label>
            <button onClick={planner}>Weather & routes</button>
            <button
              onClick={() => {
                reset();
                setFilter("All");
                setMenu(false);
              }}
            >
              Reset view
            </button>
          </div>
        )}
      </div>
      {tidy && <TripSearch onPlan={onPlanTrip} />}
      <div className="map-zoom paper">
        <button
          aria-label="Zoom in"
          disabled={scale >= 1.8}
          onClick={() => setScale((v) => Math.min(1.8, v + 0.2))}
        >
          <Plus />
        </button>
        {scale > 1 && (
          <button
            aria-label="Zoom out"
            onClick={() => setScale((v) => Math.max(1, v - 0.2))}
          >
            <Minus />
          </button>
        )}
        <button aria-label="Recenter map" onClick={reset}>
          <MapPin />
        </button>
      </div>
      {tidy && (
        <button
          className="summary paper"
          aria-expanded={summary}
          onClick={() => setSummary(!summary)}
        >
          <b>{intro ? "0" : "94.2"}%</b> on time
          <span>·</span>
          <b className="hot">{risk}</b> at risk
          {summary ? <ChevronDown /> : <ChevronUp />}
        </button>
      )}
      {stats && (
        <div className="stats">
          <button className="paper" onClick={() => setFilter("Moving")}>
            <span>
              Moving now
              <i>
                <Truck />
              </i>
            </span>
            <strong>{intro ? 0 : 42}</strong> of 58
            <div className="ticks" />
          </button>
          <button className="paper" onClick={() => open("Analytics")}>
            <span>
              On time today
              <i>
                <Clock3 />
              </i>
            </span>
            <strong>{intro ? "0" : "94.2"}%</strong> +2.4 pts
            <svg viewBox="0 0 104 17" className="trend">
              <path
                d="M0 12 L16 13 34 9 52 11 68 7 85 8 101 3"
                stroke="#101217"
                strokeWidth="1.6"
                fill="none"
              />
              <circle cx="101" cy="3" r="2.5" fill="#ff630f" stroke="white" />
            </svg>
          </button>
          <button className="paper" onClick={() => setFilter("At risk")}>
            <span>
              At risk
              <i>
                <TriangleAlert />
              </i>
            </span>
            <strong>{risk}</strong> loads
            <div className="faces">
              <img src={driver} alt="" />
              <img src={avatar} alt="" />
              <img src={driver} alt="" />1 fixing
            </div>
          </button>
          <button className="paper" onClick={() => open("Agent actions")}>
            <span>
              Agent actions
              <i>
                <Brain />
              </i>
            </span>
            <strong>{128 + handled}</strong> overnight
            <div className="action-total">
              <b />
              {pending} need you ›
            </div>
          </button>
        </div>
      )}
      <a
        href="https://www.openstreetmap.org/copyright"
        className="credit"
        target="_blank"
        rel="noreferrer"
      >
        © OpenStreetMap contributors · OpenFreeMap
      </a>
    </main>
  );
}
