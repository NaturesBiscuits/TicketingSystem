// Placeholder in the shape of the event page (back link, title, facts,
// poster, about). Shown by the route's loading.tsx the moment an event is
// tapped, and by EventDetails while the event query is pending, so the page
// doesn't jump between two different skeletons.
export function EventDetailsSkeleton() {
  return (
    <div className="container page">
      <div role="status" aria-label="Loading event">
        <div className="skeleton skeleton-back-link back-link" />
        <div className="event-detail-header">
          <div>
            <div className="skeleton skeleton-badge" />
            <div className="skeleton skeleton-title" />
            <div className="skeleton skeleton-title short" />
            <div className="skeleton skeleton-line short" />
            <div className="event-facts">
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="skeleton-fact">
                  <div className="skeleton skeleton-fact-icon" />
                  <div>
                    <div className="skeleton skeleton-fact-line" />
                    <div className="skeleton skeleton-fact-line short" />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="skeleton event-poster" />
        </div>
        <span className="sr-only">Loading…</span>
      </div>
    </div>
  );
}
