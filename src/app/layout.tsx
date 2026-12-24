import Splash from "./splash";
import { Suspense } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import { configured } from "@/config/clerk";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import "./style.css";
export const metadata = {
  title: "TripZ · Travel together",
  description: "Your shared itineraries, bookings and trip expenses.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Suspense fallback={null}>
          <Splash />
        </Suspense>
        {configured ? (
          <ClerkProvider
            signInUrl="/sign-in"
            signUpUrl="/sign-up"
            afterSignOutUrl="/?signedOut=1"
            signInForceRedirectUrl="/dashboard"
            signUpForceRedirectUrl="/dashboard"
          >
            {children}
          </ClerkProvider>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
