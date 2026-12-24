import type { Trip } from "../shared/model";

export function withVote(trip: Trip, id: string, choice: number): Trip {
  return {
    ...trip,
    polls: trip.polls.map((p) =>
      p.id !== id || p.mine === choice
        ? p
        : {
            ...p,
            mine: choice,
            total: p.total + Number(p.mine === null),
            options: p.options.map((o, i) => ({
              ...o,
              count: o.count + Number(i === choice) - Number(i === p.mine),
            })),
          },
    ),
  };
}

export function withPoll(
  trip: Trip,
  id: string,
  input: { question: string; options: string[] },
): Trip {
  const old = trip.polls.find((p) => p.id === id);
  const authorId = old?.authorId ?? trip.myMemberId;
  if (!authorId) return trip;
  const same =
    old &&
    old.options.length === input.options.length &&
    old.options.every((o, i) => o.label === input.options[i]);
  const poll = {
    id,
    question: input.question,
    authorId,
    options: same
      ? old.options
      : input.options.map((label) => ({ label, count: 0 })),
    mine: same ? old.mine : null,
    total: same ? old.total : 0,
  };
  return {
    ...trip,
    polls: old
      ? trip.polls.map((p) => (p.id === id ? poll : p))
      : [poll, ...trip.polls],
  };
}
