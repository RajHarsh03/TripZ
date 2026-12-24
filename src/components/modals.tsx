import { useState } from "react";
import { z } from "zod";
import { useApp } from "@/client/context";
import {
  pollFields,
  allocate,
  paise,
  ensure,
  today,
  money,
  categories,
  type Shares,
} from "@/shared/model";
import { Plus, X } from "lucide-react";
import { Button, Dialog, Field, Select, Tabs } from "./ui";
import { UserError, userMessage } from "@/shared/user-error";
const text = (s: string) => {
  ensure(s.trim(), "Enter a name.");
  return s.trim();
};
async function attachment(form: HTMLFormElement) {
  const f = new FormData(form).get("file");
  if (!(f instanceof File) || !f.size) return;
  ensure(f.size <= 2 * 1024 * 1024, "Choose a file under 2 MB.");
  const header = Array.from(new Uint8Array(await f.slice(0, 8).arrayBuffer()))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
  ensure(
    [
      [".pdf", "application/pdf", "255044462d"],
      [".jpg", "image/jpeg", "ffd8ff"],
      [".jpeg", "image/jpeg", "ffd8ff"],
      [".png", "image/png", "89504e470d0a1a0a"],
    ].some(
      ([ext, mime, start]) =>
        f.name.toLowerCase().endsWith(ext) &&
        f.type === mime &&
        header.startsWith(start),
    ),
    "Choose a valid PDF, JPG or PNG.",
  );
  return f;
}
function Upload({ required = false }: { required?: boolean }) {
  return (
    <>
      <Field
        type="file"
        name="file"
        label="Attachment · PDF, JPG or PNG"
        accept=".jpg,.jpeg,.pdf,.png"
        required={required}
      />
      <small>2 MB per file. Visible to trip members.</small>
    </>
  );
}
function ExpenseForm() {
  const {
      modal: { id },
      t,
      user,
      close,
      change,
    } = useApp(),
    old = t.expenses.find((x) => x.id === id);
  const [method, set] = useState(old?.method || "Equal"),
    [amount, update] = useState(old ? String(old.amount / 100) : ""),
    [selected, select] = useState(
      old ? Object.keys(old.shares) : t.members.map((a) => a.id),
    ),
    [inputs, put] = useState<Record<string, string>>(
      Object.fromEntries(
        Object.entries(old?.weights || {}).map(([k, v]) => [
          k,
          String(v / 100),
        ]),
      ),
    );
  let shares: Shares = {},
    weights: Shares = {},
    err = "";
  try {
    weights = Object.fromEntries(
      selected.map((i) => [
        i,
        method === "Equal" ? 1 : paise(inputs[i] || "0"),
      ]),
    );
    shares = allocate(paise(amount || "0"), method, weights);
  } catch (e) {
    err = userMessage(e);
  }
  return (
    <Dialog
      title={old ? "Edit expense" : "Add expense"}
      label={old ? "Save changes" : "Add expense"}
      close={close}
      submit={async (d, form) => {
        ensure(!err, err);
        ensure(
          t.members.some((m) => m.id === d.payer),
          "Choose a payer.",
        );
        ensure(
          !old || (!old.void && !old.locked && old.by === user.id),
          "This expense is locked.",
        );
        const file = await attachment(form);
        const x = {
          title: text(d.title),
          date: d.date,
          payer: d.payer,
          category: d.category,
          method,
          amount: paise(amount),

          weights,
        };
        await change(
          old ? "Expense updated" : "Expense added",
          old ? "/expenses/" + id : "expenses",
          x,
          old ? "PATCH" : "POST",
          file,
        );
      }}
    >
      <Field
        label="Expense name"
        name="title"
        defaultValue={old?.title}
        placeholder="Enter an expense name"
      />
      <div className="pair">
        <Field
          label="Amount (₹)"
          inputMode="decimal"
          value={amount}
          placeholder="0.00"
          onChange={(e) => update(e.target.value)}
        />
        <Field
          label="Date"
          name="date"
          type="date"
          defaultValue={old?.date || today(t.zone)}
        />
      </div>
      <div className="pair">
        <Select
          label="Paid by"
          name="payer"
          defaultValue={old?.payer || user.id}
          options={t.members.map((p) => [p.id, p.name])}
        />
        <Select
          label="Category"
          name="category"
          options={categories}
          defaultValue={old?.category || "Food"}
        />
      </div>
      <strong>Split between</strong>
      <Tabs
        items={["Equal", "Exact", "Percentage"]}
        value={method}
        onPick={(x) => {
          set(x);
          put({});
        }}
      />
      {t.members.map(({ id: i, name }) => (
        <div key={i} className="between split">
          <label className="row">
            <input
              type="checkbox"
              checked={selected.includes(i)}
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...selected, i]
                    : selected.filter((x) => x !== i),
                )
              }
            />
            {name}
          </label>
          {selected.includes(i) && (
            <div className="row">
              {method !== "Equal" && (
                <input
                  inputMode="decimal"
                  aria-label={name + " " + method}
                  placeholder={method === "Exact" ? "₹" : "%"}
                  value={inputs[i] || ""}
                  onChange={(e) => put({ ...inputs, [i]: e.target.value })}
                />
              )}
              {!err && money(shares[i])}
            </div>
          )}
        </div>
      ))}
      {amount && err && <p className="warning">{err}</p>}
      <Upload />
    </Dialog>
  );
}
export function Modals() {
  const {
    modal: { kind, id, extra },
    data,
    t,
    user,
    owner,
    edit,
    close,
    change,
    go,
  } = useApp();
  if (kind === "removeMember" || kind === "leaveTrip") {
    const leaving = kind === "leaveTrip";
    const target = t.members.find((m) => m.id === (leaving ? user.id : id));
    if (!target || target.role === "Owner" || (!leaving && !owner)) return null;
    const label = leaving ? "Leave trip" : "Remove member";
    return (
      <Dialog
        title={label + "?"}
        label={label}
        close={close}
        submit={async () => {
          await change(
            leaving ? "You left the trip" : "Member removed",
            leaving ? "leave" : "members/" + target.id,
            undefined,
            "DELETE",
          );
        }}
      >
        <p>
          {leaving ? "You" : target.name} will lose access to{" "}
          <strong>{t.title}</strong> and need a new invitation to rejoin.
          Existing expenses stay on record. Votes will be removed and tasks
          unassigned.
        </p>
      </Dialog>
    );
  }
  if (kind === "deleteTrip") {
    const target = data.trips.find((trip) => trip.id === id);
    if (
      !target ||
      !target.members.some(
        (m) => m.role === "Owner" && m.id === target.myMemberId,
      )
    )
      return (
        <Dialog title="Trip unavailable" close={close}>
          Only the trip owner can delete this trip.
        </Dialog>
      );
    return (
      <Dialog
        title="Delete trip?"
        label="Delete trip"
        close={close}
        submit={async () => {
          await change(
            "Trip deleted",
            "/trips/" + target.id,
            undefined,
            "DELETE",
          );
        }}
      >
        <p>
          Delete <strong>{target.title}</strong> for everyone? All plans,
          expenses, repayments and files in this trip will be removed. This
          can’t be undone.
        </p>
      </Dialog>
    );
  }
  const ownRepayment = kind === "payment" && !t.archived &&
    t.summary?.suggestions.some((s) => s.from === user.id && s.to === id);
  if (!edit && !ownRepayment)
    return (
      <Dialog title="Read only" close={close}>
        You cannot make changes to this trip.
      </Dialog>
    );
  const members = t.members.map((x) => [x.id, x.name]);
  if (kind === "expense") return <ExpenseForm />;
  if (kind === "poll") return <PollForm />;
  if (kind === "deletePoll")
    return (
      <Dialog
        title="Delete poll?"
        label="Delete"
        close={close}
        submit={() =>
          change("Poll deleted", "polls/" + id, undefined, "DELETE")
        }
      >
        <p>
          Delete <strong>{t.polls.find((p) => p.id === id)?.question}</strong>{" "}
          and all its votes? This can’t be undone.
        </p>
      </Dialog>
    );
  if (kind === "attach")
    return (
      <Dialog
        title="Attach a file"
        label="Attach file"
        close={close}
        submit={async (_, form) => {
          const f = await attachment(form);
          ensure(f, "Select a file.");
          await change(
            "File attached",
            id!,
            {
              kind: t.expenses.some((e) => e.id === id) ? "expense" : "booking",
            },
            "UPLOAD",
            f,
          );
        }}
      >
        <Upload required />
      </Dialog>
    );
  if (kind === "delete")
    return (
      <Dialog
        title={
          extra === "expense" ? "Delete expense?" : "Delete this " + extra + "?"
        }
        label={extra === "expense" ? "Delete expense" : "Delete"}
        close={close}
        submit={() =>
          change(
            "Removed " + extra,
            "/" +
              {
                expense: "expenses",
                task: "items",
                activity: "activities",
                booking: "reservations",
                file: "attachments",
              }[extra!] +
              "/" +
              id,
            undefined,
            "DELETE",
          )
        }
      >
        <p>
          {extra === "expense" ? (
            <>
              Remove{" "}
              <strong>{t.expenses.find((x) => x.id === id)?.title}</strong> from
              spending and balances? Pending repayments that exceed the new
              balances will be canceled. The expense stays in history.
            </>
          ) : extra === "booking" ? (
            "The booking and its attached files will be removed."
          ) : (
            "This can’t be undone."
          )}
        </p>
      </Dialog>
    );
  if (kind === "activity") {
    const a = t.activities.find((x) => x.id === id);
    return (
      <Dialog
        title={a ? "Edit activity" : "Add activity"}
        label={a ? "Save changes" : "Add activity"}
        close={close}
        submit={(d) => {
          ensure(d.start < d.end, "End time must be after start time.");
          const item = {
            title: text(d.title),
            date: d.date,
            start: d.start,
            end: d.end,
            location: d.location,
            notes: d.notes,
            cost: paise(d.cost),
          };
          const overlap = t.activities.some(
            (y) =>
              y.id !== id &&
              y.date === item.date &&
              y.start < item.end &&
              y.end > item.start,
          );
          return change(
            overlap ? "Saved with overlapping times" : "Activity saved",
            id ? "/activities/" + id : "activities",
            item,
            id ? "PATCH" : "POST",
          );
        }}
      >
        <Field label="Activity" name="title" defaultValue={a?.title} />
        <Field
          label="Location"
          name="location"
          required={false}
          defaultValue={a?.location}
        />
        <Field
          label="Date"
          name="date"
          min={t.start}
          max={t.end}
          type="date"
          defaultValue={a?.date || extra}
        />
        <div className="pair">
          <Field
            label="Start time"
            type="time"
            name="start"
            defaultValue={a?.start || "09:00"}
          />
          <Field
            label="End time"
            type="time"
            name="end"
            defaultValue={a?.end || "10:00"}
          />
        </div>
        <Field
          label="Estimated cost (₹)"
          name="cost"
          defaultValue={(a?.cost || 0) / 100}
        />
        <label>
          Notes
          <textarea name="notes" defaultValue={a?.notes} />
        </label>
      </Dialog>
    );
  }
  if (kind === "booking") {
    const a = t.bookings.find((x) => x.id === id);
    return (
      <Dialog
        title={a ? "Edit booking" : "Add booking"}
        label={a ? "Save changes" : "Add booking"}
        close={close}
        submit={async (d, form) => {
          ensure(d.start < d.end, "End must follow start.");
          const item = {
            title: text(d.title),
            type: d.type,
            status: d.status,
            ref: text(d.ref),
            start: d.start,
            end: d.end,
            notes: d.notes,
          };
          await change(
            "Booking saved",
            id ? "/reservations/" + id : "reservations",
            item,
            id ? "PATCH" : "POST",
            await attachment(form),
          );
        }}
      >
        <div className="pair">
          <Select
            name="type"
            label="Type"
            options={["Hotel", "Flight", "Train", "Car", "Experience", "Other"]}
            defaultValue={a?.type}
          />
          <Select
            label="Status"
            name="status"
            options={["Confirmed", "Pending", "Canceled"]}
            defaultValue={a?.status}
          />
        </div>
        <Field label="Provider" name="title" defaultValue={a?.title} />
        <Field label="Booking reference" name="ref" defaultValue={a?.ref} />
        <Field
          type="datetime-local"
          label={"Start · " + t.zone}
          name="start"
          defaultValue={a?.start || t.start + "T12:00"}
        />
        <Field
          type="datetime-local"
          label="End"
          name="end"
          defaultValue={a?.end || t.end + "T14:00"}
        />
        <label>
          Notes
          <textarea name="notes" defaultValue={a?.notes} />
        </label>
        <Upload />
      </Dialog>
    );
  }
  if (kind === "deleteList") {
    const list = t.lists.find((l) => l.id === id);
    return (
      <Dialog
        title="Delete checklist?"
        label="Delete"
        close={close}
        submit={() =>
          change("Checklist deleted", "checklists/" + id, undefined, "DELETE")
        }
      >
        <p>
          Delete <strong>{list?.title}</strong> and all its items for everyone?
          This cannot be undone.
        </p>
      </Dialog>
    );
  }
  if (kind === "list")
    return (
      <Dialog
        title={id ? "Rename checklist" : "New checklist"}
        label={id ? "Rename" : "Create list"}
        close={close}
        submit={(d) =>
          id
            ? change(
                "Checklist renamed",
                "checklists/" + id,
                { title: text(d.title) },
                "PATCH",
              )
            : change("Checklist added", "checklists", { title: text(d.title) })
        }
      >
        <Field
          label="List name"
          name="title"
          defaultValue={t.lists.find((l) => l.id === id)?.title}
        />
      </Dialog>
    );
  if (kind === "task") {
    const item = t.lists
      .find((l) => l.id === extra)
      ?.items.find((x) => x.id === id);
    return (
      <Dialog
        title={item ? "Edit task" : "Add task"}
        label={item ? "Save changes" : "Add task"}
        close={close}
        submit={(d) =>
          change(
            "Task saved",
            id ? "/items/" + id : "checklists/" + extra + "/items",
            { title: text(d.title), who: d.who },
            id ? "PATCH" : "POST",
          )
        }
      >
        <Field label="Task" name="title" defaultValue={item?.title} />
        <Select
          label="Assign to"
          name="who"
          options={[["", "Unassigned"], ...members]}
          defaultValue={item?.who}
        />
      </Dialog>
    );
  }
  const { suggestions } = t.summary!;
  if (kind === "payment") {
    const p = suggestions.find((x) => x.to === id && x.from === user.id)!;
    return (
      <Dialog
        title="Record repayment"
        label="Send for confirmation"
        close={close}
        submit={(d) => {
          const amount = paise(d.amount);
          ensure(
            amount > 0 && amount <= p.amount,
            "Check the suggested amount.",
          );
          ensure(
            t.members.find((m) => m.id === id)?.role !== "Viewer",
            "The recipient needs editor access.",
          );
          ensure(
            !t.payments.some(
              (x) =>
                x.state === "Pending" && x.from === p.from && x.to === p.to,
            ),
            "Already awaiting confirmation.",
          );
          return change("Repayment proposed", "settlements", {
            to: p.to,
            amount,
            paymentMethod: d.paymentMethod,
          });
        }}
      >
        <p>
          Paid to {t.members.find((m) => m.id === id)?.name}. This records a
          payment you already made.
        </p>
        <Field label="Amount (₹)" name="amount" defaultValue={p.amount / 100} />
        <Select
          label="Payment method"
          name="paymentMethod"
          options={["UPI", "Cash"]}
        />
      </Dialog>
    );
  }
  if (["confirm", "reject", "cancel"].includes(kind)) {
    const p = t.payments.find((x) => x.id === id)!,
      label = kind[0].toUpperCase() + kind.slice(1);
    return (
      <Dialog
        title={
          label +
          " " +
          money(p.amount) +
          (p.paymentMethod ? " via " + p.paymentMethod : "") +
          "?"
        }
        label={label + " repayment"}
        close={close}
        submit={() =>
          change("Repayment " + kind, "/settlements/" + id + "/" + kind)
        }
      >
        <p>
          {kind === "confirm"
            ? "Confirm only after receiving the funds. Existing expenses will be locked and this decision is final."
            : "This request will close without changing balances."}
        </p>
      </Dialog>
    );
  }
  if (owner && kind === "invite")
    return (
      <Dialog
        title="Invite traveler"
        close={close}
        label="Create invitation"
        submit={(d) => {
          const email = d.email.trim().toLowerCase();
          ensure(z.email().safeParse(email).success, "Check email address.");
          ensure(
            !t.members.some((m) => m.email === email) &&
              !t.invites.some(
                (i) => i.email === email && i.expires > Date.now(),
              ),
            "Already invited or a member.",
          );
          return change("Invitation created", "invites", {
            email,
            role: d.role,
          });
        }}
      >
        <Field type="email" name="email" label="Email address" />
        <Select name="role" label="Access" options={["Editor", "Viewer"]} />
        <p>
          Valid for seven days. Sign in with this email to accept. No email is
          sent.
        </p>
      </Dialog>
    );
  if (owner && kind === "archive")
    return (
      <Dialog
        title="Archive trip?"
        label="Archive trip"
        close={close}
        submit={async () => {
          ensure(
            !suggestions.length &&
              !t.payments.some((x) => x.state === "Pending"),
            "Settle outstanding balances and close pending payments first.",
          );
          await change(
            "Archived trip",
            "/trips/" + t.id,
            { archived: true },
            "PATCH",
          );
          go();
        }}
      >
        <p>
          The trip becomes permanently read-only and open invitations expire.
        </p>
      </Dialog>
    );
  return null;
}

