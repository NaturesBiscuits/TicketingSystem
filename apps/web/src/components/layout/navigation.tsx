"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { routes } from "@/constants/routes";
export const publicNav = [
  { href: routes.events, label: "Discover" },
  { href: routes.venues, label: "Venues" },
  { href: routes.lab, label: "Concurrency lab" },
  { href: routes.tickets, label: "My tickets" },
];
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
