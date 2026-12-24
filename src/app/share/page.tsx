import styles from "../landing.module.css";
import { Plane, ArrowUpRight } from "lucide-react";
import SharedItinerary from "../../components/shared-itinerary";
import Footer from "../../components/footer";
import Link from "next/link";
import Image from "next/image";

export const metadata = {
  title: "Shared itinerary · TripZ",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function SharePage() {
  return (
    <div className={styles.grid}>
      <SharedItinerary
        privateActions={
          <>
            <Link className="btn primary" href="/sign-in">
              Sign in
            </Link>
            <Link className="btn light" href="/">
              Go home
            </Link>
          </>
        }
        footer={
          <div className={styles.below}>
            <section className="shareCTA">
              <Plane size={32} />
              <h2>Planning a trip of your own?</h2>
              <p>
                Build a day-by-day plan, invite friends and split expenses with
                TripZ.
              </p>
              <div className="row wrap">
                <Link className="btn primary row" href="/dashboard">
                  Let’s Get Started <ArrowUpRight />
                </Link>
                <Link className="btn light" href="/#features">
                  Explore TripZ
                </Link>
              </div>
            </section>
            <Footer shared>
              <span className="brand">
                <Image src="/icon.svg" width={37} height={37} alt="" />
                TripZ
              </span>
            </Footer>
          </div>
        }
      >
        <Link className="brand" href="/">
          <Image src="/icon.svg" width={37} height={37} alt="" />
          TripZ
        </Link>
      </SharedItinerary>
    </div>
  );
}
