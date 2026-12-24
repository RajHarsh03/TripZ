import { SignIn, SignUp } from "@clerk/nextjs";
import Link from "next/link";
import Image from "next/image";
import Brand from "@/components/brand";
import { ArrowLeft } from "lucide-react";
import { configured } from "@/config/clerk";
import styles from "./access.module.css";

const appearance = {
  variables: {
    colorPrimary: "#ff9063",
    colorPrimaryForeground: "#20211e",
    colorForeground: "#20211e",
    fontFamily: '"DM Sans Variable", sans-serif',
    borderRadius: "10px",
  },
  elements: {
    rootBox: styles.widget,
    cardBox: styles.box,
    card: styles.card,
    headerTitle: styles.title,
    formButtonPrimary: styles.primary,
    socialButtonsBlockButton: styles.social,
    footerActionLink: styles.link,
    formFieldInput: styles.field,
  },
};

export default function Access({ signup = false }: { signup?: boolean }) {
  const Form = signup ? SignUp : SignIn;
  return (
    <main className={styles.page}>
      <div className={styles.top}>
        <Link href="/">
          <Brand />
        </Link>
        <Link href="/">
          <ArrowLeft size={16} /> Back to home
        </Link>
      </div>
      <div className={styles.layout}>
        <div className={styles.panel}>
          <div className={styles.route} aria-hidden="true">
            <svg width="220" height="112" viewBox="0 0 220 112" fill="none">
              <path
                d="M8 96C50 96 115 62 88 41C61 20 40 97 118 75Q155 64 181 31"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray="5 7"
              />
              <circle
                cx="8"
                cy="96"
                r="5"
                fill="var(--accent)"
                stroke="currentColor"
              />
            </svg>
            <Image src="/icon.svg" width={50} height={50} alt="" />
          </div>
          {configured ? (
            <Form
              appearance={appearance}
              fallback={
                <div className={styles.wait}>
                  <span role="status">{signup ? "Preparing sign-up…" : "Preparing sign-in…"}</span>
                </div>
              }
            />
          ) : (
            <p>
              We couldn’t load this page. Please try again later.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
