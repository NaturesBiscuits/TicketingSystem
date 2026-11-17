import { WaitingRoom } from "@/features/waiting-room/components/waiting-room";
export const metadata = { title: "Waiting room" };
export default async function Page({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  return <WaitingRoom eventId={eventId} />;
}
