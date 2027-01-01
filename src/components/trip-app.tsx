"use client";
import Footer from "./footer";
import Assistant from "./assistant";
import Brand from "./brand";
import Flight from "@/app/flight";
import Loading from "@/app/loading";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useState, useRef } from "react";
import {
  Mail,
  Clock3,
  Check,
  Bell,
  UserRound,
  Sparkles,
  CircleCheck,
  CircleAlert,
  LogOut,
  Plane,
  BriefcaseBusiness,
  Plus,
  ArrowUpRight,
  CalendarDays,
  MapPin,
  Search,
  LayoutGrid,
  List,
  Ellipsis,
  RefreshCw,
  CloudOff,
  LockKeyhole,
  X,
} from "lucide-react";
import { Context, useApp, type Modal, type State } from "@/client/context";
import {
  type Person,
  type Trip,
  today,
  ensure,
  range,
  days,
  tripFields,
  paise,
} from "@/shared/model";
import { covers, zones } from "@/shared/storage";
import {
  Avatar,
  Button,
  Menu,
  Option,
  Dialog,
  Tabs,
  Group,
  Empty,
  Field,
  Select,
} from "@/components/ui";
import { Workspace } from "@/components/workspace";
import { Modals } from "@/components/modals";
import { useMutation } from "@tanstack/react-query";
import { transport, type Command, type Session } from "@/client/transport";
import { temporary, UserError, userMessage } from "@/shared/user-error";
import { withPoll, withVote } from "@/client/poll-cache";
const retryRead = (attempt: number, error: Error) =>
  attempt === 0 && temporary(error);
type Inbox = {
  id: string;
  expires: string;
  role: string;
  trip: { title: string; place: string };
  inviter: { user: { name: string } };
};
export default function Page(session: Session) {
  const [client] = useState(() => {
    const client = new QueryClient();
    client.setQueryDefaults(["attachment"], { gcTime: 60000 });
    return client;
  });
  return (
    <QueryClientProvider client={client}>
      <TripApp {...session} />
    </QueryClientProvider>
  );
}
function setTripHash(id = "", page = "Overview") {
  location.hash = id ? id + "/" + page : "";
}

function DashboardNav({ count = 0, onTrips, onInbox }: {
  count?: number;
  onTrips?: () => void;
  onInbox?: () => void;
}) {
  return (
    <nav>
      <button className="active" onClick={onTrips}>
        <BriefcaseBusiness />
        My trips
      </button>
      <button onClick={onInbox}>
        <Mail />
        <span>
          Invitations
          {count > 0 && <sup className="count">{count}</sup>}
        </span>
      </button>
    </nav>
  );
}

