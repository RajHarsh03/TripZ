"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect } from "react";
import Flight from "../flight";

export default function InvitationLink() {
  const { isLoaded, isSignedIn } = useAuth();
  useEffect(() => {
    if (!isLoaded) return;
    const id = new URLSearchParams(location.search).get("id");
    // Only a navigation hint. Membership always requires a verified email match.
    try {
      if (id && /^[a-f0-9-]{36}$/i.test(id))
        sessionStorage.setItem("tripz.invitation", id);
    } catch {
      // The invitation is also available through the dashboard inbox.
    }
    location.replace(isSignedIn ? "/dashboard" : "/sign-in");
  }, [isLoaded, isSignedIn]);
  return <Flight message="Opening your invitation" />;
}
