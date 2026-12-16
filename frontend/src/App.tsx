import { useState, useEffect, useRef } from "react";
import {
  LayoutGrid,
  Route,
  Truck as TruckIcon,
  Users,
  Brain,
  Wrench,
  Shield,
  ReceiptText,
  ChartNoAxesCombined,
  Settings,
  Bell,
  Search,
  Check,
  X,
  Play,
  CloudSun,
  RotateCcw,
  ArrowUpRight,
} from "lucide-react";
import avatar from "./assets/avatar.webp";
import { cards, fleet, t214Status } from "./command/data";
import { Decisions, Review, type Prefs } from "./command/Decisions";
import { MapStage } from "./command/Map";
import { Truck } from "./command/Truck";
import Planner from "./Planner";
import { tripFromQuery, type TripInput, type TripRequest } from "./lib/trip";
import "./command/command.css";

const nav = [
  ["Command", LayoutGrid],
  ["Route planner", Route],
  ["Fleet", TruckIcon],
  ["Drivers", Users],
  ["Agent actions", Brain],
  ["Maintenance", Wrench],
  ["Compliance", Shield],
  ["Billing", ReceiptText],
  ["Analytics", ChartNoAxesCombined],
] as const;
const defaults: Prefs = { notify: true, email: true, note: "" };
/** The dispatcher using this workspace. */
const USER_NAME = "Nikhil Kumar";
const all = cards.map((_, i) => i);
const directory = [
  "T-214 · Rajesh Sharma · LD-48190 · Fort Worth to Austin",
  ...fleet.map(([id, , , status, name]) => [id, name, status].join(" · ")),
];
type DriverRow = [name: string, truck: string, status: string];
/** Driver, truck and what the truck is doing, sorted by name. */
const drivers: DriverRow[] = [
  ["Rajesh Sharma", "T-214", ""] as DriverRow, // status follows the reroute
  ...fleet.map(([id, , , status, name]): DriverRow => [name, id, status]),
].sort((a, b) => a[0].localeCompare(b[0]));
const PRIMARY_DRIVER = "Rajesh Sharma";
const screenSize = () => [window.innerWidth, window.innerHeight];
const reelLink = () => location.hash === "#replay";
// The route planner is the home page.  The Command demo lives at #command
// (#replay plays it).  A shared trip link (?o=…&d=…#planner) plans that trip.
const sharedTrip = tripFromQuery(location.search);
const commandLink = () => location.hash === "#command" || reelLink();
const plannerLink = () => sharedTrip !== null || !commandLink();
/** Point the address bar at the current screen, so a reload stays there. */
const showInUrl = (hash: "" | "#command") => {
  if (location.hash !== hash || location.search)
    history.replaceState(null, "", location.pathname + hash);
};
export default function App() {
  const [size, setSize] = useState(screenSize);
  const [page, setPage] = useState("Map"),
    [panel, open] = useState(""),
    [query, setQuery] = useState("");
  const [planner, setPlanner] = useState(plannerLink),
    [planOpened, setPlanOpened] = useState(plannerLink);
  const [reviewing, setReview] = useState<number | null>(null),
    [edit, setEdit] = useState(false);
  const [prefs, setPrefs] = useState<Record<number, Prefs>>({});
  const [resolved, resolve] = useState<Record<number, boolean>>({});
  const [toast, setToast] = useState<number | null>(null),
    [message, setMessage] = useState(""),
    [contact, setContact] = useState(PRIMARY_DRIVER);
  const [play, setPlay] = useState(reelLink),
    [moment, setMoment] = useState(0),
    [epoch, setEpoch] = useState(0);
  const [w, h] = size;
  const small = w < 1000 && !play;
  const zoom = play
    ? Math.min(w / 1440, h / 1024) * 0.96
    : small
      ? 1
      : Math.min(1.18, w / 1440);
  const late = (play && moment < 6) || resolved[0] === false;
  const approved = play ? moment >= 14 : resolved[0] === true;
  const pending = all.filter((id) =>
    play ? id !== 0 || (!late && !approved) : resolved[id] === undefined,
  );
  const handled = play
    ? Number(approved)
    : Object.values(resolved).filter(Boolean).length;
  const menu = useRef<HTMLDivElement>(null);
  const overlay = panel !== "" || reviewing !== null;
  const close = () => {
    open("");
    setReview(null);
    setEdit(false);
  };
  const showPlan = () => {
    close();
    showInUrl("");
    setPlanOpened(true);
    setPlanner(true);
  };
  // The map's "Where to?" search hands its trip to the planner to plan.
  const [tripRequest, setTripRequest] = useState<TripRequest | null>(null);
  const planTrip = (trip: TripInput) => {
    setTripRequest({ trip, id: Date.now() });
    showPlan();
  };
  const reset = () => {
    close();
    resolve({});
    setPrefs({});
    setPage("Map");
    setToast(null);
    setQuery("");
    setMessage("");
    setEpoch((v) => v + 1);
  };
  const replay = () => {
    close();
    setMoment(0);
    setPlay(true);
  };
  const review = (i: number, e = false) => {
    open("");
    setReview(i);
    setEdit(e);
  };
  const decide = (i: number, accept: boolean) => {
    resolve((prev) => ({ ...prev, [i]: accept }));
    setToast(i);
    if (!accept) close();
  };
  const inspect = () => {
    if (resolved[0] === false) open("Rejected reroute");
    else review(0);
  };
  useEffect(() => {
    const resize = () => setSize(screenSize());
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPlay(false);
        close();
        setQuery("");
      }
      if (
        (e.key === "p" || e.key === "P") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !overlay &&
        !planner &&
        !(e.target instanceof HTMLInputElement)
      )
        replay();
      if (e.key === "Tab" && menu.current) {
        const list = menu.current.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input,textarea",
        );
        const first = list[0],
          last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          last?.focus();
          e.preventDefault();
        }
        if (!e.shiftKey && document.activeElement === last) {
          first?.focus();
          e.preventDefault();
        }
      }
    };
    window.addEventListener("resize", resize);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", key);
    };
  }, [overlay, planner]);
  useEffect(() => {
    if (!overlay) return;
    const previous = document.activeElement as HTMLElement;
    menu.current
      ?.querySelector<HTMLElement>("button")
      ?.focus({ preventScroll: true });
    return () => previous?.focus({ preventScroll: true });
  }, [overlay]);
  useEffect(() => {
    if (toast === null) return;
    const dismiss = window.setTimeout(() => setToast(null), 5600);
    const slide = window.setTimeout(() => {
      if (reviewing === toast) close();
    }, 1700);
    return () => {
      clearTimeout(dismiss);
      clearTimeout(slide);
    };
  }, [toast]);
  useEffect(() => {
    if (!play) return;
    const timers = [1, 3, 6, 8, 10, 14, 15, 17, 22].map((s) =>
      window.setTimeout(() => {
        setMoment(s);
        if (s === 22) setPlay(false);
      }, s * 1000),
    );
    return () => timers.forEach(clearTimeout);
  }, [play]);
  const id = play ? (moment >= 10 && moment < 17 ? 0 : null) : reviewing;
  const notice = play ? (moment >= 17 ? 0 : null) : toast;
  const clickedTruck = fleet.find((t) => t[0] === panel);
  const opts = play ? defaults : (prefs[0] ?? defaults);
  const openRecord = (record: string) => {
    setQuery("");
    open(record.startsWith("T-214") ? "Truck details" : record.split(" · ")[0]);
  };
  const messageDriver = (name: string) => {
    if (name !== contact) setMessage("");
    setContact(name);
    open("Message driver");
  };
  // Newest first; each alert opens what it is about.
  const alerts: [string, string, () => void][] = [
    ...(approved
      ? [
          [
            "TX-6 reroute approved for T-214",
            "6:43 AM",
            () => open("Truck details"),
          ] as [string, string, () => void],
        ]
      : []),
    ["I-35 closed near Waco, T-214 affected", "6:31 AM", inspect],
    ["T-118 reported a DPF pressure fault", "6:31 AM", () => review(1)],
    ...fleet
      .filter(([, , , status]) => status === "At risk")
      .map(([id, , , , name]): [string, string, () => void] => [
        `${id} may miss its delivery window, ${name}`,
        "6:20 AM",
        () => open(id),
      ]),
  ];
  const matches = directory.filter((row) =>
    row.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const command = () => {
    close();
    setPage("Map");
    setEpoch((v) => v + 1);
  };
  const extra = () => {
    if (clickedTruck)
      return (
        <>
          <h3>{clickedTruck[4]}</h3>
          <p>{clickedTruck[3]} · Texas fleet</p>
          <button
            className="black"
            onClick={() => messageDriver(clickedTruck[4])}
          >
            Message {clickedTruck[4].split(" ")[0]}
          </button>
          <button className="outline" onClick={() => open("Fleet")}>
            View fleet
          </button>
        </>
      );
    switch (panel) {
      case "Drivers":
        return (
          <>
            {drivers.map(([name, truck, status]) => (
              <button
                className="record"
                key={name}
                onClick={() =>
                  open(truck === "T-214" ? "Truck details" : truck)
                }
              >
                <span>
                  {name}
                  <small>
                    {truck} ·{" "}
                    {truck === "T-214" ? t214Status(approved, late) : status}
                  </small>
                </span>
                <ArrowUpRight />
              </button>
            ))}
          </>
        );
      case "Notifications":
        return (
          <>
            {alerts.map(([text, time, go]) => (
              <button className="record" key={text} onClick={go}>
                <span>
                  {text}
                  <small>{time}</small>
                </span>
                <ArrowUpRight />
              </button>
            ))}
          </>
        );
      case "Fleet":
        return (
          <>
            {directory.map((r) => (
              <button className="record" key={r} onClick={() => openRecord(r)}>
                {r}
                <ArrowUpRight />
              </button>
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
            <p>
              Demo fleet and simulated approvals. The route planner can connect
              to your Django backend.
            </p>
            <button className="black" onClick={replay}>
              <Play /> Replay 22s demo
            </button>
            <button className="outline" onClick={showPlan}>
              <CloudSun /> Weather & route planner
            </button>
            <button className="outline" onClick={reset}>
              <RotateCcw /> Reset demo
            </button>
          </>
        );
      case "Rejected reroute":
        return (
          <>
            <p>T-214 remains on I-35 with a projected 2:14 PM arrival.</p>
            <button
              className="outline"
              onClick={() => {
                resolve((prev) => {
                  const next = { ...prev };
                  delete next[0];
                  return next;
                });
                review(0);
              }}
            >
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
            <button onClick={() => open("Fleet")} className="outline">
              View fleet
            </button>
          </>
        );
      case "Message driver":
        return (
          <>
            <p>
              {contact} · {drivers.find(([name]) => name === contact)?.[1]} ·
              Demo conversation
            </p>
            <textarea
              aria-label="Message"
              placeholder={`Write to ${contact.split(" ")[0]}…`}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <button
              className="black"
              disabled={!message.trim()}
              onClick={() => open("Draft saved")}
            >
              Save local draft
            </button>
          </>
        );
      case "Draft saved":
        return (
          <>
            <p>{message}</p>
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
            <button className="outline" onClick={showPlan}>
              Compare weather routes
            </button>
          </>
        );
      case "Ask Wayline":
        return (
          <>
            <p>Choose a question about this demo trip.</p>
            {[
              "Why TX-6?",
              "Who gets notified?",
              "What is the weather risk?",
            ].map((v, i) => (
              <button
                key={v}
                className="record"
                onClick={() => (i === 2 ? showPlan() : open(v))}
              >
                {v}
                <ArrowUpRight />
              </button>
            ))}
          </>
        );
      case "Why TX-6?":
        return (
          <>
            <p>
              The I-35 closure near Waco adds 52 minutes. TX-6 adds 14 miles and
              saves 38 minutes, keeping the 2 PM window.
            </p>
            <button className="black" onClick={inspect}>
              View comparison
            </button>
          </>
        );
      case "Who gets notified?":
        return (
          <>
            <p>
              Driver notification {opts.notify ? "enabled" : "disabled"}.
              Customer email {opts.email ? "enabled" : "disabled"}.
            </p>
            <button className="outline" onClick={inspect}>
              Review plan
            </button>
          </>
        );
      default:
        return (
          <>
            {all
              .filter(
                (i) =>
                  !["Compliance", "Maintenance", "Billing"].includes(panel) ||
                  cards[i].agent === panel,
              )
              .map((i) => (
                <button
                  key={i}
                  className="record"
                  onClick={() => {
                    if (resolved[i] === false) {
                      resolve((prev) => {
                        const n = { ...prev };
                        delete n[i];
                        return n;
                      });
                    }
                    review(i);
                  }}
                >
                  <span>
                    {cards[i].title}
                    <small>
                      {resolved[i] === undefined
                        ? "Needs review"
                        : resolved[i]
                          ? "Approved"
                          : "Rejected · Click to reopen"}
                    </small>
                  </span>
                  <ArrowUpRight />
                </button>
              ))}
          </>
        );
    }
  };
  return (
    <>
      {planOpened && (
        <div style={{ display: planner ? "block" : "none" }}>
          <Planner
            active={planner}
            initialTrip={sharedTrip}
            requestedTrip={tripRequest}
            back={() => {
              setPlanner(false);
              showInUrl("#command");
            }}
          />
        </div>
      )}
      {!planner && (
        <div className={play ? "cinema" : "workspace"}>
          <div
            className={
              "fleet " +
              (small ? "compact " : "") +
              (play ? "playing " : "") +
              (play && moment < 3 ? "opening" : "")
            }
            data-section={page}
            style={{
              width: play ? 1440 : w / zoom,
              height: play ? 1024 : h / zoom,
              zoom,
            }}
            key={epoch + Number(play) * 10000}
          >
            <nav className="sidebar">
              <button
                className="mark"
                aria-label="Wayline menu"
                title="Wayline · Replay (P)"
                onClick={() => open("Wayline")}
              >
                W
              </button>
              {nav.map(([name, Icon], i) => (
                <button
                  key={name}
                  title={name}
                  aria-label={name}
                  className={i === 0 ? "current" : ""}
                  onClick={() =>
                    i === 0 ? command() : i === 1 ? showPlan() : open(name)
                  }
                >
                  <Icon />
                </button>
              ))}
              <button
                title="Settings"
                aria-label="Settings"
                onClick={() => open("Settings")}
              >
                <Settings />
              </button>
              <button
                title={`${USER_NAME} · Profile`}
                aria-label={`Profile, ${USER_NAME}`}
                onClick={() => open("Profile")}
              >
                <img src={avatar} alt="" />
              </button>
            </nav>
            <header className="paper bar">
              <button
                className="mark"
                aria-label="Menu"
                onClick={() => open("Wayline")}
              >
                W
              </button>
              <h2>Command</h2>
              <span>Fri, Nov 14 &nbsp;·&nbsp; 6:4{approved ? 3 : 2} AM CT</span>
              <button
                className="live"
                title="Play 22-second demo (P)"
                onClick={replay}
              >
                <b />
                {play ? "Demo, updated 12s ago" : "Demo · Replay 22s"}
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
                  <button onClick={() => setQuery("")}>
                    <X />
                  </button>
                )}
                {query && (
                  <div className="results paper">
                    {matches.length
                      ? matches.map((r) => (
                          <button key={r} onClick={() => openRecord(r)}>
                            {r}
                          </button>
                        ))
                      : "No matching trucks"}
                  </div>
                )}
              </div>
              <button
                aria-label="Notifications"
                className="outline"
                onClick={() => open("Notifications")}
              >
                <Bell />
              </button>
              <button className="black" onClick={() => open("Ask Wayline")}>
                <Brain /> Ask Wayline
              </button>
            </header>
            <Decisions
              pending={pending}
              handled={handled}
              review={review}
              decide={decide}
              reset={reset}
              expandAll={play}
            />
            <MapStage
              open={open}
              review={inspect}
              approved={approved}
              late={late}
              pending={pending.length}
              handled={handled}
              notify={opts.notify}
              planner={showPlan}
              onPlanTrip={planTrip}
              playing={play}
              intro={play && moment === 0}
            />
            <Truck
              open={open}
              approved={approved}
              late={late}
              prefs={opts}
              message={() => messageDriver(PRIMARY_DRIVER)}
              playing={play}
            />
            {small && (
              <div className="mobile-nav paper">
                {["Map", "Decisions", "T-214", "Planner"].map((s) => (
                  <button
                    key={s}
                    aria-pressed={page === s}
                    onClick={() => (s === "Planner" ? showPlan() : setPage(s))}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            {(id !== null || panel) && (
              <div
                className={
                  "dimmer " + (play && moment >= 14 ? "dispatching" : "")
                }
                ref={menu}
                onClick={(e) => {
                  if (e.target === e.currentTarget) close();
                }}
              >
                {id !== null ? (
                  <Review
                    id={id}
                    close={close}
                    edit={edit}
                    setEdit={setEdit}
                    decide={decide}
                    done={play ? approved : resolved[id] === true}
                    prefs={play ? defaults : (prefs[id] ?? defaults)}
                    save={(p) => setPrefs({ ...prefs, [id]: p })}
                  />
                ) : (
                  <section
                    role="dialog"
                    aria-modal="true"
                    aria-label={panel}
                    className="paper popup"
                  >
                    <div className="line">
                      <h2>{panel}</h2>
                      <button onClick={close} aria-label="Close">
                        <X />
                      </button>
                    </div>
                    {extra()}
                  </section>
                )}
              </div>
            )}
            {id === 0 && approved && (
              <div className="outgoing">
                {opts.notify && <span>TX-6 route to Rajesh</span>}
                {opts.email && <span>New ETA to Bluebonnet Foods</span>}
              </div>
            )}
            {notice !== null && id === null && (
              <div role="status" className="toast">
                <i>
                  <Check />
                </i>
                {notice === 0 && approved
                  ? "Reroute approved. " +
                    (opts.notify
                      ? "Rajesh has the new route."
                      : "Driver alerts off.")
                  : cards[notice].agent +
                    " plan " +
                    (resolved[notice] ? "approved" : "rejected") +
                    "."}
                <button
                  onClick={() => {
                    resolve((prev) => {
                      const n = { ...prev };
                      delete n[notice];
                      return n;
                    });
                    setToast(null);
                  }}
                >
                  Undo
                </button>
              </div>
            )}
            {play && (
              <div className="pointer">
                <svg viewBox="0 0 24 30">
                  <path
                    d="M2 2L22 18H13L9 27Z"
                    stroke="white"
                    strokeWidth="2"
                    fill="black"
                  />
                </svg>
              </div>
            )}
          </div>
          {play && (
            <button className="exit-film" onClick={() => setPlay(false)}>
              Exit replay <X size={14} />
            </button>
          )}
        </div>
      )}
    </>
  );
}