function PollForm() {
  const { close, change, t, modal } = useApp();
  const poll = t.polls.find((p) => p.id === modal.id);
  const [options, setOptions] = useState(
    () => poll?.options.map((o) => o.label) ?? ["Yes", "No"],
  );
  const needsReset =
    poll &&
    poll.total > 0 &&
    (options.length !== poll.options.length ||
      options.some((v, i) => v.trim() !== poll.options[i]?.label));
  return (
    <Dialog
      title={poll ? "Edit poll" : "New poll"}
      label={poll ? "Save changes" : "Create poll"}
      close={close}
      submit={({ question, resetVotes }) => {
        ensure(!modal.id || poll, "Poll not found.");
        const result = pollFields.safeParse({ question, options });
        if (!result.success)
          throw new UserError(result.error.issues[0].message);
        if (poll)
          return change(
            "Poll updated",
            "polls/" + poll.id + "/details",
            { ...result.data, resetVotes: resetVotes === "on" },
            "PATCH",
          );
        return change("Poll created", "polls", result.data);
      }}
    >
      <Field
        label="Question"
        name="question"
        defaultValue={poll?.question}
        maxLength={120}
        placeholder="How should we travel?"
      />
      {options.map((value, i) => (
        <div key={i} className="row pollInput">
          <Field
            label={"Option " + (i + 1)}
            name={"option" + i}
            maxLength={80}
            value={value}
            onChange={(e) =>
              setOptions(options.map((v, j) => (j === i ? e.target.value : v)))
            }
          />
          {options.length > 2 && (
            <Button
              variant="icon"
              aria-label={"Remove option " + (i + 1)}
              onClick={() => setOptions(options.filter((_, j) => j !== i))}
            >
              <X />
            </Button>
          )}
        </div>
      ))}
      {options.length < 10 && (
        <Button variant="ghost" onClick={() => setOptions([...options, ""])}>
          <Plus />
          Add option
        </Button>
      )}
      {needsReset ? (
        <label className="row warning">
          <input type="checkbox" required name="resetVotes" />
          Reset all existing votes to save the new options.
        </label>
      ) : (
        <p>Everyone on the trip can vote once and change their answer.</p>
      )}
    </Dialog>
  );
}
