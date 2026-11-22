"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";
import { routes } from "@/constants/routes";
export const publicNav = [
  { href: routes.events, label: "Discover" },
  { href: routes.venues, label: "Venues" },
  { href: routes.tickets, label: "My tickets" },
];
/**
 * The lab is not a shopping page, so it sits apart from the main links: a
 * boxed, differently coloured link at the far right of the header (and at
 * the end of the phone menu).
 */
export function LabNavLink({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = pathname.startsWith(routes.lab);
  return (
    <Link
      href={routes.lab}
      className={cn("lab-nav-link", active && "active")}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
    >
      <FlaskConical size={15} strokeWidth={2} aria-hidden="true" />
      Concurrency lab
    </Link>
  );
}
export function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main navigation" className="main-nav">
      {publicNav.map((item) => (
        <Link
          key={item.href}
          className={cn(pathname.startsWith(item.href) && "active")}
          href={item.href}
          onClick={onNavigate}
          aria-current={pathname.startsWith(item.href) ? "page" : undefined}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
