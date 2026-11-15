"use client";
import { useAnalytics } from "@/hooks/queries";
import { ErrorState, PageSkeleton } from "@/components/shared/states";
import { money } from "@/lib/utils";
export function Analytics() {
  const query = useAnalytics();
  if (query.isPending) return <PageSkeleton cards={2} />;
  if (query.isError)
    return (
      <ErrorState error={query.error} retry={() => void query.refetch()} />
    );
  const data = query.data;
  const max = Math.max(1, ...data.sales.map((s) => s.amount));
  const reservations = data.reservationCounts.reduce(
    (sum, s) => sum + s.count,
    0,
  );
  return (
    <>
      <div className="stat-grid">
        {[
          { label: "Simulated ticket sales", value: money(data.revenue) },
          { label: "Tickets issued", value: data.ticketsSold },
          { label: "Active reservations", value: data.activeReservations },
          { label: "Published events", value: data.publishedEvents },
        ].map((s) => (
          <div key={s.label}>
            <p className="stat-label">{s.label}</p>
            <p className="stat-value">{s.value}</p>
          </div>
        ))}
      </div>
      <div className="chart-layout">
        <section>
          <h2>THE LAST SEVEN DAYS</h2>
          <div
            className="sales-chart"
            role="img"
            aria-label={`Daily simulated revenue: ${data.sales.map((s) => `${s.label}: ${money(s.amount)}`).join(", ")}`}
          >
            {data.sales.map((s) => (
              <div className="sales-bar" key={s.label}>
                <div
                  style={{
                    height: `${Math.max(1.5, (s.amount / max) * 100)}%`,
                  }}
                  title={`${s.label}: ${money(s.amount)}`}
                />
                <small>{s.label}</small>
              </div>
            ))}
          </div>
          <p className="fine-print">
            Charts reflect this browser’s mock orders, including the sample past
            ticket.
          </p>
          <details>
            <summary>View sales data</summary>
            <table className="analytics-table">
              <caption className="sr-only">
                Simulated daily ticket revenue
              </caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {data.sales.map((s) => (
                  <tr key={s.label}>
                    <td>{s.label}</td>
                    <td>{money(s.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
        <section>
          <h2>RESERVATION SNAPSHOT</h2>
          <div className="reservation-stats">
            {data.reservationCounts.map((s) => (
              <div className="reservation-stat" key={s.label}>
                <div>
                  <span>{s.label}</span>
                  <strong>{s.count}</strong>
                </div>
                <div className="reservation-track">
                  <div
                    style={{
                      width: `${reservations ? (s.count / reservations) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          {!reservations && (
            <p className="fine-print">
              Create a reservation to see the breakdown.
            </p>
          )}
        </section>
      </div>
    </>
  );
}
