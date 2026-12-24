"use client";

export default function ErrorPage() {
  return (
    <main className="shell recovery">
      <h2 role="alert">Couldn’t load this page.</h2>
      <button className="btn primary" onClick={() => window.location.reload()}>
        Try again
      </button>
    </main>
  );
}
