import * as D from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowUp, ArrowUpRight, Backpack, CalendarDays, Compass, History, Plus, Sparkles, Square, X } from "lucide-react";
import { RecentChats, useChatHistory } from "./chat-history";
import { useEffect, useRef, useState } from "react";
import type { transport, Turn } from "@/client/transport";
import { dailyLimitMessage, minuteLimitMessage, UserError } from "@/shared/user-error";
import { groupExpense } from "@/shared/action-draft";
import { formatReply, isHinglish } from "@/shared/chat-text";
import { Wordmark } from "./brand";
import Flight from "@/app/flight";
import { Button } from "./ui";
import { useApp } from "@/client/context";
import { fmt, money, paise, today } from "@/shared/model";
import { freeDates, tripContext } from "@/shared/itinerary";
import { freeDaysPrompt, privateReply, privateRequest, quickLookup, tripAnswer, tripSuggestions } from "@/shared/trip-answers";
import { editIntent, requestsEdit } from "@/shared/edit-intent";
import { ActionCard, type ChatWrite } from "./action-card";
import { covers } from "@/shared/storage";
import { generatePlan, matchesPlan, planError, PlanDays, type Plan, type Send } from "./plan-preview";

const reviewReminder = "Add activities or discard the plan before sending another message.";
const thinkingTime = () => new Promise<void>(resolve => window.setTimeout(resolve, 900));

const ideas = [
  [Compass, "Create a new trip"],
  [CalendarDays, "Plan a day-by-day itinerary"],
  [Backpack, "Suggest a packing list"],
] as const;

