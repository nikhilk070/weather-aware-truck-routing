import {
  Brain,
  ChartNoAxesCombined,
  LayoutGrid,
  ReceiptText,
  Route,
  Settings,
  Shield,
  Truck as TruckIcon,
  Users,
  Wrench,
} from "lucide-react";
import avatar from "../assets/avatar.webp";
import { USER_NAME } from "./data";

const SECTIONS = [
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

/** The left rail: Command (here), the route planner, and a popup per section. */
export function Sidebar({
  openPanel,
  showCommand,
  showPlanner,
}: {
  openPanel: (name: string) => void;
  showCommand: () => void;
  showPlanner: () => void;
}) {
  const go = (name: string) => {
    if (name === "Command") showCommand();
    else if (name === "Route planner") showPlanner();
    else openPanel(name);
  };
  return (
    <nav className="sidebar">
      <button
        className="mark"
        aria-label="Wayline menu"
        title="Wayline · Replay (P)"
        onClick={() => openPanel("Wayline")}
      >
        W
      </button>
      {SECTIONS.map(([name, Icon]) => (
        <button
          key={name}
          title={name}
          aria-label={name}
          className={name === "Command" ? "current" : ""}
          onClick={() => go(name)}
        >
          <Icon />
        </button>
      ))}
      <button title="Settings" aria-label="Settings" onClick={() => openPanel("Settings")}>
        <Settings />
      </button>
      <button
        title={`${USER_NAME} · Profile`}
        aria-label={`Profile, ${USER_NAME}`}
        onClick={() => openPanel("Profile")}
      >
        <img src={avatar} alt="" />
      </button>
    </nav>
  );
}
