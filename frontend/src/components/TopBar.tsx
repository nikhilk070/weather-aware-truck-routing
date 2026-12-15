import { useTheme } from "../lib/theme";
import { useUnits } from "../lib/units";

function Toggle<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: T[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="unittoggle" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o}
          className={`unittoggle__btn${value === o ? " is-active" : ""}`}
          onClick={() => onChange(o)}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

/** Header-right cluster: unit system toggles + light/dark theme switch. */
export function TopBar() {
  const units = useUnits();
  const { theme, toggle } = useTheme();
  return (
    <div className="topbar">
      <Toggle label="Distance unit" options={["mi", "km"]} value={units.distance}
              onChange={units.setDistance} />
      <Toggle label="Temperature unit" options={["F", "C"]} value={units.temp}
              onChange={units.setTemp} />
      <Toggle label="Weight unit" options={["lb", "kg"]} value={units.weight}
              onChange={units.setWeight} />
      <button className="themebtn" onClick={toggle} aria-label="Toggle dark mode"
              title={theme === "dark" ? "Switch to light" : "Switch to dark"}>
        {theme === "dark" ? "☀" : "☾"}
      </button>
    </div>
  );
}
