import { PageSkeleton } from "@/components/shared/states";

// Keeps the waiting room on its own skeleton rather than inheriting the event
// page's one from ../loading.tsx.
export default function Loading() {
  return (
    <div className="container page">
      <PageSkeleton cards={1} />
    </div>
  );
}
