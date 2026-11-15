import { EventDetails } from "@/features/events/components/event-details";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ cancelled?: string }>;
}) {
  const [{ eventId }, query] = await Promise.all([params, searchParams]);
  return (
    <EventDetails eventId={eventId} cancelled={query.cancelled === "true"} />
  );
}
