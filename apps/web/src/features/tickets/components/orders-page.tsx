"use client";
import Link from "next/link";
import { useEvent, useOrders } from "@/hooks/queries";
import { PageHeading } from "@/components/shared/page-heading";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  PageSkeleton,
} from "@/components/shared/states";
import { routes } from "@/constants/routes";
import { isSignedOut } from "@/services/errors";
import { DemoDataNotice } from "./demo-data-notice";
import { money, shortDate } from "@/lib/utils";
import type { Order } from "@/types/domain";
function OrderRow({ order }: { order: Order }) {
  const { data: event } = useEvent(order.eventId);
  return (
    <article className="order-row">
      <div>
        <h3>{event?.title ?? "Loading event…"}</h3>
        <p>
          {shortDate(order.createdAt)} · {order.ticketIds.length}{" "}
          {order.ticketIds.length === 1 ? "ticket" : "tickets"} · {order.status}
        </p>
        <p className="reference">{order.id}</p>
      </div>
      <strong>{money(order.total)}</strong>
      <Button variant="outline" asChild>
        <Link href={routes.confirmation(order.id)}>View order</Link>
      </Button>
    </article>
  );
}
export function OrdersPage() {
  const orders = useOrders();
  return (
    <div className="container page">
      <PageHeading
        eyebrow="ALL YOUR PLANS, ACCOUNTED FOR."
        title="YOUR ORDERS."
      />
      <DemoDataNotice />
      {orders.isPending ? (
        <PageSkeleton cards={2} />
      ) : isSignedOut(orders.error) ? (
        <EmptyState
          title="Sign in to see your orders."
          description="Your orders are tied to your account, so only you can see them."
          href={routes.loginNext(routes.orders)}
          action="Sign in"
        />
      ) : orders.isError ? (
        <ErrorState error={orders.error} retry={() => void orders.refetch()} />
      ) : !orders.data.length ? (
        <EmptyState
          title="No orders yet."
          description="Your confirmed bookings will appear here."
          href={routes.events}
        />
      ) : (
        orders.data.map((order) => <OrderRow key={order.id} order={order} />)
      )}
    </div>
  );
}
