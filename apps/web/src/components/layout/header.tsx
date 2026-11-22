"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Menu, Ticket, UserRound, X } from "lucide-react";
import { routes } from "@/constants/routes";
import { useUser } from "@/hooks/queries";
import { Button } from "@/components/ui/button";
import { LabNavLink, Navigation } from "./navigation";
import { ThemeToggle } from "./theme-toggle";
export function Header() {
  const [open, setOpen] = useState(false);
  const { data: user } = useUser();
  return (
    <>
      <div className="announcement">
        GOOD PLANS START WITH A TICKET{" "}
        {/* The second slogan is dropped on phones so the bar stays one line. */}
        <span className="announcement-more">
          <span aria-hidden="true">—</span> FIND YOUR NEXT LIVE MOMENT
        </span>{" "}
        <ArrowUpRight size={13} />
      </div>
      <header className="site-header">
        <div className="container header-inner">
          <Link
            href={routes.home}
            className="wordmark"
            aria-label="Ticketing home"
          >
            <Ticket size={27} strokeWidth={2} />
            TICKETING<span className="wordmark-dot">®</span>
          </Link>
          <div className="desktop-nav">
            <Navigation />
          </div>
          <div className="header-actions">
            {user && user.role !== "CUSTOMER" && (
              <Link className="organizer-link" href={routes.dashboard}>
                Organizer
                <ArrowUpRight size={14} />
              </Link>
            )}
            <ThemeToggle />
            <Button
              variant="outline"
              size="sm"
              className="header-account"
              asChild
            >
              <Link href={user ? routes.profile : routes.login}>
                <UserRound size={16} />
                {/* Icon-only on very narrow phones; still read aloud. */}
                <span className="header-account-label">
                  {user ? user.name.split(" ")[0] : "Sign in"}
                </span>
              </Link>
            </Button>
            <span className="header-lab">
              <LabNavLink />
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="mobile-menu-button"
              aria-expanded={open}
              aria-controls="mobile-navigation"
              aria-label={open ? "Close navigation" : "Open navigation"}
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={22} /> : <Menu size={22} />}
            </Button>
          </div>
        </div>
        {open && (
          <div id="mobile-navigation" className="mobile-navigation">
            <Navigation onNavigate={() => setOpen(false)} />
            <LabNavLink onNavigate={() => setOpen(false)} />
            {user?.role !== "CUSTOMER" && user && (
              <Link href={routes.dashboard} onClick={() => setOpen(false)}>
                Organizer dashboard
              </Link>
            )}
          </div>
        )}
      </header>
    </>
  );
}
