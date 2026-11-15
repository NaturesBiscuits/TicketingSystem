import { ConfirmationPage } from "@/features/checkout/components/confirmation-page";
export const metadata = { title: "Booking confirmed" };
export default async function Page({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  return <ConfirmationPage orderId={orderId} />;
}
