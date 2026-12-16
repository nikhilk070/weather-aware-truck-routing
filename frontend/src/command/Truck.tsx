import { useState } from "react";
import {
  ArrowUpRight,
  Brain,
  ChevronDown,
  ChevronUp,
  Clock3,
  Fuel,
  Phone,
  Route,
  ThermometerSnowflake,
} from "lucide-react";
import reefer from "../assets/reefer.webp";
import driver from "../assets/marcus.webp";
import type { Prefs } from "./Decisions";
import { t214Status } from "./data";
export function Truck({
  open,
  approved,
  late,
  prefs,
  message,
  playing = false,
}: {
  open: (s: string) => void;
  /** Open the conversation with this truck's driver. */
  message: () => void;
  approved: boolean;
  late: boolean;
  prefs: Prefs;
  /** The replay shows today's activity; otherwise it opens on request. */
  playing?: boolean;
}) {
  const [history, setHistory] = useState(false);
  const showHistory = playing || history;
  const timeline = [
    ...(approved && prefs.notify
      ? [["Route agent sent the TX-6 route to Rajesh", "6:43 AM"]]
      : []),
    ...(approved && prefs.email
      ? [["Customer agent emailed Bluebonnet Foods", "6:43 AM"]]
      : []),
    ...(approved
      ? [
          [
            "Compliance agent checked hours, 3h 36m left after delivery",
            "6:42 AM",
          ],
        ]
      : [["Customer agent sent an ETA to Bluebonnet Foods", "6:40 AM"]]),
    ["Left Fort Worth yard on time", "6:12 AM"],
    ["Pre-trip inspection passed, no defects", "5:58 AM"],
  ];
  const updates = [
    prefs.email ? "Bluebonnet Foods gets the new ETA" : "",
    prefs.notify ? "Rajesh gets turn by turn directions" : "",
  ]
    .filter(Boolean)
    .join(" and ");
  return (
    <aside className="vehicle paper">
      <div className="line">
        <div>
          <h2>T-214</h2>
          <small>Sleeper tractor, reefer 53 ft</small>
        </div>
        <div className={"tag " + (approved ? "success" : "")}>
          <b />
          {t214Status(approved, late)}
        </div>
        <button
          aria-label="Truck details"
          className="outline"
          onClick={() => open("Truck details")}
        >
          <ArrowUpRight />
        </button>
      </div>
      <img
        src={reefer}
        className="reefer"
        alt="White tractor and refrigerated trailer"
      />
      <div className="line driver">
        <img src={driver} alt="" />
        <div>
          <b>Rajesh Sharma</b>
          <small>Driver, 6 years, 0 incidents</small>
        </div>
        <button
          className="outline"
          onClick={message}
          aria-label="Contact driver"
        >
          <Phone />
        </button>
      </div>
      <div className="cargo">
        <div className="line">
          <b>LD-48190</b>
          <span>Produce, 41,200 lb</span>
        </div>
        <div className="line">
          <div>
            Fort Worth, TX<small>Left 6:12 AM</small>
          </div>
          <div>
            Austin, TX<small>Window 2:00 PM</small>
          </div>
        </div>
        <div className="progress-line">
          <i />
        </div>
        <div className="line">
          <strong>ETA {late ? "2:14" : "1:36"} PM</strong>
          <span>{late ? "14 min late" : "24 min early"}, 112 mi to go</span>
        </div>
      </div>
      <div className="gauges">
        {(
          [
            [Clock3, "Drive time left", "10h 30m"],
            [Fuel, "Fuel", "64%"],
            [ThermometerSnowflake, "Trailer temp", "36.4°F"],
            [Route, "Speed", "61 mph"],
          ] as const
        ).map(([Icon, label, value]) => (
          <div key={label}>
            <span>
              <Icon />
              {label}
            </span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <div className="explain">
        <Brain />
        {late
          ? "I-35 is closed near Waco. The original route arrives 14 minutes after the delivery window."
          : approved
            ? "TX-6 approved at 6:43 AM. Billing will log the extra miles after delivery."
            : updates
              ? "If you approve the reroute, " + updates + "."
              : "The reroute will be recorded without sending notifications."}
      </div>
      <div className={"today" + (playing ? "" : " foldable")}>
        {playing ? (
          <small>Today</small>
        ) : (
          <button
            className="unfold"
            aria-expanded={history}
            onClick={() => setHistory(!history)}
          >
            Today · {approved ? 4 : 3} updates
            {history ? <ChevronUp /> : <ChevronDown />}
          </button>
        )}
        {showHistory &&
          timeline.slice(0, approved ? 4 : 3).map(([info, time]) => (
            <div key={info}>
              {info}
              <time>{time}</time>
            </div>
          ))}
      </div>
      <footer>
        <button className="outline" onClick={message}>
          Message driver
        </button>
        <button className="black" onClick={() => open("Load LD-48190")}>
          Open load
        </button>
      </footer>
    </aside>
  );
}
