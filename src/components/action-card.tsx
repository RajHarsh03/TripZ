import { useState, type ReactNode } from "react";
import { useApp } from "@/client/context";
import { expensePreview, matchMember, type ActionDraft } from "@/shared/action-draft";
import { fmt, money, paise, type Trip } from "@/shared/model";
import { UserError } from "@/shared/user-error";
import { ChooseRecord, editPreview } from "@/shared/edit-preview";
import { Button, Dropdown } from "./ui";

export type ChatWrite = { path: string; body: unknown; message: string; method?: "PATCH" };

function preview(action: Exclude<ActionDraft, { kind: "checklist" }>, trip: Trip, self: string, selected?: string): {
  details: ReactNode; write?: ChatWrite; title?: string; options?: [string, string][];
} {
  switch (action.kind) {
    case "edit": {
      try {
        const { title, details, ...write } = editPreview(action, trip, selected);
        return { title, details: details.map((line, i) => <div key={i}>{line}</div>),
          write: { ...write, method: "PATCH" } };
      } catch (error) {
        if (error instanceof ChooseRecord) return { details: error.message, options: error.options };
        if (error instanceof UserError) return { details: error.message };
        throw error;
      }
    }
    case "expense": {
      let people;
      try {
        people = expensePreview(action, trip, self);
      } catch (error) {
        if (error instanceof UserError) return { details: error.message };
        throw error;
      }
      const { body, shares } = people;
      return {
        details: <>
          <div>{fmt(action.date, true)} · {action.category}</div>
          <div>{money(body.amount)} · Paid by {people.payer.name}</div>
          <strong>{body.method} split</strong>
          {people.members.map(m => <div className="between" key={m.id}>
            <span>{m.name}{body.method === "Percentage" && " · " + body.weights[m.id] / 100 + "%"}</span>
            <b>{money(shares[m.id])}</b>
          </div>)}
          {!!action.exclude?.length && <small>Excluded: {action.exclude.map(label => matchMember(label, trip, self)?.name).join(", ")}</small>}
        </>,
        write: { path: "expenses", message: "Expense added", body },
      };
    }
    case "activity": {
      if (action.date < trip.start || action.date > trip.end)
        return { details: "Trip dates changed. Send a new activity date." };
      const { title, date, start, end, location, notes, cost } = action;
      const overlap = trip.activities.some(a => a.date === date && a.start < end && a.end > start);
      return {
        details: <>
          <div>{fmt(date, true)} · {start} – {end}</div>
          <div>{location} · {trip.zone}</div>
          <div>Estimate · {money(paise(cost))}</div>
          {notes && <div>{notes}</div>}
          {overlap && <small>Overlaps an existing activity.</small>}
        </>,
        write: { path: "activities", message: "Activity added", body: { title, date, start, end, location, notes, cost: paise(cost) } },
      };
    }
    case "booking": {
      const { title, type, status, start, end, ref, notes } = action;
      return {
        details: <>
          <div>{type} · {status} · {ref}</div>
          <div>{start.replace("T", " ")} – {end.replace("T", " ")} ({trip.zone})</div>
          {notes && <div>{notes}</div>}
          <small>Records details in TripZ only. No reservation will be made.</small>
        </>,
        write: { path: "reservations", message: "Booking added", body: { title, type, status, start, end, ref, notes } },
      };
    }
    case "poll":
      return {
        details: <ol>{action.options.map(option => <li key={option}>{option}</li>)}</ol>,
        write: { path: "polls", message: "Poll created", body: { question: action.question, options: action.options } },
      };
  }
}

export function ActionCard({ action, confirm, discard, disabled, assigned, assign }: {
  action: ActionDraft; confirm: (write: ChatWrite) => void; discard: () => void; disabled: boolean;
  assigned?: Record<string, string>; assign: (selection?: Record<string, string>) => void;
}) {
  const { t, user, edit } = useApp();
  const [selected, select] = useState<string>();
  if (!edit) return <div>You can’t add items to this trip.</div>;
  if (action.kind === "checklist") {
    const { title, items } = action;
    const options = [["", "Unassigned"], ...t.members.map(m => [m.id, m.name])];
    const tasks = items.map((title, i) => ({
      title, who: t.members.find(m => m.id === assigned?.[i])?.id ?? "",
    }));
    const create = () => confirm({ path: "checklists", message: "Checklist created", body: { title, items: tasks } });
    return <section className="aiDraft">
      <small>Checklist · Not saved</small>
      <h3>{title}</h3>
      {assigned ? <>
        <div>Who should handle each item?</div>
        <fieldset className="aiAssignments" disabled={disabled}>
          {tasks.map(({ title, who }, i) => <div key={i}>
            <b>{title}</b>
            <Dropdown label={"Assign " + title} value={who} options={options}
              onPick={id => assign({ ...assigned, [i]: id })} />
          </div>)}
        </fieldset>
        <div className="aiChoices">
          <Button variant="ghost" disabled={disabled} onClick={() => assign()}>Back</Button>
          <Button disabled={disabled || !tasks.some(task => task.who)} onClick={create}>Create checklist</Button>
        </div>
      </> : <>
        <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
        {items.length > 0 && <strong>Assign these items or leave them unassigned?</strong>}
        <div className="aiChoices">
          <Button variant="ghost" disabled={disabled} onClick={discard}>Discard</Button>
          {items.length > 0 && <Button variant="light" disabled={disabled} onClick={() =>
            assign(Object.fromEntries(items.map((_, i) => [i, matchMember(action.assignees?.[i] ?? "", t, user.id)?.id ?? ""])))
          }>Assign</Button>}
          <Button disabled={disabled} onClick={create}>Create unassigned</Button>
        </div>
      </>}
    </section>;
  }
  const { details, write, title, options } = preview(action, t, user.id, selected);
  return <section className="aiDraft">
    <small>{action.kind === "edit" ? "Edit existing" : "Draft"} · Not saved</small>
    <h3>{title ?? (action.kind === "poll" ? action.question : action.title)}</h3>
    {details}
    {options?.map(([id, label]) => <Button variant="light" disabled={disabled}
      key={id} onClick={() => select(id)} style={{ whiteSpace: "normal", textAlign: "left", overflowWrap: "anywhere" }}>
      {label}
    </Button>)}
    {selected && <Button variant="ghost" disabled={disabled} onClick={() => select(undefined)}>Choose another</Button>}
    <div className="aiChoices">
      <Button disabled={disabled} variant="ghost" onClick={discard}>Discard</Button>
      {write && <Button disabled={disabled} onClick={() => confirm(write)}>
        {action.kind === "edit" ? "Save changes" : action.kind === "poll" ? "Create poll" : "Add " + action.kind}
      </Button>}
    </div>
  </section>;
}