export default function Assistant({ chat, send, floating = false, refresh }: {
  refresh?: () => Promise<unknown>;
  chat: ReturnType<typeof transport>["chat"];
  send: Send;
  floating?: boolean;
}) {
  const app = useApp();
  const trip = floating ? app.t : undefined;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<Turn | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const quota = useQuery({
    queryKey: ["aiUsage", app.user.id, today("Asia/Kolkata")],
    queryFn: () => send<{ remaining: number; limit: number }>({ path: "/ai/usage" }),
    enabled: open,
    retry: false,
    staleTime: 0,
  });
  const exhausted = quota.data?.remaining === 0;
  const visibleError = exhausted && error === minuteLimitMessage ? dailyLimitMessage
    : error === dailyLimitMessage && quota.data && !exhausted && !quota.isFetching ? "" : error;
  const [planning, setPlanning] = useState("");
  const available = trip && planning.toLowerCase() === freeDaysPrompt.toLowerCase()
    ? freeDates(trip) : undefined;
  const [submitted, setSubmitted] = useState("");
  const [proposal, setProposal] = useState<Plan | null>(null);
  const [busy, setBusy] = useState<"planning" | "saving" | null>(null);
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState<number>();
  const [created, setCreated] = useState("");
  const active = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const scrollPosition = useRef(0);
  const history = useChatHistory(send, app.user.id, trip?.id, { turns, planning, proposal, version, notice }, value => {
    follow.current = true;
    setDraft("");
    setError("");
    setTurns((value?.turns ?? []).map(turn => {
      if (!trip || !turn.read) return turn;
      if (privateRequest(turn.question, trip)) return { question: turn.question, answer: privateReply };
      if (turn.read.topic === "spending" && quickLookup(turn.question, trip)?.topic === "share")
        return { ...turn, read: { topic: "share" as const } };
      return turn;
    }));
    setCreated("");
    setPlanning(value?.planning ?? "");
    const restored = value?.proposal;
    if (trip && restored && value.planning.toLowerCase() === freeDaysPrompt.toLowerCase()) {
      const dates = freeDates(trip);
      setProposal({ ...restored, days: restored.days.filter(day => dates.includes(day.date)) });
    } else setProposal(restored ?? null);
    setVersion(value?.version);
    setNotice(value?.notice ?? "");
  });
  const last = turns.at(-1);
  const tripDraft = !trip ? last?.draft : undefined;
  const cover = last?.cover ?? covers[0];
  const reviewing = Boolean(tripDraft || last?.action);
  const [suggestFor, setSuggestFor] = useState<Turn>();
  const completed = !reviewing && !busy && !pending && !error && !history.rows && !history.loading ? last : undefined;
  useEffect(() => {
    if (!completed) return;
    const timer = window.setTimeout(() => setSuggestFor(completed), 350);
    return () => window.clearTimeout(timer);
  }, [completed]);
  const picks = trip && open ? tripSuggestions(trip, app.edit, last?.question) : [];
  const starters = trip ? picks.map(label => [
    /itinerary|free days|bookings/i.test(label) ? CalendarDays : /packing|tasks/i.test(label) ? Backpack : Compass,
    label,
  ] as const) : ideas;
  const suggestions = proposal ? ["Slower pace", "More local food", "Lower costs"]
    : planning ? ["Local food", "Sightseeing", "Relaxed pace"]
    : trip ? picks
    : ["Weekend getaway", "Budget trip", "Family holiday"];

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (history.rows && log.current) log.current.scrollTop = 0;
    else if (follow.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [pending, turns, error, open, planning, busy, history.rows, history.loading, suggestFor]);

  function finishPlan(answer: string) {
    follow.current = true;
    setTurns(previous => previous.map((turn, i) => i === previous.length - 1
      ? { ...turn, answer: turn.answer + "\n" + answer } : turn));
    resetPlan();
  }

  function resetPlan() {
    setPlanning("");
    setProposal(null);
    setNotice("");
    setDraft("");
    setError("");
  }

  function resolveDraft(answer: string) {
    setTurns(previous => previous.map((turn, i) => i === previous.length - 1
      ? { question: turn.question, answer } : turn));
    resetPlan();
    follow.current = true;
  }

  async function confirm({ message, path, body, method }: ChatWrite) {
    if (busy || pending || app.modal.kind || (trip && !app.edit)) return;
    if (method === "PATCH" && (!trip || !version || version !== trip.version))
      return setError("The trip changed. Discard this draft and request the edit again.");
    setBusy("saving");
    setError("");
    try {
      await app.change(message, path, body, method ?? "POST", undefined, id => {
        resolveDraft(message + ".");
        if (!trip) setCreated(id);
      });
    } catch (e) {
      setError(e instanceof UserError ? e.message : "Couldn’t save draft.");
    } finally {
      setBusy(null);
    }
  }

  function createTrip() {
    if (!tripDraft || trip) return;
    if (proposal && !matchesPlan(proposal, tripDraft)) return setError("Regenerate or remove the itinerary before creating this trip.");
    const { title, place, start, end, zone, budget } = tripDraft;
    void confirm({ message: "Trip created", path: "/trips", body: {
      title, place, start, end, zone, budget: paise(budget), pic: cover, plan: proposal?.days,
    } });
  }

  async function plan(preferences?: string, offset = 0) {
    const context = trip ? tripContext(trip) : tripDraft;
    if (!context || (trip && !app.edit) || busy || pending) return;
    if (available && offset >= available.length) return setError("No more free days left on this trip.");
    if (exhausted) return setError(dailyLimitMessage);
    if (offset && trip && version !== trip.version) return setError("The trip changed. Regenerate the itinerary.");
    setBusy("planning");
    setError("");
    follow.current = true;
    if (preferences) {
      setSubmitted(preferences);
      setDraft("");
    }
    try {
      const hints = [proposal?.trip.preferences ?? (planning === ideas[1][1] ? "" : planning), preferences].filter(Boolean).join(" ");
      const minimum = preferences ? thinkingTime() : undefined;
      const result = await generatePlan(send, context,
        preferences === undefined ? proposal?.trip.preferences ?? context.preferences ?? "" : hints.slice(-300),
        proposal?.days ?? [], offset, trip?.activities, available?.slice(offset, offset + 10));
      await minimum;
      setVersion(trip?.version);
      setProposal(result.plan);
      setNotice(result.notice);
      if (preferences) setTurns(previous => [...previous, {
        question: preferences, answer: isHinglish(preferences) ? context.place + " ke liye ye itinerary suggest ki hai." :
          "Here’s your suggested itinerary for " + context.place + "."
      }]);
    } catch (e) {
      if (preferences) setDraft(preferences);
      setError(planError(e));
    } finally {
      void quota.refetch();
      setSubmitted("");
      setBusy(null);
    }
  }

  async function save() {
    if (!proposal || !trip || !app.edit || busy) return;
    if (version !== trip.version) return setError("The trip changed. Regenerate the itinerary.");
    setBusy("saving");
    setError("");
    try {
      await app.change("Activities added", "plan/activities", proposal.days);
      finishPlan("Activities added to your itinerary.");
    } catch (e) {
      setError(e instanceof UserError && e.status !== 404 ? e.message : "Couldn’t save activities.");
    } finally {
      setBusy(null);
    }
  }

  function stop() {
    active.current?.abort();
    active.current = null;
    if (pending) setDraft(pending.question);
    setPending(null);
  }

  async function ask(text: string, newTopic = false) {
    const question = text.trim();
    if (!question || active.current || busy) return;
    setCreated("");
    if (proposal && trip) return setError(reviewReminder);
    const denied = privateRequest(question, trip);
    if (denied && reviewing) return setError(privateReply);
    if (reviewing && /^(discard|cancel|choro|रद्द)$/i.test(question)) return resolveDraft("Draft discarded.");
    if (tripDraft && /^(generate|plan|make|add) (an? )?(day-by-day )?itinerary$/i.test(question)) return plan();
    const single = /\b(activity|expense|split|bill|kharcha|kharch|payment|checklist|booking|poll)\b|खर्च|गतिविधि/i.test(question) ||
      (/\b(add|schedule)\b/i.test(question) && /\d/.test(question));
    const edit = trip && !denied ? editIntent(question) : undefined;
    const editOnly = trip && (edit || requestsEdit(question) || last?.action?.kind === "edit");
    const lookup = trip && !editOnly && !reviewing && !denied ? quickLookup(question, trip) : undefined;
    if (denied || editOnly || lookup || newTopic || (planning && single && /\b(add|record|schedule|split)\b/i.test(question))) resetPlan();
    else if (planning) {
      if (/^(cancel|stop|choro)$/i.test(question)) return finishPlan("Planning stopped. No activities added.");
      if (/^skip$/i.test(question)) return setError("Share at least one interest or place to start planning.");
      return plan(question);
    }
    const promptForPlan = !denied && !editOnly && !lookup && !newTopic && !single && trip && app.edit &&
      /itiner|itern|day.by.day|day.wise|daily plan|^plan my free days$|यात्रा कार्यक्रम|दिनवार/i.test(question) &&
      !/\b(show|view|explain|cancel|delete|remove|don't|mat|dikhao)\b/i.test(question);
    const needsChat = !denied && !promptForPlan && !lookup && !edit;
    if (needsChat && exhausted && !(trip && groupExpense(question, today(trip.zone)))) {
      setDraft(question);
      return setError(dailyLimitMessage);
    }
    const controller = new AbortController();
    active.current = controller;
    follow.current = true;
    setDraft("");
    setError("");
    let answer = "";
    setPending({ question, answer });
    // Start work immediately, buffering early chunks until the indicator has been visible.
    let ready = false;
    const minimum = thinkingTime().then(() => {
      ready = true;
      if (active.current === controller && answer) setPending({ question, answer });
    });
    try {
      if (denied || (promptForPlan && trip)) {
        await minimum;
        if (controller.signal.aborted) return;
        if (promptForPlan) setPlanning(question);
        setTurns([...turns, { question, answer: denied ? privateReply : isHinglish(question) ?
          `${trip?.place} mein kya karna pasand karoge? Apne interests, favourite places ya travel pace batao.` :
          `What would you like to do in ${trip?.place}? Send your interests, must-see places or preferred pace to start planning.` }]);
        return;
      }
      const { draft, action, read } = lookup || edit ? { read: lookup, draft: undefined, action: edit } : await chat(question, newTopic ? [] : turns.filter(t => t.answer !== privateReply), controller.signal, (chunk) => {
        if (controller.signal.aborted) return;
        answer += chunk;
        if (ready) setPending({ question, answer });
      }, trip ? tripContext(trip) : undefined);
      if (editOnly && action && action.kind !== "edit" && (!reviewing || last?.action?.kind === "edit")) {
        if (!controller.signal.aborted) {
          setDraft(question);
          setError("No changes saved. Send the existing title and the change you want.");
        }
        return;
      }
      if (read && trip && !controller.signal.aborted) {
        if (reviewing) return setError("Finish or discard your draft first.");
        await Promise.all([refresh?.(), minimum]);
        // Store the question and lookup only. Never replay ledger details to the model.
        if (!controller.signal.aborted) setTurns([...turns, { question, read, answer: "" }]);
        return;
      }
      await minimum;
      if (!controller.signal.aborted) {
        if (action || draft) follow.current = true;
        if (!trip && proposal) {
          if (draft && matchesPlan(proposal, draft)) {
            setProposal({ ...proposal, trip: { ...proposal.trip, ...draft } });
          } else {
            setProposal(null);
            if (draft) answer += " Trip details changed. Generate a new itinerary for these dates and destination.";
          }
        }
        if (action?.kind === "edit") setVersion(trip?.version);
        setTurns([...turns, { question, answer, draft, action, cover: draft ? cover : undefined }]);
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      setDraft(question);
      setError(e instanceof UserError ? e.message : "Something went wrong.");
    } finally {
      if (needsChat) void quota.refetch();
      if (active.current === controller) {
        active.current = null;
        setPending(null);
      }
    }
  }

  return (
    <D.Root modal={false} open={open} onOpenChange={(next) => {
      if (busy === "saving") return;
      if (next) history.resume();
      else {
        scrollPosition.current = log.current?.scrollTop ?? 0;
        history.back();
        stop();
      }
      setOpen(next);
    }}>
      <D.Trigger className={floating ? "btn primary aiFloat" : "btn light aiLaunch"}
        aria-label="Plan with AI">
        <Sparkles />{!floating && <span>Plan with AI</span>}
      </D.Trigger>
      <D.Portal>
        <D.Content className="aiDrawer" onInteractOutside={e => e.preventDefault()} onOpenAutoFocus={(e) => {
          if (log.current && turns.length && !history.rows)
            log.current.scrollTop = follow.current ? log.current.scrollHeight : scrollPosition.current;
          if (window.matchMedia("(pointer: coarse)").matches) {
            e.preventDefault();
            log.current?.focus();
          }
        }}>
          <div className="aiHead">
            <D.Title><Wordmark /> AI</D.Title>
            <Button variant="icon" aria-label={history.rows ? "Back to chat" : "Recent chats"}
              title={history.rows ? "Back to chat" : "Recent chats"} disabled={!!busy || !!pending || history.loading}
              onClick={() => {
                follow.current = true;
                if (history.rows) history.back();
                else void history.list();
              }}>
              {history.rows ? <ArrowLeft /> : <History />}
            </Button>
            <Button variant="icon" aria-label="New chat" title="New chat" disabled={!!busy || history.loading}
              onClick={() => {
                if (proposal) { history.back(); return setError(reviewReminder); }
                stop(); history.fresh();
              }}>
              <Plus />
            </Button>
            <D.Close className="btn icon" aria-label="Close assistant"><X /></D.Close>
          </div>
          <div className="aiLog" ref={log} tabIndex={-1} onScroll={(e) => {
            const el = e.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          }}>
            {history.loading ? <Flight compact message="Loading chat history" /> : history.rows ?
              <RecentChats history={history} /> : <>
            {!turns.length && !pending && !planning && (
              <div className="aiIntro">
                <span><Sparkles size={26} /></span>
                <h3>{trip ? trip.title : "Where to next?"}</h3>
                <p>{trip ? <>{trip.place} · {fmt(trip.start, true)} – {fmt(trip.end, true)} · {money(trip.budget)}</>
                  : "Tell me your dates, budget or travel style. We can figure out the rest together."}</p>
                {starters.map(([Icon, title]) => (
                  <button key={title} onClick={() => void ask(title)}>
                    <Icon size={19} />{title}<ArrowUpRight size={16} />
                  </button>
                ))}
              </div>
            )}
            <div role="log" aria-label="Conversation" aria-busy={!!pending || !!busy}>
              {(pending ? [...turns, pending] : submitted ? [...turns, { question: submitted, answer: "", draft: undefined, action: undefined }] : turns).map(({ question, answer, draft, action }, i) => (
                <div key={i} className="aiTurn">
                  <strong className="aiSender">{app.user.name}</strong>
                  <p>{question}</p>
                  <strong><Sparkles size={15} /> TripZ AI</strong>
                  <div>{trip && turns[i]?.read ? tripAnswer(trip, turns[i].read!, new Date(), isHinglish(question)) :
                    answer === privateReply && isHinglish(question) ? "Main sirf aapki financial details aur allowed trip totals dikha sakta hoon." :
                    formatReply(answer) || (!draft && !action && i === turns.length &&
                      <span className="aiThinking" role="status">TripZ is thinking<span>...</span></span>)}</div>
                  {trip && action && (i === turns.length - 1 ?
                    <ActionCard key={i} action={action} disabled={!!busy || !!pending || !!app.modal.kind}
                      assigned={turns[i].assigned} assign={assigned => setTurns(previous =>
                        previous.map((turn, j) => i === j ? { ...turn, assigned } : turn))}
                      confirm={confirm} discard={() => resolveDraft("Draft discarded.")} /> :
                    <div>Proposed {action.kind} · {action.kind === "poll" ? action.question : action.title}</div>)}
                  {draft && i !== turns.length - 1 && <div>Proposed trip · {draft.title}</div>}
                  {draft && !trip && i === turns.length - 1 && (
                    <section className="aiDraft">
                      <small>Trip draft · Not saved</small>
                      <h3>{draft.title}</h3>
                      <div>{draft.place}</div>
                      <div>{fmt(draft.start, true)} – {fmt(draft.end, true)}</div>
                      <div>{money(paise(draft.budget))} · {draft.zone}</div>
                      {draft.preferences && <div>{draft.preferences}</div>}
                      <div className="covers aiCovers">
                        {covers.map(n => <button key={n} aria-label={"Cover " + n} aria-pressed={cover === n}
                          disabled={!!busy || !!pending} onClick={() => setTurns(previous =>
                            previous.map((turn, index) => index === i ? { ...turn, cover: n } : turn))}
                          style={{ backgroundImage: "url(/" + n + ".jpg)" }} />)}
                      </div>
                      {!proposal && <Button variant="light" disabled={!!busy || !!pending}
                        onClick={() => void plan()}>Generate itinerary</Button>}
                    </section>
                  )}
                </div>
              ))}
            </div>
            {created && <Button onClick={() => app.go(created)}>Open trip</Button>}
            {proposal && <section className="planPreview aiPlan">
              <h3>{proposal.trip.place} · Suggested stops</h3>
              <p>{trip && "Existing activities stay in place. "}Remove any stops you don’t want.</p>
              {notice && <p role="status">{notice}</p>}
              <PlanDays plan={proposal} update={setProposal} loading={!!busy || !!pending} freeCount={available?.length}
                more={() => void plan(undefined, proposal.days.length)} />
              <Button variant="light" disabled={!!busy || !!pending} onClick={() => void plan()}>Regenerate</Button>
              {tripDraft && <Button variant="ghost" disabled={!!busy || !!pending} onClick={() => setProposal(null)}>Remove itinerary</Button>}
            </section>}
            {completed && completed === suggestFor && suggestions.length > 0 && (
              <div className="aiSuggestions" role="group" aria-label="Suggested replies">
                {planning && !proposal && <small>Ask about a topic instead</small>}
                {suggestions.map(label => <button key={label} type="button" onClick={() => {
                  if (proposal) return setError(reviewReminder);
                  if (planning) {
                    void ask(`Tell me about “${label}” for this trip with a few examples.`, true);
                    return;
                  }
                  void ask(label);
                }}>{label}<ArrowUpRight size={15} aria-hidden /></button>)}
              </div>
            )}
            </>}
          </div>
          <div className="aiBottom">
            {history.error && <div role="alert">{history.error} <button onClick={history.retry}>Retry</button></div>}
            {!history.rows && !history.loading && <>
            {visibleError && <p role="alert">{visibleError}</p>}
            {busy && <p role="status">{busy === "saving" ? "Saving…" : "Building your itinerary from your preferences…"}</p>}
            {tripDraft && !busy && !pending && <div className="aiChoices">
              <Button variant="ghost" onClick={() => resolveDraft("Draft discarded.")}>Discard</Button>
              <Button disabled={!!app.modal.kind} onClick={createTrip}>Create trip</Button>
            </div>}
            {trip && proposal && !busy && <div className="aiChoices">
              <Button variant="ghost" onClick={() => finishPlan("Plan discarded. No activities added.")}>Discard plan</Button>
              <Button disabled={!!busy || !app.edit || !proposal.days.some(d => d.stops.length)}
                onClick={() => void save()}>Add activities</Button>
            </div>}
            <form onSubmit={(e) => { e.preventDefault(); void ask(draft); }}>
              <textarea rows={2} maxLength={planning ? 300 : 2000} aria-label="Travel question"
                placeholder={reviewing ? "Tell me what to change…" : planning ? (proposal ? "Review your plan first…" : "Museums, cafés, relaxed pace…") : trip ? "Ask about this trip…" : "Ask about your next trip…"} value={draft} readOnly={!!pending || !!busy}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void ask(draft);
                  }
                }} />
              {pending ?
                <Button key="stop" aria-label="Stop response" onClick={stop}><Square size={16} /></Button> :
                <Button key="send" type="submit" aria-label="Send message" disabled={!!busy || !draft.trim()}><ArrowUp /></Button>}
            </form>
            </>}
            <D.Description>{history.rows ? "Private chats and unsaved plans are automatically deleted after 7 days of inactivity." :
              quota.data ? `${quota.data.remaining} of ${quota.data.limit} AI requests left · Resets at midnight IST` :
              "Double-check the details before you save."}</D.Description>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
