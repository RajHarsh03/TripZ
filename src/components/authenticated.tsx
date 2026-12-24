"use client";
import { useAuth } from "@clerk/nextjs";
import { useState } from "react";
import Flight from "../app/flight";
import Page from "./trip-app";
import Loading from "../app/dashboard/loading";
export default function Authenticated() {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth();
  const [leaving, setLeaving] = useState(false);
  if (leaving || (isLoaded && !isSignedIn))
    return <Flight message="See you soon" />;
  if (!isLoaded) return <Loading />;
  return (
    <Page
      key={userId}
      getToken={getToken}
      signOut={async () => {
        setLeaving(true);
        try {
          // Sign out concurrently with the flight instead of replaying it on arrival.
          const flight = new Promise<void>((resolve) => {
            if (matchMedia("(prefers-reduced-motion: reduce)").matches) resolve();
            else setTimeout(resolve, 1900);
          });
          await signOut(async () => {
            await flight;
            window.location.replace("/?signedOut=1");
          });
        } catch {
          setLeaving(false);
        }
      }}
    />
  );
}
