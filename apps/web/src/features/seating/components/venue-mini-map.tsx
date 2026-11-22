"use client";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { LayoutCell, LayoutRow, SeatLayout } from "../lib/group-seating";

/**
 * The whole venue, small: every section and row from the stage back, seats
 * drawn as squares. `mark` names each seat's look (space-separated CSS
 * suffixes: "chosen" -> mm-chosen), so the same map shows a fan's new seats in
 * the booking pop-up and the race in the lab.
 */
export function VenueMiniMap({
  layout,
  mark,
  label,
  style,
  title,
  size = "sm",
  className,
}: {
  layout: SeatLayout;
  mark: (cell: LayoutCell) => string;
  /** Text inside a seat (the lab prints fan numbers). */
  label?: (cell: LayoutCell) => ReactNode;
  /** Per-seat style (the lab sets each fan's colour). */
  style?: (cell: LayoutCell) => CSSProperties | undefined;
  /** What the map shows, for screen readers. */
  title: string;
  size?: "sm" | "lg";
  className?: string;
}) {
  const cells = layout.rows.flatMap((r) => r.cells);
  if (!cells.length) return null;
  const minX = Math.min(...cells.map((c) => c.x));
  const maxX = Math.max(...cells.map((c) => c.x));
  // Half-seat columns, so rows of different widths line up as drawn.
  const columns = Math.round((maxX - minX) * 2) + 2;
  const sections: LayoutRow[][] = [];
  for (const row of layout.rows) {
    const last = sections.at(-1);
    if (last && last[0].sectionId === row.sectionId) last.push(row);
    else sections.push([row]);
  }
  return (
    <div
      className={cn("mini-map", `mini-map-${size}`, className)}
      role="img"
      aria-label={title}
      style={{ "--columns": columns } as CSSProperties}
    >
      <span className="mini-map-stage" aria-hidden="true">
        STAGE
      </span>
      {sections.map((rows) => (
        <span className="mini-map-section" key={rows[0].sectionId}>
          {sections.length > 1 && (
            <span className="mini-map-section-name">{rows[0].sectionName}</span>
          )}
          {rows.map((row) => (
            <span className="mini-map-row" key={row.key}>
              <span className="mini-map-row-label">{row.label}</span>
              <span className="mini-map-seats">
                {row.cells.map((cell) => (
                  <i
                    key={cell.seat.seatId}
                    className={mark(cell)
                      .split(" ")
                      .map((token) => `mm-${token}`)
                      .join(" ")}
                    style={{
                      ...style?.(cell),
                      gridColumn: `${Math.round((cell.x - minX) * 2) + 1} / span 2`,
                    }}
                  >
                    {label?.(cell)}
                  </i>
                ))}
              </span>
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}

/** The key under a mini map: one swatch per seat look. */
export function MiniMapLegend({
  items,
}: {
  items: { mark: string; label: string }[];
}) {
  return (
    <ul className="mini-map-legend">
      {items.map((item) => (
        <li key={item.mark}>
          <i className={`mm-${item.mark}`} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
