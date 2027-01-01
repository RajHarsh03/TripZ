import FilePreview from "./file-preview";
import { useLayoutEffect, useRef, useState } from "react";
import {
  Plane,
  CalendarDays,
  Clock3,
  ArrowLeft,
  ArrowRight,
  Plus,
  Receipt,
  Wallet,
  Vote,
  Check,
  ChartPie,
  Users,
  Settings,
  LayoutDashboard,
  ListChecks,
  Ticket,
  Paperclip,
  Pencil,
  ChevronRight,
  ChevronLeft,
  UserPlus,
  Ellipsis,
  Trash2,
  Archive,
  Copy,
  ExternalLink,
  ChevronDown,
} from "lucide-react";
import { useApp } from "@/client/context";
import { days, fmt, range, plus, money } from "@/shared/model";
import {
  Avatar,
  Dropdown,
  DeleteIcon,
  Group,
  Heading,
  Button,
  Empty,
  Tabs,
  Menu,
  Option,
} from "./ui";
import { Finance } from "./finance";
const nav = {
  Overview: LayoutDashboard,
  Itinerary: CalendarDays,
  Bookings: Ticket,
  Expenses: Receipt,
  Budget: ChartPie,
  Checklists: ListChecks,
  Polls: Vote,
  Members: Users,
  Settings,
};
export function Workspace() {
  const { t, go, page, user } = useApp(),
    role = t.members.find((x) => x.id === user.id)?.role;
  const section = page === "Balances" ? "Expenses" : page;
  return (
    <div className="work">
      <button className="row back" onClick={() => go()}>
        <ArrowLeft />
        All trips
      </button>
      <div className="tripHead between">
        <div className="row">
          <img src={"/" + t.pic + ".jpg"} alt={t.place} />
          <div>
            <h1>{t.title}</h1>
            <p>
              {t.place} · {range(t)}
            </p>
          </div>
        </div>
        <button className="row" onClick={() => go(t.id, "Members")}>
          <Group t={t} />
          <span className="tag">{t.archived ? "Archived" : role}</span>
        </button>
      </div>
      <div className="frame">
        <label className="picker">
          Trip section
          <Dropdown
            label="Trip section"
            options={Object.keys(nav)}
            value={section}
            onPick={(next) => go(t.id, next)}
          />
        </label>
        <aside>
          {Object.entries(nav).map(([key, Icon]) => (
            <button
              key={key}
              aria-current={section === key ? "page" : undefined}
              onClick={() => go(t.id, key)}
            >
              <Icon />
              {key}
            </button>
          ))}
        </aside>
        <section className="content" key={page}>
          {t.archived && <p className="notice">Archived trip · Read only</p>}
          {page === "Itinerary" ? (
            <Agenda />
          ) : page === "Bookings" ? (
            <Bookings />
          ) : page === "Checklists" ? (
            <Lists />
          ) : page === "Members" ? (
            <Members />
          ) : page === "Settings" ? (
            <Preferences />
          ) : page === "Polls" ? (
            <Polls />
          ) : section === "Expenses" ? (
            <>
              <Tabs
                items={["Expenses", "Balances"]}
                value={page}
                onPick={(next) => go(t.id, next)}
              />
              <Finance />
            </>
          ) : page === "Budget" ? (
            <Finance />
          ) : (
            <Overview />
          )}
        </section>
      </div>
    </div>
  );
}
function Overview() {
  const { t, go, open, edit, owner, user } = useApp(),
    { spent, net } = t.summary!,
    tasks = t.lists.flatMap((l) => l.items);
  const links = [
    ["Itinerary", t.activities.length + " activities"],
    ["Bookings", t.bookings.length + " bookings"],
    [
      "Checklists",
      tasks.filter((x) => x.done).length + " of " + tasks.length + " done",
    ],
    ["Balances", money(net[user.id]) + " your balance"],
  ];
  return (
    <>
      <Heading title="Overview">
        {edit && (
          <div className="row overviewActions">
            {owner && (
              <Button variant="light" onClick={() => open("editTrip", t.id)}>
                <Pencil />
                Edit trip
              </Button>
            )}
            <Button onClick={() => open("expense")}>
              <Plus />
              Add expense
            </Button>
          </div>
        )}
      </Heading>
      <div className="overview">
        <button
          className="scene"
          onClick={() => go(t.id, "Itinerary")}
          style={{ backgroundImage: "url(/" + t.pic + ".jpg)" }}
        >
          <span>
            {days(t)} days in {t.place}
          </span>
          <ArrowRight />
        </button>
        <button className="panel summary" onClick={() => go(t.id, "Budget")}>
          {owner ? "Trip spending" : "Shared bills"}<h2>{money(spent)}</h2>
          <progress max={t.budget || spent || 1} value={spent} />
          <p>
            {owner
              ? money(Math.abs(t.budget - spent)) + (spent > t.budget ? " over budget" : " remaining")
              : "Your share " + money(t.summary!.owed[user.id])}
          </p>
        </button>
      </div>
      <div className="two">
        {links.map(([key, val]) => {
          const Icon =
            key === "Balances" ? Wallet : nav[key as keyof typeof nav];
          return (
            <button
              key={key}
              className="panel between"
              onClick={() => go(t.id, key)}
            >
              <div className="row">
                <Icon />
                <div>
                  <strong>{key}</strong>
                  <p>{val}</p>
                </div>
              </div>
              <ChevronRight />
            </button>
          );
        })}
      </div>
      <Heading title="First day" />
      <Timeline date={t.start} />
    </>
  );
}
function Timeline({ date }: { date: string }) {
  const { t, open, edit } = useApp();
  const rows = t.activities
    .filter((x) => x.date === date)
    .sort((a, b) => a.start.localeCompare(b.start));
  return (
    <>
      {!rows.length && (
        <Empty>
          Nothing planned for {fmt(date)}.
          {edit && (
            <Button onClick={() => open("activity", "", date)}>
              Plan an activity
            </Button>
          )}
        </Empty>
      )}
      {rows.map((x) => (
        <article className="event" key={x.id}>
          <time>
            {x.start}
            <small>{x.end}</small>
          </time>
          <div className="panel between deleteRow">
            <div>
              <h3>{x.title}</h3>
              <p>
                {[x.location, money(x.cost) + " estimate"]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {x.notes && <p>{x.notes}</p>}
              {rows.some(
                (y) => x !== y && x.start < y.end && x.end > y.start,
              ) && <small className="warning">Overlapping times</small>}
            </div>
            {edit && (
              <span className="itemActions">
                <Button
                  aria-label="Edit activity"
                  variant="icon"
                  onClick={() => open("activity", x.id)}
                >
                  <Pencil />
                </Button>
                <DeleteIcon
                  item="activity"
                  onDelete={() => open("delete", x.id, "activity")}
                />
              </span>
            )}
          </div>
        </article>
      ))}
    </>
  );
}
function Agenda() {
  const { t, open, edit } = useApp();
  const [view, pick] = useState("Day plan"),
    [day, set] = useState(0);
  const n = days(t),
    date = plus(t.start, day),
    start = Math.floor(day / 7) * 7;
  return (
    <>
      <Heading title="Itinerary">
        {edit && (
          <Button onClick={() => open("activity", "", date)}>
            <Plus />
            Add activity
          </Button>
        )}
      </Heading>
      <div className="between wrap">
        <Tabs items={["Day plan", "Calendar"]} value={view} onPick={pick} />
        <span className="row muted">
          <Clock3 />
          {t.zone}
        </span>
      </div>
      <div className="days">
        <button
          aria-label="Previous week"
          disabled={!start}
          onClick={() => set(start - 7)}
        >
          <ChevronLeft />
        </button>
        {Array.from(
          { length: Math.min(7, n - start) },
          (_, i) => i + start,
        ).map((i) => (
          <button key={i} aria-pressed={day === i} onClick={() => set(i)}>
            Day {i + 1}
            <small>{fmt(plus(t.start, i))}</small>
          </button>
        ))}
        <button
          disabled={start + 7 >= n}
          aria-label="Next week"
          onClick={() => set(start + 7)}
        >
          <ChevronRight />
        </button>
      </div>
      {view === "Calendar" ? (
        <div className="week">
          {Array.from(
            { length: Math.min(7, n - start) },
            (_, i) => i + start,
          ).map((i) => (
            <button
              key={i}
              className="panel"
              onClick={() => {
                set(i);
                pick("Day plan");
              }}
            >
              <strong>
                {new Date(plus(t.start, i) + "T12:00").toLocaleDateString(
                  "en-GB",
                  { weekday: "short", day: "numeric", month: "short" },
                )}
              </strong>
              {t.activities
                .filter((x) => x.date === plus(t.start, i))
                .sort((a, b) => a.start.localeCompare(b.start))
                .map((x) => (
                  <p key={x.id}>
                    {x.start} · {x.title}
                  </p>
                ))}
            </button>
          ))}
        </div>
      ) : (
        <Timeline date={date} />
      )}
    </>
  );
}
export function Files({ parent }: { parent?: string }) {
  const { t, edit, owner, user, open, change } = useApp();

  const [retrying, setRetrying] = useState("");
  const files = t.files.filter((f) => !parent || f.parent === parent);
  return (
    <>
      {files.map((f) => (
        <div key={f.id} className="between line deleteRow attachmentRow">
          {f.pending ? (
            <div className="row wrap">
              <span>{f.name} · Upload incomplete</span>
              {edit && (
                <Button
                  variant="light"
                  disabled={!!retrying}
                  onClick={async () => {
                    setRetrying(f.id);
                    try {
                      await change(
                        "File attached",
                        "/attachments/" + f.id + "/finalize",
                      );
                    } finally {
                      setRetrying("");
                    }
                  }}
                >
                  {retrying === f.id ? "Verifying…" : "Retry verification"}
                </Button>
              )}
            </div>
          ) : (
            <FilePreview file={f} />
          )}
          {edit && (owner || f.by === user.id) && (
            <DeleteIcon
              item="file"
              onDelete={() => open("delete", f.id, "file")}
            />
          )}
        </div>
      ))}
      {!parent && !files.length && (
        <Empty>Attach a ticket to a booking or a receipt to an expense.</Empty>
      )}
    </>
  );
}
function Bookings() {
  const { t, open, edit } = useApp(),
    [tab, set] = useState("Reservations");
  return (
    <>
      <Heading title="Bookings & files">
        {edit && (
          <Button onClick={() => open("booking")}>
            <Plus />
            Add booking
          </Button>
        )}
      </Heading>
      <Tabs items={["Reservations", "Files"]} value={tab} onPick={set} />
      {tab === "Files" ? (
        <div className="panel">
          <Files />
        </div>
      ) : (
        <>
          <p className="note">Times shown in {t.zone}</p>
          {!t.bookings.length && (
            <Empty>
              Add your flights, hotel stays and ticket references here.
            </Empty>
          )}
          {[...t.bookings]
            .sort((a, b) => a.start.localeCompare(b.start))
            .map((x) => (
              <div className="panel deleteRow" key={x.id}>
                <div className="between">
                  <span className="row">
                    <span className="tile">
                      {x.type === "Flight" ? <Plane /> : <Ticket />}
                    </span>
                    {x.type} <small className="status">{x.status}</small>
                  </span>
                  {edit && (
                    <span className="itemActions">
                      <Button
                        variant="icon"
                        aria-label="Edit booking"
                        onClick={() => open("booking", x.id)}
                      >
                        <Pencil />
                      </Button>
                      <DeleteIcon
                        item="booking"
                        onDelete={() => open("delete", x.id, "booking")}
                      />
                    </span>
                  )}
                </div>
                <h3>
                  {x.title} · {x.ref}
                </h3>
                <p>
                  {fmt(x.start)} {x.start.slice(11)} – {fmt(x.end)}{" "}
                  {x.end.slice(11)}
                </p>
                <p>{x.notes}</p>
                <Files parent={x.id} />
                {edit && (
                  <Button className="attachFile" variant="ghost" onClick={() => open("attach", x.id)}>
                    <Paperclip />
                    Attach file
                  </Button>
                )}
              </div>
            ))}
        </>
      )}
    </>
  );
}
function Polls() {
  const { t, edit, owner, open, change } = useApp();
  const [saving, setSaving] = useState(false);
  async function vote(id: string, choice: number) {
    setSaving(true);
    try {
      await change("Vote saved", "polls/" + id, { choice }, "PATCH");
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <Heading title="Polls">
        {edit && (
          <Button onClick={() => open("poll")}>
            <Plus />
            Create poll
          </Button>
        )}
      </Heading>
      {!t.polls.length && (
        <Empty>
          {edit ? "Ask the group a question to get started." : "No polls yet."}
        </Empty>
      )}
      {t.polls.map((poll) => (
        <article className="panel deleteRow" key={poll.id}>
          <div className="between">
            <div>
              <h3>{poll.question}</h3>
              <p>
                Asked by{" "}
                {t.members.find((m) => m.id === poll.authorId)?.name ??
                  "a former member"}
              </p>
            </div>
            {edit && (owner || poll.authorId === t.myMemberId) && (
              <span className="itemActions">
                <Button
                  variant="icon"
                  aria-label="Edit poll"
                  onClick={() => open("poll", poll.id)}
                >
                  <Pencil />
                </Button>
                <DeleteIcon
                  item="poll"
                  onDelete={() => open("deletePoll", poll.id)}
                />
              </span>
            )}
          </div>
          {poll.options.map(({ label: name, count }, choice) => {
            const share = poll.total
              ? Math.round((count * 100) / poll.total)
              : 0;
            return (
              <button
                key={name}
                type="button"
                className="pollChoice"
                aria-label={name}
                aria-describedby={poll.id + "-result-" + choice}
                aria-pressed={poll.mine === choice}
                disabled={saving || t.archived || poll.mine !== null}
                onClick={() => void vote(poll.id, choice)}
              >
                <span className="pollMark" aria-hidden="true">
                  {poll.mine === choice && <Check size={13} strokeWidth={3} />}
                </span>
                <strong>{name}</strong>
                <span className="pollResult" id={poll.id + "-result-" + choice}>
                  {count} {count === 1 ? "vote" : "votes"} · <b>{share}%</b>
                </span>
                <span className="pollTrack" aria-hidden="true">
                  <span style={{ width: share + "%" }} />
                </span>
              </button>
            );
          })}
          <p aria-live="polite">
            {poll.total} {poll.total === 1 ? "vote" : "votes"}
            {poll.mine !== null &&
              " · You voted " + poll.options[poll.mine].label}
          </p>
        </article>
      ))}
    </>
  );
}
function Lists() {
  const { t, open, edit, owner, user, change } = useApp();
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = grid.current!;
    const cards = Array.from(container.children) as HTMLElement[];
    if (cards.length < 2 || typeof ResizeObserver === "undefined") return;
    // Span enough grid rows for each card so the next list fits below the shortest one.
    const gap = parseFloat(getComputedStyle(container).columnGap);
    const fit = (card: HTMLElement, height: number) => {
      card.style.gridRowEnd = `span ${Math.ceil((height + gap) / 2)}`;
    };
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) fit(entry.target as HTMLElement, entry.borderBoxSize[0].blockSize);
    });
    for (const card of cards) {
      fit(card, card.getBoundingClientRect().height);
      observer.observe(card, { box: "border-box" });
    }
    container.style.gridAutoRows = "2px";
    container.style.rowGap = "0";
    return () => {
      observer.disconnect();
      container.style.gridAutoRows = "";
      container.style.rowGap = "";
      for (const card of cards) card.style.gridRowEnd = "";
    };
  }, [t.lists]);
  return (
    <>
      <Heading title="Checklists">
        {edit && (
          <Button onClick={() => open("list")}>
            <Plus />
            New list
          </Button>
        )}
      </Heading>
      {!t.lists.length && (
        <Empty>Start a packing list or assign the first trip task.</Empty>
      )}
      <div className="checklistGrid" ref={grid}>
        {t.lists.map((l) => {
          const done = l.items.filter((x) => x.done).length;
          const percent = l.items.length
            ? Math.round((done * 100) / l.items.length)
            : 0;
          return (
            <section className="tasks" key={l.id}>
              <header className="between">
                <div>
                  <h3>{l.title}</h3>
                  <small>
                    {done}/{l.items.length} done
                  </small>
                </div>
                <div className="row">
                  <strong
                    className="taskPercent"
                    style={{
                      backgroundImage: `conic-gradient(#ff8959 ${percent}%, transparent 0)`,
                    }}
                  >
                    <span>{percent}%</span>
                  </strong>
                  {edit && (
                    <Menu
                      label={"Checklist options for " + l.title}
                      trigger={<Ellipsis />}
                    >
                      <Option choose={() => open("list", l.id)}>
                        <Pencil /> Rename
                      </Option>
                      <Option choose={() => open("deleteList", l.id)}>
                        <span className="row deleteList">
                          <Trash2 /> Delete checklist
                        </span>
                      </Option>
                    </Menu>
                  )}
                </div>
              </header>
              <div className="taskBody">
                {!edit && !l.items.length && <p>No items yet.</p>}
                {l.items.map((x) => {
                  const p = t.members.find((m) => m.id === x.who);
                  const canCheck = !t.archived && (!x.who || x.who === user.id);
                  return (
                    <div className="between taskRow deleteRow" key={x.id}>
                      <label className="row">
                        <input
                          type="checkbox"
                          disabled={!canCheck || x.done}
                          checked={x.done}
                          onChange={() =>
                            void change(
                              "Task updated",
                              "/items/" + x.id,
                              { done: true },
                              "PATCH",
                            )
                          }
                        />
                        {x.done ? <s>{x.title}</s> : x.title}
                      </label>
                      <div className="row taskAssignment">
                        {p && (owner ? <Avatar p={p} /> : <span>{p.name}</span>)}
                        {edit && (
                          <span className="itemActions">
                            <Button
                              aria-label="Edit task"
                              variant="icon"
                              onClick={() => open("task", x.id, l.id)}
                            >
                              <Pencil />
                            </Button>
                            <DeleteIcon
                              item="task"
                              onDelete={() => open("delete", x.id, "task")}
                            />
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {edit && (
                  <Button
                    variant="ghost"
                    onClick={() => open("task", "", l.id)}
                  >
                    <Plus />
                    Add item
                  </Button>
                )}
                {owner && l.progress && (
                  <details className="memberProgress">
                    <summary>Member progress</summary>
                    <small>Unassigned items only</small>
                    {l.progress.map(({ memberId, done, total }) => (
                      <div className="between" key={memberId}>
                        <span>{t.members.find(m => m.id === memberId)?.name}</span>
                        <small>{done}/{total}</small>
                        <strong>{Math.round(100 * done / total)}%</strong>
                      </div>
                    ))}
                  </details>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
function Members() {
  const { now, t, open, owner, edit, change, user } = useApp();
  return (
    <>
      <Heading title="Members">
        {edit && owner && (
          <Button onClick={() => open("invite")}>
            <UserPlus />
            Invite
          </Button>
        )}
      </Heading>
      <div className="panel">
        {t.members.map((m) => (
          <div key={m.id} className="between line wrap tripMember">
            <div className="row">
              <Avatar p={m} />
              <div>
                <strong>
                  {m.name}
                  {m.id === user.id && " (you)"}
                </strong>
                <p>{m.email}</p>
              </div>
            </div>
            {owner && edit && m.role !== "Owner" ? (
              <div className="row wrap">
                <Dropdown
                  label={"Role for " + m.name}
                  value={m.role}
                  options={["Editor", "Viewer"]}
                  onPick={(role) =>
                    void change(
                      "Role changed",
                      "members/" + m.id,
                      { role },
                      "PATCH",
                    )
                  }
                />
                <Button
                  variant="danger"
                  onClick={() => open("removeMember", m.id)}
                >
                  Remove
                </Button>
              </div>
            ) : (
              <span className="tag">{m.role}</span>
            )}
          </div>
        ))}
      </div>
      <p>
        Editors can manage plans and their own expenses. Viewers have read-only
        access. Only owners manage invitations and trip settings.
      </p>
      {owner && !t.invites.length && <Empty>No pending invitations.</Empty>}
      {owner && !!t.invites.length && (
        <>
          <Heading title="Invitations" />
          {t.invites.map((i) => (
            <div className="panel between wrap" key={i.id}>
              <div>
                {i.email}
                <p>
                  {i.role} ·{" "}
                  {i.expires <= now
                    ? "Expired"
                    : "Expires " + new Date(i.expires).toLocaleDateString()}
                </p>
              </div>
              {edit && (
                <Button
                  variant="light"
                  onClick={() =>
                    void change(
                      "Invitation revoked",
                      "invites/" + i.id,
                      undefined,
                      "DELETE",
                    )
                  }
                >
                  Revoke
                </Button>
              )}
            </div>
          ))}
        </>
      )}
    </>
  );
}
function Preferences() {
  const { t, owner, edit, open } = useApp();
  return (
    <>
      <Heading title="Trip settings">
        {owner && edit && (
          <Button onClick={() => open("editTrip", t.id)}>
            <Pencil />
            Edit trip
          </Button>
        )}
      </Heading>
      <div className="panel">
        {[
          ["Destination", t.place],
          ["Dates", range(t)],
          ["Time zone", t.zone],
          ["Budget", money(t.budget)],
          ["Currency", "INR"],
        ].map(([a, b]) => (
          <div className="between line" key={a}>
            {a}
            <strong>{b}</strong>
          </div>
        ))}
      </div>

      {!owner && !t.archived && (
        <div className="panel between wrap">
          <div>
            <strong>Leave this trip</strong>
            <p>You’ll need a new invitation to rejoin.</p>
          </div>
          <Button
            variant="danger"
            style={{ marginInlineStart: "auto" }}
            onClick={() => open("leaveTrip")}
          >
            Leave trip
          </Button>
        </div>
      )}
      {owner && edit && <PaymentSettings />}
      {owner && edit && <PublicAccess />}
      {owner && (
        <div className="panel tripActions">
          {edit && (
            <div className="between line wrap">
              <div>
                <strong>Archive trip</strong>
                <p>Move this trip to Archived and make it read-only.</p>
              </div>
              <Button variant="light" onClick={() => open("archive")}>
                <Archive />
                Archive trip
              </Button>
            </div>
          )}
          <div className="between line wrap">
            <div>
              <strong>Delete trip</strong>
              <p>Remove this trip for everyone. This can’t be undone.</p>
            </div>
            <Button variant="danger" onClick={() => open("deleteTrip", t.id)}>
              <Trash2 />
              Delete trip
            </Button>
          </div>
        </div>
      )}
      {owner && <ActivityHistory key={t.version} />}
    </>
  );
}
function PaymentSettings() {
  const { t, change } = useApp();
  const [busy, setBusy] = useState(false);
  const pending = t.payments.some((p) => p.state === "Pending");
  const enabled = !!t.autoManagePayments;
  async function toggle() {
    setBusy(true);
    try {
      await change(
        enabled ? "Direct repayments enabled" : "Automatic adjustments enabled",
        "/trips/" + t.id,
        { autoManagePayments: !enabled },
        "PATCH",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel publicAccess">
      <h3>Repayments</h3>
      <div className="between">
        <div>
          <strong>Auto manage payments</strong>
          <p id="paymentDetails">
            Offset debts across the group to reduce transfers. When off, members
            repay the person who paid each bill. TripZ never moves money.
            {pending && " Resolve pending payments to change this setting."}
          </p>
        </div>
        <button type="button" className="shareSwitch" role="switch"
          aria-label="Auto manage payments" aria-describedby="paymentDetails"
          aria-checked={enabled} disabled={busy || pending} onClick={toggle} />
      </div>
    </section>
  );
}

function PublicAccess() {
  const { t, change, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const url = t.shareToken ? location.origin + "/share#" + t.shareToken : "";
  async function toggle() {
    setBusy(true);
    setFeedback("");
    try {
      await change(
        url ? "Public access disabled" : "Public link created",
        "sharing",
        undefined,
        url ? "DELETE" : "POST",
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("");
      toast("Link copied");
    } catch {
      setFeedback("Select the link and copy it manually.");
    }
  }
  return (
    <section className="panel publicAccess">
      <h3>Public access</h3>
      <div className="between">
        <div>
          <strong>Allow public view</strong>
          <p id="shareDetails">
            Anyone with the link can view trip dates, destination and itinerary,
            including activity locations. No sign-in required.
          </p>
        </div>
        <button
          type="button"
          className="shareSwitch"
          role="switch"
          aria-label="Allow public view"
          aria-describedby="shareDetails"
          aria-checked={!!url}
          disabled={busy}
          onClick={toggle}
        />
      </div>
      {url && (
        <>
          <div className="row wrap shareLink">
            <input
              readOnly
              aria-label="Public trip link"
              value={url}
              onFocus={(e) => e.target.select()}
            />
            <Button onClick={copy}>
              <Copy />
              Copy link
            </Button>
            <a
              className="btn light"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink />
              Preview
            </a>
          </div>
          <small role="status">
            {feedback || "Turning this off permanently disables this link."}
          </small>
        </>
      )}
    </section>
  );
}
function ActivityHistory() {
  const { t, historyPage } = useApp();
  const [entries, setEntries] = useState(t.log);
  const [cursor, setCursor] = useState(t.nextHistory);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  async function more() {
    if (!cursor || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const page = await historyPage(cursor);
      setEntries((previous) => [...previous, ...page.log]);
      setCursor(page.nextHistory);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <Heading title="Activity history" />
      <div className="panel activityHistory">
        {entries.map((entry, i) => (
          <p key={i} className="line">
            {entry}
          </p>
        ))}
        {!entries.length && <p>No activity yet.</p>}
        {failed && <p role="alert">Couldn’t load more activity.</p>}
        {cursor && (
          <Button
            variant="ghost"
            disabled={loading}
            onClick={() => void more()}
          >
            {loading ? "Loading…" : failed ? "Try again" : "View more"}
            <ChevronDown />
          </Button>
        )}
      </div>
    </>
  );
}
