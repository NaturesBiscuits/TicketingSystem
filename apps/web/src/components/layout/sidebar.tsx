"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CalendarDays,
  LayoutDashboard,
  MapPin,
  ScanLine,
} from "lucide-react";
import { routes } from "@/constants/routes";
const links = [
  { href: routes.dashboard, label: "Overview", icon: LayoutDashboard },
  { href: routes.organizerEvents, label: "Events", icon: CalendarDays },
  { href: routes.organizerVenues, label: "Venues & seats", icon: MapPin },
  { href: routes.analytics, label: "Analytics", icon: BarChart3 },
  { href: routes.checkIn, label: "Door check-in", icon: ScanLine },
];
export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="organizer-sidebar">
      <p className="eyebrow">ORGANIZER WORKSPACE</p>
      <nav aria-label="Organizer navigation">
        {links.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={pathname.startsWith(href) ? "active" : ""}
            aria-current={pathname.startsWith(href) ? "page" : undefined}
          >
            <Icon size={18} />
            {label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
