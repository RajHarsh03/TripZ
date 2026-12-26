"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import Flight from "./flight";
import styles from "./loading.module.css";

export default function Splash() {
  const path = usePathname();
  // Keep the same animation across Clerk verification and recovery steps.
  const section = path.split("/")[1];
  // The shared itinerary controls its own loader until the request completes.
  if (section === "share" || section === "invite") return null;
  if (section === "dashboard")
    return (
      <div className={styles.dashboard}>
        <Flight message="Gathering your plans" />
      </div>
    );
  return <RouteSplash key={section} section={section} />;
}

function RouteSplash({ section }: { section?: string }) {
  const params = useSearchParams();
  const [skip] = useState(() => section === "" && params?.get("signedOut") === "1");
  useEffect(() => {
    if (!skip) return;
    const url = new URL(location.href);
    url.searchParams.delete("signedOut");
    history.replaceState(history.state, "", url);
  }, [skip]);
  if (skip) return null;
  const message =
    section === "sign-in" ? "Welcome back" :
    section === "sign-up" ? "Your journey starts here" :
    section === "" ? "Ready for takeoff" : "Getting ready";
  return (
    <div className={styles.splash} aria-hidden="true">
      <Flight message={message} />
    </div>
  );
}
