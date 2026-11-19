export function SeatLegend({
  live = false,
  owned = false,
}: {
  live?: boolean;
  /** Show the "Your ticket" key (the fan owns seats on this map). */
  owned?: boolean;
}) {
  return (
    <ul className="seat-legend" aria-label="Seat legend">
      {[
        { label: "Available", className: "seat-available" },
        { label: "Your selection", className: "seat-selected" },
        ...(live
          ? [
              {
                label: "Another fan is looking",
                className: "seat-available seat-contested",
              },
            ]
          : []),
        { label: "Held", className: "seat-held" },
        { label: "Sold", className: "seat-sold" },
        ...(owned
          ? [{ label: "Your ticket", className: "seat-sold seat-owned" }]
          : []),
      ].map((item) => (
        <li key={item.label}>
          <span className={`seat-swatch ${item.className}`} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
