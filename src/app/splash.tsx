"use client";

import { usePathname, useSearchParams } from "next/navigation";
import Flight from "./flight";
import styles from "./loading.module.css";

export default function Splash() {
  const path = usePathname();
  const params = useSearchParams();
  const farewell = path === "/" && params?.get("signedOut") === "1";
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
    farewell ? "See you soon" :
    path === "/" ? "Ready for takeoff" : "Getting ready";
  return (
    <div
      key={section}
      className={styles.splash}
      aria-hidden="true"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && farewell) {
          const url = new URL(location.href);
          url.searchParams.delete("signedOut");
          history.replaceState(history.state, "", url);
        }
      }}
    >
      <Flight message={message} />
    </div>
  );
}
