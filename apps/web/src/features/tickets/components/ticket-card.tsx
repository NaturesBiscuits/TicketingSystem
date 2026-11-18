"use client";
import { QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EventPoster } from "@/features/events/components/event-poster";
import { dateTime, money } from "@/lib/utils";
import type { EventListing, Ticket } from "@/types/domain";
import { TicketPass } from "./ticket-pass";

const statusLabel: Record<Ticket["status"], string> = {
  VALID: "VALID",
  USED: "CHECKED IN",
  CANCELLED: "CANCELLED",
};
export function TicketCard({
  ticket,
  event,
}: {
  ticket: Ticket;
  event: EventListing;
}) {
  return (
    <article className="ticket-card">
      <EventPoster event={event} />
      <div>
        <Badge className={ticket.status === "VALID" ? "badge-success" : ""}>
          {statusLabel[ticket.status]}
        </Badge>
        <h3>{event.title}</h3>
        <p>{dateTime(event.startsAt)}</p>
        <p>{event.venue.name}</p>
        <p className="ticket-seat-label">
          {ticket.seat.sectionName} · Row {ticket.seat.row} · Seat{" "}
          {ticket.seat.number}
        </p>
        <p className="fine-print">
          Purchased{" "}
          <time dateTime={ticket.issuedAt}>{dateTime(ticket.issuedAt)}</time>
        </p>
        {ticket.usedAt && (
          <p className="fine-print">
            Checked in{ticket.checkedInGate && ` at ${ticket.checkedInGate}`}{" "}
            <time dateTime={ticket.usedAt}>{dateTime(ticket.usedAt)}</time>
          </p>
        )}
      </div>
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm">
            <QrCode size={16} />
            View ticket
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>{event.title}</DialogTitle>
          <DialogDescription>
            {dateTime(event.startsAt)} · {event.venue.name}
          </DialogDescription>
          <TicketPass ticket={ticket} />
          <dl className="detail-list">
            <div>
              <dt>Section</dt>
              <dd>{ticket.seat.sectionName}</dd>
            </div>
            <div>
              <dt>Seat</dt>
              <dd>
                Row {ticket.seat.row} · Seat {ticket.seat.number}
              </dd>
            </div>
            <div>
              <dt>Price</dt>
              <dd>{money(ticket.seat.price)}</dd>
            </div>
            <div>
              <dt>Purchased</dt>
              <dd>
                <time dateTime={ticket.issuedAt}>
                  {dateTime(ticket.issuedAt)}
                </time>
              </dd>
            </div>
            <div>
              <dt>Ticket</dt>
              <dd>{ticket.id}</dd>
            </div>
            <div>
              <dt>Order</dt>
              <dd>{ticket.orderId}</dd>
            </div>
          </dl>
        </DialogContent>
      </Dialog>
    </article>
  );
}
