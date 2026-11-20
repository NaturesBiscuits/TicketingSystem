import { EventDetailsSkeleton } from "@/features/events/components/event-details-skeleton";

// Without this, a dynamic route isn't prefetched and the tap waits for the
// server before anything changes, which on phones looks frozen. With it, Next
// prefetches this skeleton and shows it immediately.
export default function Loading() {
  return <EventDetailsSkeleton />;
}
