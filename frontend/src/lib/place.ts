/**
 * Compact display names for geocoded places.
 *
 * The geocoder returns full OpenStreetMap display names such as
 * "Fort Worth, Tarrant County, Texas, United States", which overflow the
 * detail panel and map labels. The UI shows "Fort Worth, TX" and keeps the
 * full name for tooltips, search and the printed trip sheet.
 */

const US_STATES: Record<string, string> = {
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  "district of columbia": "DC",
  florida: "FL",
  georgia: "GA",
  hawaii: "HI",
  idaho: "ID",
  illinois: "IL",
  indiana: "IN",
  iowa: "IA",
  kansas: "KS",
  kentucky: "KY",
  louisiana: "LA",
  maine: "ME",
  maryland: "MD",
  massachusetts: "MA",
  michigan: "MI",
  minnesota: "MN",
  mississippi: "MS",
  missouri: "MO",
  montana: "MT",
  nebraska: "NE",
  nevada: "NV",
  "new hampshire": "NH",
  "new jersey": "NJ",
  "new mexico": "NM",
  "new york": "NY",
  "north carolina": "NC",
  "north dakota": "ND",
  ohio: "OH",
  oklahoma: "OK",
  oregon: "OR",
  pennsylvania: "PA",
  "rhode island": "RI",
  "south carolina": "SC",
  "south dakota": "SD",
  tennessee: "TN",
  texas: "TX",
  utah: "UT",
  vermont: "VT",
  virginia: "VA",
  washington: "WA",
  "west virginia": "WV",
  wisconsin: "WI",
  wyoming: "WY",
};

/** "Fort Worth, Tarrant County, Texas, United States" -> "Fort Worth, TX". */
export function shortPlace(label: string): string {
  const parts = label
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 2) return parts.join(", ");
  const [name, ...rest] = parts;
  const state = rest.map((p) => US_STATES[p.toLowerCase()]).find(Boolean);
  if (state) return `${name}, ${state}`;
  // Elsewhere: name plus the region before the country (skip postcodes).
  const region = rest
    .slice(0, -1)
    .reverse()
    .find((p) => !/\d/.test(p));
  return region ? `${name}, ${region}` : name;
}

/** "Fort Worth, Tarrant County, Texas, United States" -> "Fort Worth". */
export function cityName(label: string): string {
  return shortPlace(label).split(",")[0].trim();
}
