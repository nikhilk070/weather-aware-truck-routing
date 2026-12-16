import { LocateFixed, MapPin } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { fetchSuggestions } from "../api";
import type { Suggestion } from "../types";

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Offer "Use my current location" as the first option (origin field). */
  onLocate?: () => void;
  locating?: boolean;
}

type Option =
  | { kind: "locate"; key: string; text: string }
  | { kind: "place"; key: string; text: string; place: Suggestion };

const MIN_QUERY = 3;
const DEBOUNCE_MS = 250;

/**
 * Wayline `.field` text input with debounced place autocomplete, backed by the
 * Django `/api/geocode/` endpoint (OpenStreetMap / Nominatim). Renders the same
 * markup as the reference trip form; the listbox only appears while focused.
 */
export function PlaceInput({
  label,
  value,
  onChange,
  placeholder,
  disabled,
  onLocate,
  locating = false,
}: Props) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // The last text the user typed. Values set any other way (defaults, swap,
  // recents, a picked suggestion) never trigger a lookup, so the geocoder
  // (Nominatim, rate-limited) is only queried for real typing.
  const typed = useRef<string | null>(null);
  const listId = useId();

  // Debounced lookup of typed text.
  useEffect(() => {
    if (value !== typed.current || value.trim().length < MIN_QUERY) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const results = await fetchSuggestions(value.trim(), controller.signal);
      if (controller.signal.aborted) return;
      setSuggestions(results);
      setActive(-1);
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  const options: Option[] = [
    ...(onLocate
      ? [
          {
            kind: "locate" as const,
            key: "locate",
            text: locating ? "Finding your location…" : "Use my current location",
          },
        ]
      : []),
    ...suggestions.map((s) => ({
      kind: "place" as const,
      key: `${s.lat},${s.lng},${s.label}`,
      text: s.label,
      place: s,
    })),
  ];
  const visible = open && !disabled && options.length > 0;

  const choose = (option: Option) => {
    setOpen(false);
    setActive(-1);
    if (option.kind === "locate") {
      if (!locating) onLocate?.();
      return;
    }
    typed.current = null;
    setSuggestions([]);
    onChange(option.place.label);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && visible) {
      e.stopPropagation();
      setOpen(false);
      return;
    }
    if (!visible) {
      if (e.key === "ArrowDown") setOpen(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      choose(options[active]);
    }
  };

  return (
    <label className="field field--place">
      <span className="field__label">{label}</span>
      <input
        value={value}
        onChange={(e) => {
          typed.current = e.target.value;
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        disabled={disabled}
        required
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={listId}
        aria-activedescendant={visible && active >= 0 ? `${listId}-${active}` : undefined}
      />
      {visible && (
        <ul className="place-menu" id={listId} role="listbox" aria-label={`${label} suggestions`}>
          {options.map((option, i) => (
            <li
              key={option.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`place-menu__opt${i === active ? " is-active" : ""}${
                option.kind === "locate" ? " place-menu__opt--locate" : ""
              }`}
              // mousedown + preventDefault keeps focus in the input so the
              // blur handler doesn't close the list before the pick lands.
              onMouseDown={(e) => {
                e.preventDefault();
                choose(option);
              }}
              onMouseEnter={() => setActive(i)}
            >
              {option.kind === "locate" ? (
                <LocateFixed size={14} aria-hidden />
              ) : (
                <MapPin size={14} aria-hidden />
              )}
              <span>{option.text}</span>
            </li>
          ))}
        </ul>
      )}
    </label>
  );
}
