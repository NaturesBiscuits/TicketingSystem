"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Armchair, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { routes } from "@/constants/routes";

const tabs = [
  {
    href: routes.lab,
    icon: Armchair,
    title: "Races",
    note: "100 bots at one seat, webhooks, the door",
  },
  {
    href: routes.labGroups,
    icon: Users,
    title: "Group seating",
    note: "Groups collide, then get suggestions",
  },
];

/** The lab's two pages. */
export function LabTabs() {
  const pathname = usePathname();
  return (
    <nav className="lab-tabs" aria-label="Lab pages">
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn("lab-tab", active && "active")}
            aria-current={active ? "page" : undefined}
          >
            <tab.icon size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>
              <strong>{tab.title}</strong>
              <small>{tab.note}</small>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
