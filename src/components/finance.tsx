import { useState } from "react";
import {
  Hotel,
  Car,
  ShoppingBag,
  Utensils,
  Ticket,
  Receipt,
  Plus,
  Paperclip,
  Pencil,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  PieChart,
  Pie,
} from "recharts";
import { useApp } from "@/client/context";
import { categories, money, fmt } from "@/shared/model";
import { Avatar, Button, Dropdown, DeleteIcon, Heading, Empty } from "./ui";
import { Files } from "./workspace";
export function Finance() {
  const { t, page, user, owner, edit, open } = useApp();
  const [cat, filter] = useState(""),
    [q, search] = useState(""),
    [payer, by] = useState("");
  const { net, spent, paid, owed, byCategory, byDay, suggestions } = t.summary!;
  const travelers = owner ? t.members : t.members.filter((m) => m.id === user.id);
  const name = (id: string) =>
    t.members.find((m) => m.id === id)?.name || "Former member";
  const costs = t.expenses
    .filter(
      (x) =>
        !x.void &&
        x.title.toLowerCase().includes(q.toLowerCase()) &&
        (!cat || cat === x.category) &&
        (!payer || x.payer === payer),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const colors = [
    "#ff8959",
    "#89c7fc",
    "#ffda73",
    "#8dd6ac",
    "#b6a2ee",
    "#f3a7bc",
  ];
  const breakdown = Object.entries(byCategory).map(([name, value], i) => ({
    name,
    value: value / 100,
    fill: colors[i],
  }));
  const daily = Object.entries(byDay)
    .sort()
    .map(([date, n]) => ({ date: fmt(date), spent: n / 100 }));
  if (page === "Budget")
    return (
      <>
        <Heading title="Budget">
          {owner && edit && (
            <Button onClick={() => open("editTrip", t.id, "budget")}>
              <Pencil />
              Update budget
            </Button>
          )}
        </Heading>
        <div className="kpis">
          {[
            ["Planned", t.budget],
            [owner ? "Spent" : "Shared bills", spent],
            [owner ? "Remaining" : "Your share", owner ? t.budget - spent : owed[user.id]],
          ].map(([k, n]) => (
            <div className="panel" key={k}>
              {k}
              <h3>{money(Number(n))}</h3>
            </div>
          ))}
        </div>
        {!spent ? (
          <Empty>Add your first expense to see spending trends.</Empty>
        ) : (
          <>
            <div className="two charts">
              <div className="panel">
                <h3>By category</h3>
                <ResponsiveContainer height={175} width="100%">
                  <PieChart>
                    <Pie
                      isAnimationActive={false}
                      data={breakdown}
                      dataKey="value"
                      innerRadius={48}
                      outerRadius={80}
                      paddingAngle={3}
                    />
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                {breakdown.map((x) => (
                  <div key={x.name} className="between">
                    <span>
                      <i style={{ background: x.fill }} />
                      {x.name}
                    </span>
                    {money(byCategory[x.name])}
                  </div>
                ))}
              </div>
              <div className="panel">
                <h3>Daily spend (₹)</h3>
                <ResponsiveContainer height={245} width="100%">
                  <BarChart data={daily}>
                    <XAxis dataKey="date" fontSize={11} />
                    <YAxis width={48} fontSize={11} />
                    <Bar
                      isAnimationActive={false}
                      dataKey="spent"
                      fill="#ff8857"
                      radius={[6, 6, 0, 0]}
                    />
                    <Tooltip />
                  </BarChart>
                </ResponsiveContainer>
                <details>
                  <summary>Daily totals</summary>
                  {daily.map((x, i) => (
                    <p key={i}>
                      {x.date} · {money(Math.round(x.spent * 100))}
                    </p>
                  ))}
                </details>
              </div>
            </div>
            <div className="panel">
              <div className="member">
                <strong>Traveler</strong>
                <strong>Paid</strong>
                <strong>Share</strong>
              </div>
              {travelers.map((m) => (
                <div className="member line" key={m.id}>
                  <span>{m.name}</span>
                  {money(paid[m.id])}
                  <span>{money(owed[m.id])}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </>
    );
  if (page === "Balances")
    return (
      <>
        <Heading title="Balances" />
        {!spent && !t.payments.length ? (
          <Empty>
            No balances yet. Add a shared expense to see who owes what.
          </Empty>
        ) : (
          <>
            <div className="panel">
              {travelers.map((m) => (
                <div key={m.id} className="between line wrap">
                  <span className="row">
                    <Avatar p={m} />
                    {m.name}
                  </span>
                  <strong className={net[m.id] < 0 ? "warning" : "good"}>
                    {net[m.id] === 0
                      ? suggestions.some((p) => p.from === m.id || p.to === m.id) ? "Net zero" : "Settled"
                      : (net[m.id] > 0 ? "Gets back " : "Owes ") +
                        money(Math.abs(net[m.id]))}
                  </strong>
                </div>
              ))}
            </div>
            <Heading title="Suggested repayments" />
            <p>
              {t.autoManagePayments
                ? "Group adjustments are on. You may repay someone you didn’t share a bill with."
                : "Repay the person who paid your share. Only the recipient can confirm payment."}
            </p>
            {!suggestions.length && (
              <Empty>
                {t.payments.some((p) => p.state === "Pending")
                  ? "Waiting for payment confirmation."
                  : owner ? "Everyone is settled up." : "You’re settled up."}
              </Empty>
            )}
            {suggestions.map((x) => (
              <div className="panel between wrap repaymentCard" key={x.from + x.to}>
                <span>
                  {name(x.from)} → {name(x.to)} ·{" "}
                  <strong>{money(x.amount)}</strong>
                </span>
                {!t.archived &&
                  x.from === user.id &&
                  !t.payments.some(
                    (p) =>
                      p.from === x.from &&
                      p.to === x.to &&
                      p.state === "Pending",
                  ) && (
                    <Button onClick={() => open("payment", x.to)}>
                      Record payment
                    </Button>
                  )}
              </div>
            ))}
          </>
        )}
        <Heading title="Repayment history" />
        {!t.payments.length && <Empty>No repayments yet.</Empty>}
        {t.payments.map((x) => (
          <div key={x.id} className="panel between wrap repaymentCard">
            <div>
              {name(x.from)} → {name(x.to)}
              <p>
                {money(x.amount)}
                {x.paymentMethod && " · " + x.paymentMethod} · {x.state}
              </p>
            </div>
            {edit && x.state === "Pending" && (x.to === user.id || x.from === user.id) && (
              <div className="row">
                {x.to === user.id && (
                  <>
                    <Button
                      variant="light"
                      onClick={() => open("reject", x.id)}
                    >
                      Reject
                    </Button>
                    <Button onClick={() => open("confirm", x.id)}>
                      Confirm
                    </Button>
                  </>
                )}
                {x.from === user.id && (
                  <Button variant="light" onClick={() => open("cancel", x.id)}>
                    Cancel
                  </Button>
                )}
              </div>
            )}
          </div>
        ))}
      </>
    );
  return (
    <>
      <Heading title="Expenses">
        {edit && (
          <Button onClick={() => open("expense")}>
            <Plus />
            Add expense
          </Button>
        )}
      </Heading>
      <div className="panel between">
        <div>
          {owner ? "Trip spending" : "Shared bills"}<h2>{money(spent)}</h2>
        </div>
        <div>
          Your share<h3>{money(owed[user.id])}</h3>
        </div>
      </div>
      <div className="filters">
        <input
          placeholder="Search expenses"
          aria-label="Search expenses"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <Dropdown
          label="Category"
          value={cat}
          onPick={filter}
          options={[["", "All categories"], ...categories]}
        />
        <Dropdown
          label="Payer"
          value={payer}
          onPick={by}
          options={[
            ["", "All payers"],
            ...t.members.filter((m) => owner || t.expenses.some((e) => !e.void && e.payer === m.id)).map((m) => [m.id, m.name]),
          ]}
        />
      </div>
      {!costs.length && (
        <Empty>
          {t.expenses.some((x) => !x.void)
            ? "No matching expenses."
            : "Your first expense will appear here."}
        </Empty>
      )}
      {costs.map((x) => (
        <details key={x.id} className="panel cost deleteRow">
          <summary>
            <span
              className="tile"
              style={{
                background: colors[categories.indexOf(x.category)] + "55",
              }}
            >
              {
                [
                  <Hotel key="a" />,
                  <Car key="b" />,
                  <Utensils key="c" />,
                  <Ticket key="d" />,
                  <ShoppingBag key="e" />,
                  <Receipt key="f" />,
                ][categories.indexOf(x.category)]
              }
            </span>
            <div>
              <strong>{x.title}</strong>
              <p>
                {fmt(x.date, true)} · {x.category} · Paid by {name(x.payer)}
              </p>
            </div>
            <strong>{money(x.amount)}</strong>
            {edit && x.by === user.id && !x.locked && (
              <DeleteIcon
                item="expense"
                onDelete={() => open("delete", x.id, "expense")}
              />
            )}
          </summary>
          <div className="line">
            {x.method} split {x.locked && " · Locked after repayment"}
          </div>
          {Object.entries(x.shares).map(([id, n]) => (
            <p className="between" key={id}>
              {name(id)}
              <strong>{money(n)}</strong>
            </p>
          ))}
          <Files parent={x.id} />
          {edit && (
            <div className="row expenseActions">
              {x.by === user.id && !x.locked && (
                <Button variant="light" onClick={() => open("expense", x.id)}>
                  <Pencil />
                  Edit expense
                </Button>
              )}
              {(owner || x.by === user.id) && (
                <Button variant="ghost" onClick={() => open("attach", x.id)}>
                  <Paperclip />
                  Add receipt
                </Button>
              )}
            </div>
          )}
        </details>
      ))}
    </>
  );
}
