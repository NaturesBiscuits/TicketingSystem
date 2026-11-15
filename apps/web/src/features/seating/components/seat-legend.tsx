export function SeatLegend() {
  return (
    <ul className="seat-legend" aria-label="Seat legend">
      {[
        { label: "Available", className: "seat-available" },
        { label: "Your selection", className: "seat-selected" },
        { label: "Held", className: "seat-held" },
        { label: "Sold", className: "seat-sold" },
      ].map((item) => (
        <li key={item.label}>
          <span className={`seat-swatch ${item.className}`} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
