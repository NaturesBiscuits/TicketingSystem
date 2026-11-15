import type { Event, Seat, User, Venue } from "@/types/domain";

export const demoUser: User = {
  id: "customer-demo",
  name: "Alex Rivera",
  email: "alex@example.com",
  role: "CUSTOMER",
};
export const venues: Venue[] = [
  {
    id: "harbor-arena",
    name: "Harbor Arena",
    city: "Pasay",
    address: "Seaside Boulevard, Pasay, Metro Manila",
    description:
      "A waterfront arena made for big nights and even bigger singalongs.",
    sections: [
      {
        id: "floor",
        name: "Floor",
        rows: ["A", "B", "C", "D"],
        seatsPerRow: 10,
        defaultPrice: 450000,
      },
      {
        id: "lower",
        name: "Lower box",
        rows: ["E", "F", "G"],
        seatsPerRow: 12,
        defaultPrice: 280000,
      },
      {
        id: "upper",
        name: "Upper box",
        rows: ["H", "I"],
        seatsPerRow: 12,
        defaultPrice: 150000,
      },
    ],
  },
  {
    id: "city-theatre",
    name: "The City Theatre",
    city: "Makati",
    address: "Legazpi Street, Makati, Metro Manila",
    description:
      "An intimate room for stories, standing ovations, and the occasional encore.",
    sections: [
      {
        id: "orchestra",
        name: "Orchestra",
        rows: ["A", "B", "C"],
        seatsPerRow: 8,
        defaultPrice: 180000,
      },
      {
        id: "balcony",
        name: "Balcony",
        rows: ["D", "E"],
        seatsPerRow: 6,
        defaultPrice: 95000,
      },
    ],
  },
  {
    id: "garden-stage",
    name: "Garden Stage",
    city: "Quezon City",
    address: "East Avenue, Quezon City, Metro Manila",
    description: "Open skies, good company, and a stage tucked into the green.",
    sections: [
      {
        id: "front",
        name: "Front lawn",
        rows: ["A", "B", "C"],
        seatsPerRow: 8,
        defaultPrice: 220000,
      },
      {
        id: "garden",
        name: "Garden seats",
        rows: ["D", "E", "F"],
        seatsPerRow: 10,
        defaultPrice: 120000,
      },
    ],
  },
];

// Relative seed dates keep this development catalogue useful whenever it is opened.
const date = (days: number, hour = 19) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hour - 8, 0, 0, 0);
  return d.toISOString();
};
const event = (
  id: string,
  title: string,
  category: Event["category"],
  venueId: string,
  days: number,
  poster: Event["poster"],
  featured = false,
): Event => ({
  id,
  title,
  subtitle:
    category === "Music" ? "Live, loud & together" : "Be there for the moment",
  category,
  venueId,
  startsAt: date(days),
  poster,
  featured,
  description: `${title} brings a night to remember to the city. Take your pick of seats, bring your favorite people, and experience it together. Doors open one hour before the event. All seating is reserved; please arrive early and have your ticket ready.`,
  organizerId: "organizer-demo",
  status: "PUBLISHED",
  sectionPrices: {},
});
export const events: Event[] = [
  event(
    "after-hours",
    "AFTER HOURS",
    "Music",
    "harbor-arena",
    14,
    "orange",
    true,
  ),
  event(
    "city-sessions",
    "CITY SESSIONS",
    "Music",
    "garden-stage",
    7,
    "sage",
    true,
  ),
  event(
    "the-last-act",
    "THE LAST ACT",
    "Theatre",
    "city-theatre",
    10,
    "ink",
    true,
  ),
  event("courtside", "COURTSIDE", "Sports", "harbor-arena", 5, "rose"),
  event("laugh-track", "LAUGH TRACK", "Comedy", "city-theatre", 12, "orange"),
  event("out-of-office", "OUT OF OFFICE", "Music", "garden-stage", 21, "ink"),
  event("in-full-colour", "IN FULL COLOUR", "Arts", "garden-stage", 18, "sage"),
  event("a-little-jazz", "A LITTLE JAZZ", "Music", "city-theatre", 24, "rose"),
  event(
    "weekend-league",
    "WEEKEND LEAGUE",
    "Sports",
    "harbor-arena",
    28,
    "sage",
  ),
  event("curtain-call", "CURTAIN CALL", "Theatre", "city-theatre", 32, "rose"),
  event("open-mic", "OPEN MIC", "Comedy", "garden-stage", 35, "ink"),
  event("night-shift", "NIGHT SHIFT", "Music", "harbor-arena", 40, "orange"),
  event("last-summer", "LAST SUMMER", "Music", "garden-stage", -21, "sage"),
];

export function physicalSeats(venue: Venue): Seat[] {
  return venue.sections.flatMap((section) =>
    section.rows.flatMap((row) =>
      Array.from({ length: section.seatsPerRow }, (_, i) => ({
        id: `${venue.id}-${section.id}-${row}-${i + 1}`,
        venueId: venue.id,
        sectionId: section.id,
        row,
        number: i + 1,
      })),
    ),
  );
}
