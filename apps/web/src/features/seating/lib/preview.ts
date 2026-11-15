import type { EventSeat, Venue } from "@/types/domain";
export function previewSeats(venue: Venue): EventSeat[] {
  return venue.sections.flatMap((section) =>
    section.rows.flatMap((row) =>
      Array.from({ length: section.seatsPerRow }, (_, i) => {
        const id = `${venue.id}-${section.id}-${row}-${i + 1}`;
        return {
          id,
          eventId: "preview",
          seatId: id,
          sectionName: section.name,
          status: "AVAILABLE" as const,
          price: section.defaultPrice,
          seat: {
            id,
            venueId: venue.id,
            sectionId: section.id,
            row,
            number: i + 1,
          },
        };
      }),
    ),
  );
}
