// The root flight stays mounted as route, Clerk and query loading states change.
export default function Loading() {
  return (
    <div data-tripz-pending="" role="status" className="sr-only">
      Loading…
    </div>
  );
}
