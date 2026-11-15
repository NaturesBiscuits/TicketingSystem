import { EventEditor } from "@/features/organizer/components/event-editor";
export const metadata = { title: "Edit event" };
export default async function Page({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  return <EventEditor eventId={eventId} />;
}
