"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, DoorOpen } from "lucide-react";
import { ticketsService } from "@/services";
import { keys } from "@/hooks/queries";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/shared/states";
import { dateTime } from "@/lib/utils";
import type { Ticket } from "@/types/domain";

/**
 * The fan's door pass. The QR encodes "TKT1.<ticket>.<128-bit secret>", which
 * only the owner can fetch. While the ticket is unused the pass re-checks
 * itself, so it flips to "Checked in" the moment a gate scans it.
 */
export function TicketPass({ ticket }: { ticket: Ticket }) {
  const pass = useQuery({
    queryKey: keys.ticketPass(ticket.id),
    queryFn: () => ticketsService.getTicketPass(ticket.id),
    refetchInterval: (query) =>
      query.state.data?.status === "VALID" && !query.state.data.demo
        ? 5000
        : false,
  });
  const [copied, setCopied] = useState(false);
  if (pass.isPending)
    return <div className="ticket-pass ticket-pass-loading" aria-busy="true" />;
  if (pass.isError)
    return <ErrorState error={pass.error} retry={() => void pass.refetch()} />;
  const used = pass.data.status === "USED";
  return (
    <div className="ticket-pass">
      <div
        className={used ? "ticket-pass-qr ticket-pass-used" : "ticket-pass-qr"}
      >
        <QRCodeSVG
          value={pass.data.code}
          size={208}
          level="M"
          marginSize={2}
          title={`Entry code for ticket ${ticket.id}`}
        />
        {used && (
          <div className="ticket-pass-stamp" role="status">
            <DoorOpen size={22} aria-hidden="true" />
            <strong>CHECKED IN</strong>
            <span>
              {pass.data.gate}
              {pass.data.usedAt && <> · {dateTime(pass.data.usedAt)}</>}
            </span>
          </div>
        )}
      </div>
      {pass.data.demo ? (
        <p className="fine-print">
          Demo pass · Not valid for entry. Real passes need the Supabase data
          source.
        </p>
      ) : (
        <p className="fine-print">
          {used
            ? "This pass has been used. It can’t let anyone else in."
            : "Show this at the door. It works once: the first scan lets you in, any copy after that is refused."}
        </p>
      )}
      {!used && !pass.data.demo && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            void navigator.clipboard
              ?.writeText(pass.data.code)
              .then(() => setCopied(true))
              .catch(() => undefined);
          }}
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? "Code copied" : "Copy entry code"}
        </Button>
      )}
    </div>
  );
}
