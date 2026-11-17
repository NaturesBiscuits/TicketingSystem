"use client";
import Link from "next/link";
import {
  ArrowRight,
  Clock3,
  DoorOpen,
  Lock,
  RefreshCw,
  Ticket,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { routes } from "@/constants/routes";

/** Centered prompt shown when a signed-out fan tries to hold seats. */
export function SignInToReserveDialog({
  open,
  onOpenChange,
  eventId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="dialog-content booking-dialog">
        <Lock
          className="booking-dialog-icon"
          size={34}
          strokeWidth={1.5}
          aria-hidden="true"
        />
        <p className="eyebrow">ONE QUICK STEP.</p>
        <DialogTitle asChild>
          <h2>SIGN IN TO RESERVE SEATS.</h2>
        </DialogTitle>
        <DialogDescription>
          Holds belong to your account, so nobody else can check out with your
          seats. Sign in and we’ll bring you right back to this event.
        </DialogDescription>
        <div className="booking-dialog-actions">
          <Button asChild>
            <Link href={routes.loginNext(`${routes.event(eventId)}#seats`)}>
              Sign in
              <ArrowRight size={18} />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={routes.register}>Create an account</Link>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Explains the lobby before a fan commits to joining it. */
export function JoinQueueDialog({
  open,
  onOpenChange,
  eventId,
  eventTitle,
  capacity,
  windowMinutes,
  signedIn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  eventTitle: string;
  capacity: number;
  windowMinutes: number;
  signedIn: boolean;
}) {
  const queue = routes.queue(eventId);
  const points = [
    {
      icon: DoorOpen,
      text: "First come, first served. Your place is saved the moment you join.",
    },
    {
      icon: Users,
      text: `${capacity} ${capacity === 1 ? "fan shops" : "fans shop"} at a time, for up to ${windowMinutes} ${windowMinutes === 1 ? "minute" : "minutes"} each.`,
    },
    {
      icon: RefreshCw,
      text: "Keep the tab open. Refreshing won’t cost you your place.",
    },
    {
      icon: Ticket,
      text: "When it’s your turn, we take you straight to the seat map. Seats you hold are yours for 10 minutes.",
    },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="dialog-content booking-dialog">
        <Clock3
          className="booking-dialog-icon"
          size={34}
          strokeWidth={1.5}
          aria-hidden="true"
        />
        <p className="eyebrow">BEFORE YOU JOIN THE LINE.</p>
        <DialogTitle asChild>
          <h2>HERE’S HOW THE LOBBY WORKS.</h2>
        </DialogTitle>
        <DialogDescription>
          {eventTitle} is in high demand, so fans are let in a few at a time.
        </DialogDescription>
        <ul className="booking-dialog-points">
          {points.map(({ icon: Icon, text }) => (
            <li key={text}>
              <Icon size={18} aria-hidden="true" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <div className="booking-dialog-actions">
          <Button asChild>
            <Link href={signedIn ? queue : routes.loginNext(queue)}>
              {signedIn ? "Join the queue" : "Sign in to join the queue"}
              <ArrowRight size={18} />
            </Link>
          </Button>
          <DialogClose asChild>
            <Button variant="ghost">Not yet</Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
