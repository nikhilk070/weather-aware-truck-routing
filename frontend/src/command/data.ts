import { Route, Wrench, PackageOpen, ReceiptText, Shield } from "lucide-react";
export const cards = [
  {
    agent: "Route",
    icon: Route,
    age: 2,
    due: "7:10 AM",
    group: "Urgent",
    title: "Reroute T-214 around the I-35 closure",
    action: "Approve reroute",
    note: "I-35 is closed near Waco until 11 AM.",
    metrics: [
      ["ETA", "1:36 PM", "38 min sooner"],
      ["Distance", "+14 mi", "via TX-6"],
      ["Window", "Kept", "2:00 PM"],
    ],
  },
  {
    agent: "Maintenance",
    icon: Wrench,
    age: 9,
    due: "8:00 AM",
    group: "Urgent",
    title: "Send T-118 to the shop and move its load",
    action: "Approve plan",
    note: "DPF pressure fault reported at 6:31 AM.",
    metrics: [
      ["Shop bay", "11:30 AM", "Dallas"],
      ["Load moves to", "T-131", "Priya Nair"],
      ["Est. cost", "$640", "parts, labor"],
    ],
  },
  {
    agent: "Dispatch",
    icon: PackageOpen,
    age: 12,
    due: "",
    group: "Drivers",
    title: "Assign LD-48213, Dallas to Memphis, to Ananya Iyer",
    action: "Assign load",
    note: "Best fit of 4 free drivers on hours and rate.",
    metrics: [
      ["Drive left", "9h 40m", "run needs 7h"],
      ["Empty miles", "12 mi", "to pickup"],
      ["Margin", "$310", "19%, after costs"],
    ],
  },
  {
    agent: "Billing",
    icon: ReceiptText,
    age: 24,
    due: "",
    group: "Money",
    title: "File a $225 detention claim in Houston",
    action: "File claim",
    note: "The signed delivery receipt confirms the delay.",
    metrics: [
      ["Claim", "$225", "at $75/hr"],
      ["On site", "5h 10m", "2h free"],
      ["Proof", "Ready", "3 documents"],
    ],
  },
  {
    agent: "Compliance",
    icon: Shield,
    age: 32,
    due: "",
    group: "Money",
    title: "Review the fuel tax adjustment for LD-48102",
    action: "Approve credit",
    note: "Mileage was reconciled against the trip log.",
    metrics: [
      ["Credit", "$82", "fuel tax"],
      ["State", "Texas", "I-35"],
      ["Proof", "Ready", "2 receipts"],
    ],
  },
];
/** What T-214 is doing, as its status tag and the driver list show it. */
export const t214Status = (approved: boolean, late: boolean) =>
  approved ? "On TX-6" : late ? "At risk" : "Rerouting";
export const fleet = [
  ["T-108", 16, 10, "Moving", "Kavita Rao"],
  ["T-131", 42, 18, "Moving", "Priya Nair"],
  ["T-147", 61, 7, "Moving", "Sneha Patel"],
  ["T-118", 84, 18, "Stopped", "Arjun Mehta"],
  ["T-152", 72, 32, "At risk", "Ananya Iyer"],
  ["T-184", 93, 35.5, "Moving", "Vikram Singh"],
  ["T-202", 11.5, 52, "Moving", "Meera Joshi"],
  ["T-206", 27, 67.3, "Moving", "Suresh Reddy"],
  ["T-219", 89, 61.5, "At risk", "Rohan Gupta"],
  ["T-224", 51.5, 84.4, "Stopped", "Karan Malhotra"],
] as const;
export const compare = [
  ["Route", "I-35 South", "TX-6 South"],
  ["ETA", "2:14 PM", "1:36 PM"],
  ["Window", "14 min late", "Kept, 24 min early"],
  ["Distance", "186 mi", "200 mi"],
  ["Fuel cost", "$118", "$129"],
];
export const tasks = [
  ["Route", "Send the TX-6 route to Rajesh’s tablet", "Sent to Rajesh, 6:43 AM"],
  ["Customer", "Email Bluebonnet Foods the new ETA, 1:36 PM", "Email sent, 6:43 AM"],
  ["Compliance", "Check Rajesh’s hours on the new route", "Checked, 3h 36m left after delivery"],
  ["Billing", "Add 14 mi to the trip sheet for fuel tax", "Runs after delivery"],
];
/** The dispatcher using this workspace. */
export const USER_NAME = "Nikhil Kumar";
/** T-214's driver, the one the demo story follows. */
export const PRIMARY_DRIVER = "Rajesh Sharma";
/** Every truck as a searchable line: truck · driver · status (· load). */
export const directory = [
  "T-214 · Rajesh Sharma · LD-48190 · Fort Worth to Austin",
  ...fleet.map(([id, , , status, name]) => [id, name, status].join(" · ")),
];
type DriverRow = [name: string, truck: string, status: string];
/** Driver, truck and what the truck is doing, sorted by name. T-214's
 * status is left blank: it follows the reroute (see `t214Status`). */
export const drivers: DriverRow[] = [
  [PRIMARY_DRIVER, "T-214", ""] as DriverRow,
  ...fleet.map(([id, , , status, name]): DriverRow => [name, id, status]),
].sort((a, b) => a[0].localeCompare(b[0]));
