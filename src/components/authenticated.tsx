"use client";
import { useAuth } from "@clerk/nextjs";
import Page from "./trip-app";
import Loading from "../app/dashboard/loading";
export default function Authenticated() {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth();
  if (!isLoaded) return <Loading />;
  if (!isSignedIn)
    return (
      <main className="grid min-h-screen place-items-center" role="status">
        Signing out…
      </main>
    );
  return (
    <Page
      key={userId}
      getToken={getToken}
      signOut={() => signOut({ redirectUrl: "/#signed-out" })}
    />
  );
}
