import Footer from "@/components/footer";
import ApiWarmup from "@/components/api-warmup";
import Brand, { Wordmark } from "@/components/brand";
import styles from "./landing.module.css";
import {
  MapPin,
  Ship,
  Utensils,
  CalendarDays,
  Users,
  ArrowLeftRight,
  Ticket,
  Receipt,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { configured } from "@/config/clerk";
export const dynamic = "force-dynamic";

const features = [
  {
    icon: CalendarDays,
    title: "Day-by-day planning",
    text: "Give each stop a time, a place and an estimated cost. Switch to the calendar to spot a busy afternoon.",
  },
  {
    icon: Receipt,
    title: "Shared expenses",
    text: "Choose who paid and who joined in. Split a bill equally, by exact amounts or by percentage.",
  },
  {
    icon: ArrowLeftRight,
    title: "Settlements",
    text: "See who owes whom. Record a repayment, then let the recipient confirm it when the money arrives.",
  },
  {
    icon: Ticket,
    title: "Bookings and tickets",
    text: "Keep hotel references, travel times and tickets together so everyone can find them on the go.",
  },
  {
    icon: Users,
    title: "Group collaboration",
    text: "Invite friends to edit or view the trip. Assign checklist items so everyone knows what to bring.",
  },
  {
    icon: Wallet,
    title: "Budget tracking",
    text: "See how much of your trip budget is left. Break down spending by day or category to see where the money went.",
  },
];
const steps = [
  [
    "Create your trip",
    "Choose a destination, set your dates and give the trip a budget.",
  ],
  [
    "Invite your group",
    <>Enter each traveler’s email and choose their role. They can join from their <Wordmark /> inbox.</>,
  ],
  [
    "Plan together",
    "Build the itinerary, add bookings and track shared costs as you go.",
  ],
] as const;
export default async function Landing() {
  if (configured && (await auth()).userId) redirect("/dashboard");
  return (
    <main id="top" className={styles.grid}>
      {process.env.NODE_ENV === "production" && <ApiWarmup />}
      <header className={styles.bar}>
        <div>
          <a href="#top">
            <Brand />
          </a>
          <nav aria-label="Main navigation">
            <Link href="/sign-in">Sign in</Link>
            <Link href="/sign-up" className="btn primary">
              Get started
            </Link>
          </nav>
        </div>
      </header>
      <div>
        <section className={styles.intro}>
          <div>
            <span className={styles.badge}>Group travel planner</span>
            <h1>
              Where to next?
              <br />
              <span>Decide together.</span>
            </h1>
            <p>
              Give everyone a say in the itinerary. Share bookings, split bills
              and keep track of who owes what with <Wordmark />.
            </p>
            <div className={styles.actions}>
              <Link
                href="/sign-up"
                className="btn primary inline-flex items-center gap-2"
              >
                Plan a trip <ArrowRight size={18} />
              </Link>
              <a href="#how-it-works">See how it works ↓</a>
            </div>
          </div>
          <figure className={styles.postcard}>
            <img src="/1.jpg" alt="Italian coastal village" />
            <figcaption>
              <MapPin size={18} /> Amalfi Coast, Italy
            </figcaption>
            <div className={styles.agenda}>
              <strong>
                Day 1 <span>·</span> Amalfi
              </strong>
              <div>
                <Ship size={17} /> Ferry to Amalfi <time>09:00</time>
              </div>
              <div>
                <Utensils size={17} /> Lunch by the sea <time>12:30</time>
              </div>
            </div>
          </figure>
        </section>
      </div>
      <div className={styles.below}>
        <section
          id="features"
          className={styles.section}
          aria-labelledby="features-title"
        >
          <h2 id="features-title">Plan your trip together</h2>
          <div className={styles.features}>
            {features.map(({ icon: Icon, title, text }) => (
              <article key={title}>
                <Icon size={24} aria-hidden />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
        <section
          id="how-it-works"
          className={styles.section}
          aria-labelledby="steps-title"
        >
          <h2 id="steps-title">How it works</h2>
          <ol className={styles.steps}>
            {steps.map(([title, text], i) => (
              <li key={title}>
                <span aria-hidden>{i + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>
        <section className={styles.cta}>
          <div>
            <h2>Where will you go together?</h2>
            <p>Start with a destination. Bring the rest of the group along.</p>
          </div>
          <Link
            className="btn light inline-flex items-center gap-2"
            href="/sign-up"
          >
            Create your first trip <ArrowRight size={18} />
          </Link>
        </section>
        <Footer>
          <Brand />
        </Footer>
      </div>
    </main>
  );
}
