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
        <Flight />
      </div>
    );
  const access = section === "sign-in" || section === "sign-up";
  return (
    <div
      key={access ? section : "app"}
      className={styles.splash}
      aria-hidden="true"
    >
      <Flight />
    </div>
  );
}
