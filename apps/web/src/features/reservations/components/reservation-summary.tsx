import { money } from "@/lib/utils";
import type { ReservationItem } from "@/types/domain";
export function ReservationSummary({ items }: { items: ReservationItem[] }) {
  return (
    <div className="reservation-summary">
      <ul>
        {items.map((item) => (
          <li key={item.seatId}>
            <span>
              <strong>{item.sectionName}</strong>
              <small>
                Row {item.row} · Seat {item.number}
              </small>
            </span>
            <span>{money(item.price)}</span>
          </li>
        ))}
      </ul>
      <div className="summary-total">
        <span>
          Total{" "}
          <small>
            PHP · {items.length} {items.length === 1 ? "seat" : "seats"}
          </small>
        </span>
        <strong>
          {money(items.reduce((sum, item) => sum + item.price, 0))}
        </strong>
      </div>
      <p className="fine-print">No additional fees in this demo.</p>
    </div>
  );
}
