import Link from "next/link";
import { Wordmark } from "@/components/brand";

export default function NotFound() {
  return (
    <main className="shell recovery">
      <h1>Page not found</h1>
      <Link className="btn primary" href="/">
        Back to <Wordmark />
      </Link>
    </main>
  );
}
