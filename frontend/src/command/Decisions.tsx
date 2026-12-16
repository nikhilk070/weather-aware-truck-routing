import { useState } from "react";
import { Brain, Check, ChevronDown, Clock3, X } from "lucide-react";
import { cards, compare, tasks } from "./data";

export function Metrics({ id }: { id: number }) {
  return (
    <div className="metrics">
      {cards[id].metrics.map(([name, value, hint]) => (
        <div key={name}>
          <small>{name}</small>
          <b>{value}</b>
          <span>{hint}</span>
        </div>
      ))}
    </div>
  );
}
type Actions = {
  review: (id: number, edit?: boolean) => void;
  decide: (id: number, accept: boolean) => void;
};
export function Decisions({
  pending,
  review,
  decide,
  handled,
  reset,
  expandAll = false,
}: {
  pending: number[];
  handled: number;
  reset: () => void;
  /** Show every card in full (the replay); otherwise one card is open. */
  expandAll?: boolean;
} & Actions) {
  const [group, setGroup] = useState("All"),
    [sort, setSort] = useState(false),
    [chosen, choose] = useState<number | null>(null);
  const inGroup = (g: string) =>
    pending.filter((i) => g === "All" || cards[i].group === g);
  const visible = inGroup(group);
  if (sort) visible.reverse();
  // The card you opened stays open; once it is decided, the next one opens.
  const shown =
    chosen !== null && visible.includes(chosen) ? chosen : visible[0];
  return (
    <section className="requests paper">
      <div className="line">
        <h2>
          Needs you <em>{pending.length}</em>
        </h2>
        <button className="muted" onClick={() => setSort(!sort)}>
          {sort ? "Oldest first" : "Due first"} <ChevronDown size={13} />
        </button>
      </div>
      <p>{128 + handled} handled overnight. These need your call.</p>
      <div className="tabs">
        {["All", "Urgent", "Money", "Drivers"].map((g) => (
          <button
            key={g}
            aria-pressed={g === group}
            onClick={() => setGroup(g)}
          >
            {g} {inGroup(g).length}
          </button>
        ))}
      </div>
      <div className="stack" key={group + sort}>
        {!visible.length && (
          <div className="finished">
            <Check />
            All caught up
            <button
              className="outline"
              onClick={pending.length ? () => setGroup("All") : reset}
            >
              {pending.length ? "See all" : "Reset demo"}
            </button>
          </div>
        )}
        {visible.map((i) => {
          const c = cards[i];
          const folded = !expandAll && i !== shown;
          return (
            <article
              className={
                "choice" +
                (i === 0 ? " priority" : "") +
                (folded ? " folded" : "")
              }
              key={i}
            >
              <div className="agent-row">
                <i>
                  <c.icon />
                </i>
                {c.agent} agent <span>{c.age}m ago</span>
                {c.due && (
                  <time>
                    <Clock3 /> Due {c.due}
                  </time>
                )}
              </div>
              {folded ? (
                <h3>
                  <button
                    className="unfold"
                    aria-expanded="false"
                    onClick={() => choose(i)}
                  >
                    {c.title}
                    <ChevronDown />
                  </button>
                </h3>
              ) : (
                <>
                  <h3>{c.title}</h3>
                  <Metrics id={i} />
                  <div className="reason">
                    <Brain />
                    {c.note}
                  </div>
                  <footer>
                    <button onClick={() => review(i)}>Review</button>·
                    <button onClick={() => review(i, true)}>Edit</button>
                    <button className="black" onClick={() => decide(i, true)}>
                      <Check />
                      {c.action}
                    </button>
                  </footer>
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export type Prefs = { notify: boolean; email: boolean; note: string };
export function Review({
  id,
  done,
  edit,
  setEdit,
  close,
  decide,
  prefs,
  save,
}: {
  id: number;
  done: boolean;
  edit: boolean;
  setEdit: (v: boolean) => void;
  close: () => void;
  decide: Actions["decide"];
  prefs: Prefs;
  save: (p: Prefs) => void;
}) {
  const c = cards[id];
  const [draft, setDraft] = useState(prefs);
  return (
    <aside
      className="paper review"
      role="dialog"
      aria-modal="true"
      aria-label="Decision review"
    >
      <div className="agent-row">
        <i>
          <c.icon />
        </i>
        {c.agent} agent <span>Proposed {c.age}m ago</span>
        <button onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      <h2>{c.title}</h2>
      {c.due && (
        <div className="tag">
          <Clock3 /> Due {c.due}
        </div>
      )}
      {edit ? (
        <div className="editing">
          <h4>Approval instructions</h4>
          {id === 0 && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={draft.notify}
                  onChange={(e) =>
                    setDraft({ ...draft, notify: e.target.checked })
                  }
                />{" "}
                Notify driver on approve
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.email}
                  onChange={(e) =>
                    setDraft({ ...draft, email: e.target.checked })
                  }
                />{" "}
                Email updated ETA to customer
              </label>
            </>
          )}
          <label>
            Dispatch note
            <textarea
              maxLength={250}
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              placeholder="Add a note for the team"
            />
          </label>
          <p>Changes apply to this demo only.</p>
        </div>
      ) : id === 0 ? (
        <>
          <h4>What changes</h4>
          <div className="comparison">
            <table>
              <thead>
                <tr>
                  <th />
                  <th>Now</th>
                  <th>Proposed</th>
                </tr>
              </thead>
              <tbody>
                {compare.map((row) => (
                  <tr key={row[0]}>
                    {row.map((s, i) => (
                      <td key={i}>{s}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h4>Plan across 4 agents</h4>
          <div className="workflow">
            {tasks.map(([agent, action, detail], i) => {
              const off =
                i === 0 ? !prefs.notify : i === 1 ? !prefs.email : false;
              const checked = (done || i === 2) && i !== 3 && !off;
              return (
                <div
                  className={
                    checked ? "checked" : i === 3 || off ? "later" : ""
                  }
                  key={agent}
                >
                  <i>
                    {checked ? <Check /> : i === 3 || off ? "•" : <Clock3 />}
                  </i>
                  <small>{agent} agent</small>
                  <b>{action}</b>
                  <span>
                    {off
                      ? "Skipped by dispatcher"
                      : checked || i === 3
                        ? detail
                        : "Runs when you approve"}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="explain">
            <Brain />
            TxDOT posted the I-35 closure at 6:31 AM. Live traffic shows a 52
            min queue at the detour.
          </div>
        </>
      ) : (
        <>
          <h4>Proposed action</h4>
          <Metrics id={id} />
          <div className="explain">
            <Brain />
            {c.note}
          </div>
        </>
      )}
      {!edit && prefs.note && <p className="note">{prefs.note}</p>}
      <footer>
        {edit ? (
          <>
            <button
              onClick={() => {
                setDraft(prefs);
                setEdit(false);
              }}
            >
              Cancel
            </button>
            <button
              className="black"
              onClick={() => {
                save(draft);
                setEdit(false);
              }}
            >
              Save changes
            </button>
          </>
        ) : (
          <>
            <button disabled={done} onClick={() => decide(id, false)}>
              Reject
            </button>
            <button
              disabled={done}
              className="outline"
              onClick={() => setEdit(true)}
            >
              Edit plan
            </button>
            <button
              className="black"
              disabled={done}
              onClick={() => decide(id, true)}
            >
              <Check />
              {done ? "Approved" : c.action}
            </button>
          </>
        )}
      </footer>
    </aside>
  );
}
