"use client";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { categories } from "@/constants/events";
import { routes } from "@/constants/routes";
import { cn } from "@/lib/utils";
import type { EventFilters } from "@/types/domain";

type Choice = EventFilters["category"];

/**
 * The one category style used across the site: numbered, display-type
 * categories. On the home page they are links into Events; on Events they are
 * toggle buttons that filter the list in place.
 */
export function CategoryStrip({
  eyebrow,
  active,
  onSelect,
  className,
}: {
  eyebrow: string;
  /** Filter mode: the selected category. */
  active?: Choice;
  /** Filter mode: called with the chosen category. Omit for link mode. */
  onSelect?: (category: Choice) => void;
  className?: string;
}) {
  const filtering = !!onSelect;
  const items: Choice[] = filtering ? ["All", ...categories] : categories;
  return (
    <section
      className={cn("category-strip", className)}
      aria-label={filtering ? "Filter by category" : "Browse by category"}
    >
      <span className="eyebrow">{eyebrow}</span>
      <div>
        {items.map((category, i) => {
          const number = String(filtering ? i : i + 1).padStart(2, "0");
          const content = (
            <>
              <span className="category-number" aria-hidden="true">
                {number}
              </span>
              {category === "All" ? "All events" : category}
            </>
          );
          return filtering ? (
            <button
              key={category}
              type="button"
              aria-pressed={active === category}
              className={cn(active === category && "category-active")}
              onClick={() => onSelect(category)}
            >
              {content}
            </button>
          ) : (
            <Link key={category} href={`${routes.events}?category=${category}`}>
              {content}
              <ArrowUpRight size={19} aria-hidden="true" />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
