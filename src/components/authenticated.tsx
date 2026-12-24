"use client";
import { useAuth } from "@clerk/nextjs";
import { useState } from "react";
import Page from "./trip-app";
import Loading from "../app/dashboard/loading";
export default function Authenticated() {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth();
  const [leaving, setLeaving] = useState(false);
  if (leaving || (isLoaded && !isSignedIn))
    return (
      <main className="grid min-h-screen place-items-center" role="status">
        See you soon…
      </main>
    );
  if (!isLoaded) return <Loading />;
  return (
    <Page
      key={userId}
      getToken={getToken}
      signOut={async () => {
        setLeaving(true);
        try {
          await signOut({ redirectUrl: "/?signedOut=1" });
        } catch {
          setLeaving(false);
        }
      }}
    />
  );
}
