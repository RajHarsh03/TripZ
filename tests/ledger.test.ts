import { test, expect } from "vitest";
import { allocate, totals, paise } from "../src/shared/model";
test("stable equal allocation", () =>
  expect(allocate(10000, "Equal", { c: 1, a: 1, b: 1 })).toEqual({
    a: 3334,
    b: 3333,
    c: 3333,
  }));
test("exact and percent", () => {
  expect(allocate(101, "Exact", { a: 101 })).toEqual({ a: 101 });
  expect(allocate(101, "Percentage", { a: 5000, b: 5000 })).toEqual({
    a: 51,
    b: 50,
  });
  expect(() => allocate(101, "Percentage", { a: 5000 })).toThrow();
  expect(() => allocate(10, "Exact", { a: 11 })).toThrow();
});
test("reject invalid amounts", () => {
  for (const s of ["-1", "1.0001", "3e2", ""]) expect(() => paise(s)).toThrow();
  expect(() => allocate(0, "Equal", { a: 1 })).toThrow();
});
test("conservation on large values", () => {
  for (let i = 1; i < 500; i++) {
    const n = i * 10000000001;
    expect(
      Object.values(
        allocate(n, "Percentage", { a: 3001, b: 2000, c: 4999 }),
      ).reduce((s, x) => s + x, 0),
    ).toEqual(n);
  }
});
test("only confirmed transfers affect debt", () => {
  const t: Parameters<typeof totals>[0] = {
    members: [
      { id: "a", name: "A", email: "a@example.com", pic: 0, role: "Owner" },
      { id: "b", name: "B", email: "b@example.com", pic: 0, role: "Editor" },
    ],
    expenses: [],
    payments: [],
  };
  t.expenses.push({
    id: "1",
    title: "Lunch",
    category: "Food",
    amount: 10000,
    payer: "a",
    by: "a",
    shares: { b: 10000 },
    method: "Equal",
    weights: { b: 1 },
    date: "2027-01-01",
  });
  t.payments.push({
    id: "p",
    from: "b",
    to: "a",
    amount: 6000,
    state: "Pending",
  });
  expect(totals(t).net).toEqual({ a: 10000, b: -10000 });
  expect(totals(t).suggestions).toEqual([{ from: "b", to: "a", amount: 4000 }]);
  t.payments[0].state = "Rejected";
  expect(totals(t).suggestions).toEqual([{ from: "b", to: "a", amount: 10000 }]);
  t.payments[0].state = "Confirmed";
  expect(totals(t).net).toEqual({ a: 4000, b: -4000 });
  expect(totals(t).spent).toBe(10000);
  expect(totals(t).suggestions).toEqual([{ from: "b", to: "a", amount: 4000 }]);
});
