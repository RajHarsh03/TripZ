"use client";

import type { ReactNode } from "react";
import { Wordmark } from "./brand";
import styles from "@/app/landing.module.css";

export default function Footer({
  children,
  onTrips,
  shared,
}: {
  children: ReactNode;
  shared?: boolean;
  onTrips?: () => void;
}) {
  return (
    <footer
      className={
        onTrips
          ? "shell " + styles.footer + " " + styles.workspaceFooter
          : styles.footer
      }
    >
      {onTrips || shared ? (
        <button
          aria-label="TripZ, back to top"
          onClick={() => window.scrollTo(0, 0)}
        >
          {children}
        </button>
      ) : (
        <a href="#top" aria-label="TripZ, back to top">
          {children}
        </a>
      )}
      <nav aria-label="Footer">
        {onTrips ? (
          <button onClick={onTrips}>My trips</button>
        ) : (
          <a href={shared ? "/#features" : "#features"}>Features</a>
        )}
        <button popoverTarget="privacy">Privacy</button>
        <button popoverTarget="terms">Terms</button>
      </nav>
      <section
        popover="auto"
        id="privacy"
        className={styles.info}
        aria-labelledby="privacy-title"
      >
        <h2 id="privacy-title">Privacy</h2>
        <p>
          <Wordmark /> uses Clerk for sign-in and stores your name and verified email
          to identify you and match trip invitations.
        </p>
        <p>
          Trip members can see each other’s names and email addresses, shared
          plans, expenses and uploaded files. Check the member list before
          sharing sensitive documents.
        </p>
        <button
          className="btn primary"
          popoverTarget="privacy"
          popoverTargetAction="hide"
        >
          Close
        </button>
      </section>
      <section
        popover="auto"
        id="terms"
        className={styles.info}
        aria-labelledby="terms-title"
      >
        <h2 id="terms-title">Terms</h2>
        <p>
          Only share documents you have permission to share. Respect other
          travelers’ privacy and keep booking details within your group.
        </p>
        <p>
          <Wordmark /> records expenses and repayments. It does not transfer money or
          make reservations. Confirm a repayment only after receiving it.
        </p>
        <button
          className="btn primary"
          popoverTarget="terms"
          popoverTargetAction="hide"
        >
          Close
        </button>
      </section>
    </footer>
  );
}
