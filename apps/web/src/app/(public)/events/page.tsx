import { Suspense } from "react";
import { EventDiscovery } from "@/features/events/components/event-discovery";
import { PageSkeleton } from "@/components/shared/states";
export const metadata = { title: "Discover events" };
export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="container page">
          <PageSkeleton cards={6} />
        </div>
      }
    >
      <EventDiscovery />
    </Suspense>
  );
}
