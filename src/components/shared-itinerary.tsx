"use client";

import { useEffect, useState } from "react";
import Flight from "../app/flight";
import loading from "../app/loading.module.css";
import {
  CalendarDays,
  Clock3,
  LockKeyhole,
  MapPin,
  Plane,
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
    async function load(event?: Event) {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      // The fragment stays out of navigation requests and referrers.
      const token = location.hash.slice(1);
      if (!/^[\w-]{43}$/.test(token)) return setResult("missing");
      if (event?.type !== "focus") setResult("loading");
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
      <div className={loading.splash} data-waiting={result === "loading" || undefined}>
        <Flight message="Opening the itinerary" />
      </div>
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
      {result === "loading" ? null : typeof result === "string" ? (
        <main className="shareState" role="status">
          {result === "error" ? (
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
            <span className="sharePlace"><MapPin />{trip.place}</span>
            <h1>{trip.title}</h1>
            <div className="row wrap shareFacts">
              <span><CalendarDays />{range(trip)}</span>
              <span><Clock3 />{trip.zone}</span>
            </div>
          </div>
          <div className="shareStats">
            <h2><Plane />Trip at a glance</h2>
            <dl>
              <div><dt>{length === 1 ? "Day" : "Days"}</dt><dd>{length}</dd></div>
              <div><dt>{count === 1 ? "Activity" : "Activities"}</dt><dd>{count}</dd></div>
              <div><dt>Days planned</dt><dd>{trip.days.filter(day => day.activities.length > 0).length}</dd></div>
            </dl>
          </div>
        </div>
      </section>
      <section className="shell sharePlan">
        <div className="between wrap">
          <h2>Full itinerary</h2>
          <span className="row shareReadOnly"><LockKeyhole />Read only</span>
        </div>
        <ol className="shareDays">
          {Array.from({ length: Math.min(length, limit) }, (_, i) => {
            const date = plus(trip.start, i);
            const stops = byDate.get(date) || [];
            const bend = i % 3 === 1
              ? "M25 0 C25 32 122 6 112 41 S175 63 175 100"
              : "M25 0 C25 23 101 2 88 39 C72 83 175 51 175 100";
            return (
              <li key={date}>
                {i + 1 < Math.min(length, limit) && (
                  <svg className="dayRoad" width="200" viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true">
                    <path d={bend} strokeWidth="16" />
                    <path d={bend} strokeWidth="2" strokeDasharray="7 7" />
                  </svg>
                )}
                <span className="dayMarker"><span>{i + 1}</span></span>
                <div className="dayDetails">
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
                        <strong><MapPin className="stopPin" size={17} />{stop.title}</strong>
                        {stop.location && (
                          <p className="row">
                            <MapPin className="mobileStopPin" size={15} />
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
