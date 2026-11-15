import Link from "next/link";
import { ArrowUpRight, Ticket } from "lucide-react";
import { routes } from "@/constants/routes";
export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-top">
        <div>
          <Link href={routes.home} className="wordmark">
            <Ticket size={25} />
            TICKETING
          </Link>
          <p>
            Less scrolling.
            <br />
            More being there.
          </p>
        </div>
        <nav aria-label="Footer navigation">
          <Link href={routes.events}>
            Find an event
            <ArrowUpRight size={16} />
          </Link>
          <Link href={routes.tickets}>
            Your tickets
            <ArrowUpRight size={16} />
          </Link>
          <Link href={routes.dashboard}>
            For organizers
            <ArrowUpRight size={16} />
          </Link>
        </nav>
        <p className="footer-note">
          Frontend preview
          <br />
          All events and bookings are simulated.
          <br />
          No payments are collected.
        </p>
      </div>
      <div className="container footer-bottom">
        <span>BUILT FOR THE MOMENT.</span>
        <span>Metro Manila · Philippines</span>
      </div>
    </footer>
  );
}
