import { CheckoutPage } from "@/features/checkout/components/checkout-page";
export const metadata = { title: "Checkout" };
export default async function Page({
  params,
}: {
  params: Promise<{ reservationId: string }>;
}) {
  const { reservationId } = await params;
  return <CheckoutPage reservationId={reservationId} />;
}
