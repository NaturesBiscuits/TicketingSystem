import { EmptyState } from "@/components/shared/states";
export default function NotFound() {
  return (
    <div className="container page">
      <EmptyState
        title="This one’s off the setlist."
        description="We couldn’t find that page. There’s plenty more to discover."
        href="/events"
      />
    </div>
  );
}