function TripApp(session: Session) {
  const [route, routeTo] = useState(() =>
      typeof window === "undefined" ? "" : location.hash.slice(1),
    ),
    [now, setNow] = useState(Date.now),
    [modal, m] = useState<Modal>(() => {
      try {
        const id = sessionStorage.getItem("tripz.invitation");
        if (id) return { kind: "inbox", id };
      } catch {
        // Storage is optional.
      }
      return { kind: "" };
    }),
    [message, setMsg] = useState(""),
    [mobileError, setMobileError] = useState(""),
    [toastFailure, setToastFailure] = useState(false),
    [bellOpen, setBellOpen] = useState(false);
  const notifications = useRef<HTMLDivElement>(null);
  const draftVersion = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    qc = useQueryClient();
  const [raw, page = "Overview"] = route.split("/");
  const tripId = /^[a-f0-9-]{36}$/.test(raw) ? raw : "";
  const api = transport(session);
  const account = useQuery({
    queryKey: ["me"],
    staleTime: 60000,
    queryFn: () => api.send<Person>({ path: "/me" }),
    retry: retryRead,
  });
  const feed = useQuery({
    queryKey: ["notifications", account.data?.id],
    enabled: !!account.data,
    queryFn: () =>
      api.send<
        { id: string; time: number; msg: string; removedTripId?: string }[]
      >({
        path: "/notifications",
      }),
    refetchInterval:
      tripId && ["Expenses", "Balances", "Members"].includes(page)
        ? 2000
        : 5000,
    refetchOnWindowFocus: "always",
    retry: retryRead,
  });
  const storageKey = "tripz.bell." + account.data?.id;
  const removals =
    feed.data
      ?.flatMap((n) => (n.removedTripId ? [n.removedTripId] : []))
      .join(",") || "";
  useEffect(() => {
    if (!removals) return;
    const ids = removals.split(",");
    if (ids.includes(tripId)) setTripHash();
    for (const id of ids)
      qc.removeQueries({ queryKey: ["trip", id], type: "inactive" });
    void qc.invalidateQueries({ queryKey: ["trips"] });
  }, [removals, tripId, qc]);
  const markerKey = ["notificationMarkers", storageKey];
  function readMarkers() {
    try {
      return {
        seen: localStorage.getItem(storageKey + ".seen") || "",
        cleared: Number(localStorage.getItem(storageKey + ".clear")) || 0,
      };
    } catch {
      return { seen: "", cleared: 0 };
    }
  }
  const {
    data: { seen, cleared },
  } = useQuery({
    queryKey: markerKey,
    enabled: false,
    queryFn: readMarkers,
    initialData: readMarkers,
  });
  const notices = (feed.data || []).filter((n) => n.time > cleared);
  const latest = notices[0]?.id;
  const unread = latest && latest !== seen;
  const lastFeed = useRef<{ key: string; id?: string } | null>(null);
  const incoming = notices[0]?.msg;
  useEffect(() => {
    if (!feed.data) return;
    const previous = lastFeed.current;
    lastFeed.current = { key: storageKey, id: latest };
    if (
      previous?.key !== storageKey ||
      previous.id === latest ||
      !incoming ||
      bellOpen ||
      !unread
    )
      return;
    if (
      window.matchMedia(
        "(max-width: 680px), (max-height: 500px) and (pointer: coarse)",
      ).matches
    )
      return;
    const show = window.setTimeout(() => {
      if (timer.current) clearTimeout(timer.current);
      setToastFailure(false);
      setMsg(incoming);
      timer.current = setTimeout(() => setMsg(""), 3800);
    }, 0);
    return () => window.clearTimeout(show);
  }, [feed.data, storageKey, latest, incoming, bellOpen, unread]);
  useEffect(() => {
    if (!bellOpen || !latest) return;
    qc.setQueryData(["notificationMarkers", storageKey], {
      seen: latest,
      cleared,
    });
    try {
      localStorage.setItem(storageKey + ".seen", latest);
    } catch {
      /* Session only. */
    }
  }, [bellOpen, latest, storageKey, qc, cleared]);
  function clearNotifications() {
    const time = notices[0].time;
    qc.setQueryData(markerKey, { seen, cleared: time });
    try {
      localStorage.setItem(storageKey + ".clear", String(time));
    } catch {
      /* Session only. */
    }
  }
  const trips = useQuery({
    queryKey: ["trips"],
    queryFn: () => api.list<Trip>("/trips"),
    retry: retryRead,
  });
  const inbox = useQuery({
    queryKey: ["invites"],
    queryFn: () => api.list<Inbox>("/invites"),
    retry: retryRead,
  });
  // Never reuse an older, unscoped trip snapshot after switching to private ledgers.
  const tripKey = (id: string) => ["trip", id, "member-ledger"];
  const tripQuery = (id: string) => ({
    queryKey: tripKey(id),
    queryFn: () => api.send<Trip>({ path: "/trips/" + id }),
    staleTime: 15000,
    retry: retryRead,
  });
  const current = useQuery({
    ...tripQuery(tripId),
    enabled: !!tripId,
  });
  const watchTripRevision =
    !!tripId && ["Expenses", "Balances", "Budget", "Members"].includes(page);
  const revision = useQuery({
    queryKey: ["revision", tripId],
    enabled: watchTripRevision,
    queryFn: () =>
      api.send<{ version: number }>({ path: "/trips/" + tripId + "/revision" }),
    refetchInterval: 2000,
    retry: false,
  });
  useEffect(() => {
    if (
      watchTripRevision &&
      !modal.kind &&
      !current.isFetching &&
      !current.error &&
      current.data?.version &&
      revision.data &&
      revision.data.version > current.data.version
    ) {
      void qc.invalidateQueries({ queryKey: ["trip", tripId] });
    }
  }, [
    watchTripRevision,
    modal.kind,
    current.isFetching,
    current.error,
    current.data?.version,
    revision.data,
    tripId,
    qc,
  ]);
  const mutation = useMutation({
    mutationFn: (command: Command) =>
      api.send<{ id: string; version: number; emailAccepted?: boolean }>(command),
    retry: false,
  });
  const retry = useRef(new Map<string, string>());
  const refetch = () => qc.invalidateQueries();
  const failures = [account, trips, current].filter((q) => q.error);
  const blocked = failures.find((q) => !temporary(q.error)) ?? failures.find(q => !q.data);
  const error = blocked?.error;
  const [connecting, setConnecting] = useState(false);
  const canRetry = temporary(error) && (blocked?.errorUpdateCount ?? 0) < 4;
  const reconnect = useCallback(async () => {
    setConnecting(true);
    try {
      await qc.refetchQueries({ type: "active", predicate: q =>
        q.state.status === "error" && ["me", "trips", "trip", "invites", "notifications"].includes(String(q.queryKey[0])),
      });
    } finally {
      setConnecting(false);
    }
  }, [qc]);
  useEffect(() => {
    if (!canRetry || connecting) return;
    const timer = window.setTimeout(reconnect, 5000 * (blocked?.errorUpdateCount ?? 1));
    return () => window.clearTimeout(timer);
  }, [canRetry, connecting, blocked?.errorUpdateCount, reconnect]);
  const data = { trips: trips.data || [] };
  const close = () => {
    m({ kind: "" });
  };
  useEffect(() => {
    try {
      sessionStorage.removeItem("tripz.invitation");
    } catch {
      // Storage is optional.
    }
    function navigate(event: HashChangeEvent) {
      setMobileError("");
      const next = location.hash.slice(1);
      const previousTrip = new URL(event.oldURL).hash.slice(1).split("/")[0];
      close();
      routeTo(next);
      if (previousTrip !== next.split("/")[0]) window.scrollTo(0, 0);
    }

    window.scrollTo(0, 0);
    window.addEventListener("hashchange", navigate);

    return () => {
      window.removeEventListener("hashchange", navigate);
    };
  }, []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  if (error || connecting) {
    const status = error instanceof UserError ? error.status : undefined;
    const back =
      tripId && current.error === error && (status === 403 || status === 404);
    const offline = temporary(error) || connecting;
    return (
      <div className="workspacePage">
        <header><div className="shell"><Brand /></div></header>
        <main className="recovery">
          <section aria-live="polite">
            <div className="recoveryIcon" aria-hidden="true">
              {offline ? <CloudOff /> : <LockKeyhole />}
            </div>
            <h1>{offline ? "Connection interrupted" : userMessage(error)}</h1>
            {offline && <p>{connecting ? "Reconnecting to TripZ…" : canRetry
              ? "We can’t reach TripZ right now. We’ll retry automatically."
              : "We still can’t reach TripZ. Check your connection or try again later."}</p>}
            {status === 401 ? (
              <Button onClick={() => void session.signOut()}>Sign out</Button>
            ) : back ? (
              <Button onClick={goHome}>My trips</Button>
            ) : (
              <Button disabled={connecting} onClick={() => void reconnect()}>
                <RefreshCw size={17} />{connecting ? "Connecting…" : "Retry now"}
              </Button>
            )}
          </section>
        </main>
      </div>
    );
  }
  if (tripId && (!account.data || !trips.data || !current.data)) return <Loading />;
  const t = current.data!;
  const member = t?.members.find((a) => a.id === t.myMemberId);
  const user = member || account.data;
  function goHome() {
    setTripHash();
  }
  const toast = (msg: string, failure = false) => {
    setToastFailure(failure);
    if (timer.current) clearTimeout(timer.current);
    const phone = window.matchMedia(
      "(max-width: 680px), (max-height: 500px) and (pointer: coarse)",
    ).matches;
    setMobileError(phone && failure ? msg : "");
    setMsg(phone ? "" : msg);
    if (phone) return;
    timer.current = setTimeout(() => setMsg(""), 3800);
  };
  const open: State["open"] = (kind, id, extra) => {
    setMsg("");
    setMobileError("");
    draftVersion.current =
      t?.version || data.trips.find((x) => x.id === id)?.version || 0;
    m({ kind, id, extra });
  };
  const go = (id = "", page = "Overview") => {
    close();
    setTripHash(id, page);
  };

  const owner = member?.role === "Owner",
    edit = !!member && !t.archived && member.role !== "Viewer";
  async function upload(...args: Parameters<typeof api.upload>) {
    const saved = await api.upload(...args);
    qc.setQueryData(["attachment", saved.id], args[3]);
  }
  const change: State["change"] = async (
    msg,
    url,
    body,
    method = "POST",
    file,
    onChatSaved,
  ) => {
    const path = url.startsWith("/") ? url : "/trips/" + t.id + "/" + url;
    const version = modal.kind ? draftVersion.current : t?.version;
    const fingerprint = JSON.stringify([method, path, body, version]);
    const token = retry.current.get(fingerprint) || crypto.randomUUID();
    retry.current.set(fingerprint, token);
    const revoke = method === "DELETE" && url.startsWith("invites/");
    const detailKey = tripKey(tripId);
    const pollWrite = url === "polls" || url.startsWith("polls/");
    const voteId =
      method === "PATCH" && /^polls\/[^/]+$/.test(url) ? url.slice(6) : "";
    let left = false;
    let pollSaved = false;
    let uploadFailed = false;
    if (voteId) {
      await qc.cancelQueries({ queryKey: detailKey });
      qc.setQueryData<Trip>(detailKey, (old) =>
        old && old.version === version
          ? withVote(old, voteId, (body as { choice: number }).choice)
          : old,
      );
    }
    const tripPath = path.match(/^\/trips\/([a-f0-9-]+)$/);
    const inboxAction = path.startsWith("/invites/");
    if (revoke) {
      await qc.cancelQueries({ queryKey: detailKey });
      qc.setQueryData<Trip>(
        detailKey,
        (old) =>
          old && {
            ...old,
            invites: old.invites.filter((i) => i.id !== url.slice(8)),
          },
      );
    }
    try {
      if (method === "UPLOAD") {
        await upload(
          t.id,
          url,
          (body as { kind: string }).kind,
          file!,
          version!,
        );
      } else {
        const result = await mutation.mutateAsync({
          path,
          method,
          body,
          token,
          version,
        });
        if (result.emailAccepted === false) {
          msg = "Invitation saved in TripZ. Email delivery couldn’t be confirmed.";
          uploadFailed = true;
        }
        if (pollWrite) {
          await qc.cancelQueries({ queryKey: detailKey });
          qc.setQueryData<Trip>(detailKey, (old) => {
            if (!old || old.version !== version) return old;
            const next = voteId
              ? withVote(old, voteId, (body as { choice: number }).choice)
              : method === "DELETE"
                ? { ...old, polls: old.polls.filter((p) => p.id !== result.id) }
                : withPoll(
                    old,
                    result.id,
                    body as Parameters<typeof withPoll>[2],
                  );
            return { ...next, version: result.version };
          });
          pollSaved = true;
        }
        if (revoke) {
          qc.setQueryData<Trip>(detailKey, (old) =>
            old && old.version === version
              ? { ...old, version: result.version }
              : old,
          );
        }
        if (tripId && result.version && !tripPath && !inboxAction && !file) {
          qc.setQueryData<Trip[]>(["trips"], (old) =>
            old?.map((item) =>
              item.id === tripId ? { ...item, version: result.version } : item,
            ),
          );
        }
        if (file) {
          try {
            await upload(
              t.id,
              result.id,
              path.includes("expenses") ? "expense" : "booking",
              file,
              result.version,
            );
          } catch (e) {
            msg += " · File not attached. " + userMessage(e);
            uploadFailed = true;
          }
        }
        if (url === "leave") {
          left = true;
          qc.setQueryData<Trip[]>(["trips"], (old) =>
            old?.filter((item) => item.id !== tripId),
          );
          qc.removeQueries({ queryKey: detailKey });
          go();
        }
        if (path === "/invites/decline" && modal.id) close();
        if (onChatSaved) onChatSaved(result.id);
        else if (path === "/trips" || path === "/invites/accept") go(result.id);
        if (method === "DELETE" && path === "/trips/" + tripId) go();
      }
      retry.current.delete(fingerprint);
      toast(msg, uploadFailed);
    } catch (e) {
      if (revoke || voteId)
        qc.setQueryData<Trip>(detailKey, (old) =>
          old?.version === version ? t : old,
        );
      if (onChatSaved || url === "plan/activities") throw e;
      if (!modal.kind || modal.kind === "inbox") toast(userMessage(e), true);
      if (modal.kind && modal.kind !== "inbox") throw e;
    } finally {
      if (left || (method === "DELETE" && url.startsWith("members/")))
        void qc.invalidateQueries({ queryKey: ["notifications"] });
      if (inboxAction) void qc.invalidateQueries({ queryKey: ["invites"] });
      if (
        tripPath ||
        path === "/trips" ||
        path === "/invites/accept" ||
        url.startsWith("members/") ||
        file ||
        method === "UPLOAD"
      ) {
        void qc.invalidateQueries({ queryKey: ["trips"] });
      }
      const target = tripPath?.[1] || tripId;
      if (target && !left && !inboxAction && path !== "/trips") {
        if (tripPath && method === "DELETE")
          qc.removeQueries({ queryKey: ["trip", target], type: "inactive" });
        else {
          const update = qc.invalidateQueries({ queryKey: ["trip", target] });
          if (!revoke && !pollSaved && !voteId) await update;
        }
      }
    }
  };
  const fileUrl = async (path: string) =>
    (await api.send<{ url: string }>({ path: path.slice(4) })).url;
  const invites = (inbox.data ?? []).map((i) => ({
    ...i,
    expires: Date.parse(i.expires),
  }));
  const count = invites.filter((x) => x.expires > now).length;
  const displayedInvites = modal.kind === "inbox" && modal.id
    ? invites.filter((invite) => invite.id === modal.id)
    : invites;
  return (
    <Context.Provider
      value={user ? {
        data,
        now,
        user,
        t,
        owner,
        edit,
        page,
        modal,
        open,
        close,
        go,
        change,
        fileUrl,
        toast,
        historyPage: (before) =>
          api.send({
            path:
              "/trips/" +
              t.id +
              "/history?before=" +
              encodeURIComponent(before),
          }),
      } : null}
    >
      <div className="workspacePage">
        {mutation.isPending && mutation.variables?.path === "/trips" &&
          mutation.variables.method === "POST" && (
            <div className="fixed inset-0 z-[9999]">
              <Flight message="Creating your trip" />
            </div>
          )}
        <header>
          <div className="shell">
            <button onClick={() => go()}>
              <Brand />
            </button>
            {!tripId && (
              <DashboardNav count={count} onTrips={() => go()} onInbox={() => open("inbox")} />
            )}
            <div className="row">
              <button
                disabled={!account.data}
                className="notificationBell"
                aria-label="Notifications"
                popoverTarget="notifications"
              >
                <Bell size={21} />
                {(unread || count > 0) && <span aria-hidden="true" />}
              </button>
              <div
                id="notifications"
                ref={notifications}
                popover="auto"
                className="notifications"
                onToggle={(e) => {
                  const opened = e.currentTarget.matches(":popover-open");
                  setBellOpen(opened);
                  if (opened) void feed.refetch();
                }}
              >
                <div className="between">
                  <h3>Notifications</h3>
                  {notices.length > 0 && (
                    <button onClick={clearNotifications}>Clear all</button>
                  )}
                </div>
                {count > 0 && (
                  <button
                    className="row pendingInvites"
                    onClick={() => {
                      notifications.current?.hidePopover();
                      open("inbox");
                    }}
                  >
                    <Mail />
                    {count} pending {count === 1 ? "invitation" : "invitations"}
                    <ArrowUpRight />
                  </button>
                )}
                {!count && !notices.length && (
                  <p>
                    {feed.isError
                      ? "Couldn’t load updates. Please try again."
                      : feed.isPending
                        ? "Loading updates…"
                        : "You’re all caught up."}
                  </p>
                )}
                {notices.map(({ msg, time, id }) => (
                  <div className="row noticeEntry" key={id}>
                    <CircleCheck />
                    <span>{msg}</span>
                    <small>
                      {new Date(time).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </small>
                  </div>
                ))}
              </div>
              {account.data && user ? <Menu label="Account and travelers" trigger={<Avatar p={user} />}>
                <div className="profileDetails">
                  <strong>{account.data.name}</strong>
                  <span>{account.data.email}</span>
                </div>
                <Option choose={() => void session.signOut()}>
                  <LogOut />
                  Sign out
                </Option>
              </Menu> : <span className="avatar" aria-label="Account"><UserRound size={18} /></span>}
            </div>
          </div>
        </header>
        <main className="shell">
          {mobileError && modal.kind !== "inbox" && (
            <div className="notice between" role="alert">
              {mobileError}
              <button aria-label="Dismiss" onClick={() => setMobileError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {failures.length > 0 && (
            <div className="notice between wrap" role="status">
              Couldn’t refresh. You’re seeing the last saved version.
              <Button variant="ghost" onClick={() => void refetch()}>
                Try again
              </Button>
            </div>
          )}
          {t && user ? (
            <>
              <Workspace key={t.id} />
              <Assistant key={`assistant-${user.id}-${t.id}`} chat={api.chat} send={api.send} floating
                refresh={() => current.refetch({ throwOnError: true })} />
            </>
          ) : (
            <Dashboard
              ready={!!user}
              loading={!trips.data || !user}
              send={api.send}
              chat={api.chat}
              prefetch={(id) => void qc.prefetchQuery(tripQuery(id))}
              trips={data.trips}
              refreshing={trips.isFetching}
              refresh={async () => {
                const result = await trips.refetch();
                if (result.isSuccess) toast("Trips refreshed");
              }}
              go={go}
              open={open}
            />
          )}
        </main>
        <Footer workspace>
          <Brand />
        </Footer>
      </div>
      {!user ? null : modal.kind === "inbox" ? (
        <Dialog
          title="Invitations"
          close={() => {
            setMobileError("");
            close();
          }}
        >
          {mobileError && <p role="alert">{mobileError}</p>}
          {inbox.error ? (
            <Button onClick={() => void inbox.refetch()}>
              Retry loading invitations
            </Button>
          ) : inbox.isPending ? (
            <Empty>Loading invitations…</Empty>
          ) : (
            !displayedInvites.length && <Empty>{modal.id
              ? "This invitation is no longer available. Check that you signed in with the invited email."
              : "No invitations waiting."}</Empty>
          )}
          {displayedInvites.map((i) => (
            <InvitationCard key={i.id} invitation={i} />
          ))}
        </Dialog>
      ) : modal.kind === "new" || modal.kind === "editTrip" ? (
        <TripForm />
      ) : (
        modal.kind && <Modals />
      )}
      {message && (
        <div className="toast" role="status">
          {toastFailure ? <CircleAlert /> : <CircleCheck />}
          {message}
          <button aria-label="Dismiss" onClick={() => setMsg("")}>
            <X size={16} />
          </button>
        </div>
      )}
    </Context.Provider>
  );
}
function TripMenu({ trip }: { trip: Trip }) {
  const { go, open } = useApp();
  const owner = trip.members.some(
    (m) => m.id === trip.myMemberId && m.role === "Owner",
  );
  return (
    <Menu label={trip.title + " options"} trigger={<Ellipsis />}>
      <Option choose={() => go(trip.id)}>Open trip</Option>
      <Option choose={() => go(trip.id, "Members")}>Travelers</Option>
      {owner && !trip.archived && (
        <Option choose={() => open("editTrip", trip.id)}>Edit trip</Option>
      )}
    </Menu>
  );
}

function Dashboard({
  ready,
  loading,
  send,
  chat,
  refresh,
  refreshing,
  prefetch,
  trips,
  go,
  open,
}: {
  ready: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
  chat: ReturnType<typeof transport>["chat"];
  send: ReturnType<typeof transport>["send"];
  refreshing: boolean;
  prefetch: (id: string) => void;
  trips: Trip[];
  go: State["go"];
  open: State["open"];
}) {
  const [filter, set] = useState("Upcoming"),
    [search, find] = useState(""),
    [list, toggle] = useState(false);
  const all = [...trips].sort((a, b) => a.start.localeCompare(b.start));
  const upcoming = all.filter((t) => !t.archived && t.end >= today(t.zone)),
    next = upcoming[0];
  const cards = (
    filter === "Upcoming"
      ? upcoming
      : all
          .filter((t) =>
            filter === "Archived"
              ? t.archived
              : !t.archived && t.end < today(t.zone),
          )
          .reverse()
  ).filter((t) =>
    (t.title + " " + t.place).toLowerCase().includes(search.toLowerCase()),
  );
  const hero = filter === "Upcoming" && !search && !list && next;
  const daysUntil = hero
    ? Math.ceil(
        (Date.parse(next.start) - Date.parse(today(next.zone))) / 86400000,
      )
    : 0;
  return (
    <>
      <div className="between mainTitle">
        <h1>My trips</h1>
        <div className="row dashboardTools">
          <Button
            variant="icon"
            aria-label="Refresh trips"
            title="Refresh trips"
            disabled={refreshing}
            onClick={() => void refresh()}
          >
            <RefreshCw />
          </Button>
          {ready ? <Assistant chat={chat} send={send} /> : (
            <Button disabled variant="light" className="aiLaunch" aria-label="Plan with AI">
              <Sparkles /><span>Plan with AI</span>
            </Button>
          )}
          <Button onClick={() => open("new")}>
            <Plus />
            New trip
          </Button>
        </div>
      </div>
      {loading && <span className="sr-only" role="status">Loading your trips…</span>}
      {loading && filter === "Upcoming" && !search && !list && (
        <div className="hero tripPlaceholder pendingTrips" aria-hidden="true">
          <div className="heroText">
            <i className="badgeStub" />
            <i className="titleStub" />
            <div className="details"><i /><i /></div>
            <div className="row">
              <i className="openStub" />
              <div className="avatars"><i /><i /><i /><i /></div>
              <i className="roundStub" />
            </div>
          </div>
          <i className="countdown" />
        </div>
      )}
      {hero && !loading && (
        <div
          className="hero"
          style={{ backgroundImage: "url(/" + next.pic + ".jpg)" }}
        >
          <div className="heroText">
            <span className="chip">
              <Plane size={15} />
              {daysUntil <= 0 ? "On trip" : "Up next"}
            </span>
            <h2>{next.title}</h2>
            <div className="details">
              <span>
                <MapPin />
                {next.place}
              </span>
              <span>
                <CalendarDays />
                {range(next)}
              </span>
            </div>
            <div className="row">
              <Button
                variant="light"
                onMouseEnter={() => prefetch(next.id)}
                onFocus={() => prefetch(next.id)}
                onPointerDown={() => prefetch(next.id)}
                onClick={() => go(next.id)}
              >
                Open trip <ArrowUpRight />
              </Button>
              <Group t={next} />
              <TripMenu trip={next} />
            </div>
          </div>
          <div className="countdown">
            <strong>{daysUntil > 0 ? daysUntil : days(next)}</strong>
            <span>{daysUntil > 0 ? "Days to go" : "Days total"}</span>
          </div>
        </div>
      )}
      <div className="toolbar between">
        <Tabs
          items={["Upcoming", "Past", "Archived"]}
          value={filter}
          onPick={set}
        />
        <div className="row">
          <div className="search">
            <Search />
            <input
              placeholder="Search trips"
              aria-label="Search trips"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </div>
          <div className="views">
            {[LayoutGrid, List].map((Icon, i) => (
              <button
                key={i}
                aria-label={i ? "List view" : "Grid view"}
                aria-pressed={!!i === list}
                onClick={() => toggle(!!i)}
              >
                <Icon />
              </button>
            ))}
          </div>
        </div>
      </div>
      {loading && (
        <div className={list ? "list pendingTrips" : "cards pendingTrips"} aria-hidden="true">
          {[0, 1, 2].map(index => (
            <div className="cardStub" key={index}>
              <i className="photo" />
              <div className="cardBody">
                <i /><i /><i />
                <div className="avatars"><i /><i /><i /></div>
              </div>
            </div>
          ))}
        </div>
      )}
      {!loading && !cards.length && (
        <Empty>
          {search ? (
            "No trips match your search."
          ) : !all.length && filter === "Upcoming" ? (
            <>
              <h3>No trips yet</h3>
              <p>
                Create your first trip to plan activities, invite travelers and
                track expenses.
              </p>
            </>
          ) : (
            "No " + filter.toLowerCase() + " trips yet."
          )}
          {search ? (
            <Button variant="light" onClick={() => find("")}>
              Clear search
            </Button>
          ) : (
            filter === "Upcoming" && (
              <Button onClick={() => open("new")}>Plan a trip</Button>
            )
          )}
        </Empty>
      )}
      <div className={list ? "list" : "cards"}>
        {!loading && cards.map((x) => (
          <article
            className="tripCard"
            key={x.id}
            onMouseEnter={() => prefetch(x.id)}
            onFocus={() => prefetch(x.id)}
            onPointerDown={() => prefetch(x.id)}
          >
            <button
              className="coverLink"
              aria-label={"Open " + x.title}
              onClick={() => go(x.id)}
            />
            <div className="photo">
              <img src={"/" + x.pic + ".jpg"} alt={x.place} />
              <span>
                {days(x)} {days(x) === 1 ? "day" : "days"}
              </span>
            </div>
            <div className="cardBody">
              <div className="between">
                <h3>{x.title}</h3>
                <TripMenu trip={x} />
              </div>
              <p className="row">
                <CalendarDays />
                {range(x)}
              </p>
              <div className="between">
                <Group t={x} />
                <span className="row">
                  <MapPin />
                  {x.place}
                </span>
              </div>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
function TripForm() {
  const { data, modal, close, change } = useApp(),
    editing = modal.kind === "editTrip";
  const original = data.trips.find((t) => t.id === modal.id);
  const [pic, set] = useState(original?.pic ?? 16),
    [start, from] = useState(original?.start || "");
  if (editing && modal.extra === "budget" && original)
    return (
      <Dialog
        title="Update budget"
        close={close}
        submit={({ budget }) =>
          change(
            "Budget updated",
            "/trips/" + original.id,
            { budget: paise(budget) },
            "PATCH",
          )
        }
      >
        <Field
          label="Budget (₹)"
          name="budget"
          inputMode="decimal"
          defaultValue={original.budget / 100}
        />
      </Dialog>
    );
  return (
    <Dialog
      title={editing ? "Edit trip" : "New trip"}
      label={editing ? "Save changes" : "Create trip"}
      busyLabel={editing ? "Updating your trip…" : "Creating your trip…"}
      close={close}
      submit={(values) => {
        const result = tripFields.safeParse({ ...values, pic });
        ensure(result.success, "Enter a trip name, destination and dates.");
        const d = result.data;
        ensure(d.start <= d.end, "End date must follow the start date.");
        const obj = { ...d, budget: paise(d.budget) };
        if (original) {
          ensure(
            original.members.some(
              (m) => m.id === original.myMemberId && m.role === "Owner",
            ) && !original.archived,
            "Only the owner can edit.",
          );
          return change("Trip updated", "/trips/" + original.id, obj, "PATCH");
        }
        return change("Trip created", "/trips", obj);
      }}
    >
      <label>Cover photo</label>
      <div className="covers">
        {covers.map((n) => (
          <button
            type="button"
            key={n}
            aria-label={"Cover " + n}
            aria-pressed={pic === n}
            onClick={() => set(n)}
          >
            <img alt="" src={"/" + n + ".jpg"} />
          </button>
        ))}
      </div>
      <Field
        label="Trip name"
        name="title"
        placeholder="Enter a trip name"
        defaultValue={original?.title}
      />
      <Field
        label="Destination"
        name="place"
        placeholder="City or region"
        defaultValue={original?.place}
      />
      <div className="pair">
        <Field
          type="date"
          label="Start date"
          name="start"
          value={start}
          onChange={(e) => from(e.target.value)}
        />
        <Field
          type="date"
          label="End date"
          name="end"
          min={start}
          defaultValue={original?.end}
        />
      </div>
      <div className="pair">
        <Field
          label="Budget (₹)"
          name="budget"
          inputMode="decimal"
          defaultValue={(original?.budget || 0) / 100}
        />
        <Select
          label="Time zone"
          name="zone"
          options={zones}
          defaultValue={original?.zone || "Asia/Kolkata"}
        />
      </div>
      {!editing && (
        <p>Planning with others? Invite travelers after creating your trip.</p>
      )}
    </Dialog>
  );
}

function InvitationCard({
  invitation,
}: {
  invitation: Omit<Inbox, "expires"> & { expires: number };
}) {
  const { change, now, toast } = useApp();
  const [pending, setPending] = useState<"accept" | "decline" | null>(null);
  const { trip, inviter, role, expires, id } = invitation;
  const expired = expires <= now;
  async function respond(action: "accept" | "decline") {
    if (pending) return;
    if (expires <= Date.now()) return toast("Invitation expired", true);
    setPending(action);
    try {
      await change(
        action === "accept" ? "Joined trip" : "Invitation declined",
        "/invites/" + action,
        { id },
      );
    } finally {
      setPending(null);
    }
  }
  return (
    <article className="panel inviteCard">
      <div className="inviteHeading">
        <span className="inviteStamp">
          <Plane size={21} />
        </span>
        <div>
          <h3>{trip.title}</h3>
          <p>{trip.place}</p>
        </div>
        <span className="inviteRole">{role}</span>
      </div>
      <p>
        <strong>{inviter.user.name}</strong> invited you to join this trip.
      </p>
      <small className="row">
        <Clock3 size={15} />
        {expired
          ? "Invitation expired"
          : "Expires " +
            new Date(expires).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
      </small>
      {!expired && (
        <div className="inviteActions">
          <Button
            variant="light"
            disabled={!!pending}
            onClick={() => void respond("decline")}
          >
            {pending === "decline" ? "Declining…" : "Decline"}
          </Button>
          <Button disabled={!!pending} onClick={() => void respond("accept")}>
            <Check size={17} />
            {pending === "accept" ? "Joining…" : "Accept invitation"}
          </Button>
        </div>
      )}
    </article>
  );
}
