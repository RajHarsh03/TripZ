"use client";

import { usePathname } from "next/navigation";
import Flight from "./flight";
import styles from "./loading.module.css";

export default function Splash() {
  const path = usePathname();
  // Keep the same animation across Clerk verification and recovery steps.
  const section = path.split("/")[1];
  if (section === "dashboard")
    return (
      <div className={styles.dashboard}>
        <Flight message="Gathering your plans" />
      </div>
    );
  const message =
    section === "sign-in" ? "Welcome back" :
    section === "sign-up" ? "Your journey starts here" :
    section === "share" ? "Opening the itinerary" :
    path === "/" ? (
      <span>
        <span id="signed-out" className={styles.farewell}>See you soon</span>
        <span>Ready for takeoff</span>
      </span>
    ) : "Getting ready";
  return (
    <div
      key={section}
      className={styles.splash}
      aria-hidden="true"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && path === "/" && location.hash === "#signed-out") {
          history.replaceState(history.state, "", location.pathname + location.search);
        }
      }}
    >
      <Flight message={message} />
    </div>
  );
}
