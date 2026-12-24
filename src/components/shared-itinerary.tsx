"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  Clock3,
  LockKeyhole,
  MapPin,
  Plane,
  CircleCheck,
  Route,
} from "lucide-react";
import { days, plus, range, type SharedTrip } from "../shared/model";

export default function SharedItinerary({
  children,
  footer,
  privateActions,
}: {
  children?: React.ReactNode;
  footer?: React.ReactNode;
  privateActions?: React.ReactNode;
}) {
  const [result, setResult] = useState<
    SharedTrip | "loading" | "missing" | "error"
  >("loading");
  useEffect(() => {
    let controller: AbortController | undefined;
    async function load() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      // The fragment stays out of navigation requests and referrers.
      const token = location.hash.slice(1);
      if (!/^[\w-]{43}$/.test(token)) return setResult("missing");
      setResult("loading");
      try {
        const response = await fetch("/api/public-trip", {
          headers: { "X-Trip-Link": token },
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          signal,
        });
        const next = response.ok
          ? await response.json()
          : response.status === 404
            ? "missing"
            : "error";
        if (!signal.aborted) setResult(next);
      } catch {
        if (!signal.aborted) setResult("error");
      }
    }
    void load();
    window.addEventListener("hashchange", load);
    window.addEventListener("focus", load);
    return () => {
      controller?.abort();
      window.removeEventListener("hashchange", load);
      window.removeEventListener("focus", load);
    };
  }, []);

  return (
    <div className="sharePage">
      <header>
        <div className="shell between">
          {children}
          {typeof result !== "string" && (
            <a className="btn primary" href="/dashboard">
              Let’s Get Started
            </a>
          )}
        </div>
      </header>
      {typeof result === "string" ? (
        <main className="shareState" role="status">
          {result === "loading" ? (
            "Loading itinerary…"
          ) : result === "error" ? (
            <>
              <h1>Couldn’t load this trip</h1>
              <button className="btn primary" onClick={() => location.reload()}>
                Try again
              </button>
            </>
          ) : (
            <>
              <span className="lockTile">
                <LockKeyhole size={30} />
              </span>
              <h1>Private trip</h1>
              <p>
                This link is no longer active or the trip is private. Ask the
                owner for a new link.
              </p>
              <div className="row">{privateActions}</div>
            </>
          )}
        </main>
      ) : (
        <>
          <PublicPlan trip={result} />
          {footer}
        </>
      )}
    </div>
  );
}

function PublicPlan({ trip }: { trip: SharedTrip }) {
  const length = days(trip);
  const [limit, setLimit] = useState(31);
  const byDate = new Map(trip.days.map((day) => [day.date, day.activities]));
  const count = trip.days.reduce((sum, d) => sum + d.activities.length, 0);
  const dateLabel = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return (
    <main>
      <section className="shareIntro">
        <div className="shell">
          <div>
            <h1>{trip.title}</h1>
            <div className="row wrap shareFacts">
              <span>
                <MapPin />
                {trip.place}
              </span>
              <span>
                <CalendarDays />
                {range(trip)}
              </span>
              <span>
                <Plane />
                {length} {length === 1 ? "day" : "days"}
              </span>
            </div>
          </div>
          <div className="shareStats">
            <h3>Trip at a glance</h3>
            <div>
              <CalendarDays />
              Days<strong>{length}</strong>
            </div>
            <div>
              <CircleCheck />
              Activities<strong>{count}</strong>
            </div>
            <div>
              <Route />
              Days with plans<strong>{byDate.size}</strong>
            </div>
          </div>
        </div>
      </section>
      <div className="shareStrip">
        <div className="shell between wrap">
          <span className="row">
            <Clock3 />
            Local time · {trip.zone}
          </span>
          <span className="row">
            <LockKeyhole />
            Read only
          </span>
        </div>
      </div>
      <section className="shell sharePlan">
        <div className="between wrap">
          <h2>Full itinerary</h2>
          <p>
            {count} {count === 1 ? "activity" : "activities"} · {length}{" "}
            {length === 1 ? "day" : "days"}
          </p>
        </div>
        <ol className="shareDays">
          {Array.from({ length: Math.min(length, limit) }, (_, i) => {
            const date = plus(trip.start, i);
            const stops = byDate.get(date) || [];
            return (
              <li key={date}>
                <span className="dayMarker">{i + 1}</span>
                <div>
                  <div className="row wrap">
                    <h3>
                      <time dateTime={date}>
                        {dateLabel.format(new Date(date))}
                      </time>
                    </h3>
                    <small>
                      {stops.length} {stops.length === 1 ? "stop" : "stops"}
                    </small>
                  </div>
                  {stops.length === 0 && (
                    <p>No activities planned for this day.</p>
                  )}
                  {stops.map((stop, n) => (
                    <article key={n} className="shareStop">
                      <span>
                        {stop.start} – {stop.end}
                      </span>
                      <div>
                        <strong>{stop.title}</strong>
                        {stop.location && (
                          <p className="row">
                            <MapPin size={15} />
                            {stop.location}
                          </p>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
        {length > limit && (
          <button className="btn light" onClick={() => setLimit(limit + 31)}>
            Show more days
          </button>
        )}
        <div className="sharePrivacy panel">
          <span className="lockTile">
            <LockKeyhole />
          </span>
          <div>
            <h3>Only the itinerary is public</h3>
            <p>
              Member details, expenses, bookings, checklists, polls, notes and
              files stay private.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
