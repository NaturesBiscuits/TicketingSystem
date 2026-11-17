import { z } from "zod";
import { pricePattern } from "@/lib/currency";
const price = z
  .string()
  .regex(pricePattern, "Enter a price with up to 2 decimal places.");
export const eventSchema = z.object({
  title: z.string().trim().min(3, "Enter at least 3 characters.").max(100),
  subtitle: z.string().trim().min(3, "Add a short subtitle.").max(120),
  description: z.string().trim().min(20, "Add at least 20 characters."),
  category: z.enum(["Music", "Sports", "Theatre", "Comedy", "Arts"]),
  startsAt: z
    .string()
    .refine(
      (value) =>
        Number.isFinite(Date.parse(`${value}:00+08:00`)) &&
        Date.parse(`${value}:00+08:00`) > Date.now(),
      "Choose a future date and time.",
    ),
  venueId: z.string().min(1, "Choose a venue."),
  status: z.enum(["PUBLISHED", "DRAFT"]),
  poster: z.enum(["orange", "ink", "sage", "rose"]),
  featured: z.boolean(),
  prices: z.record(z.string(), price),
  waitingRoomEnabled: z.boolean(),
  waitingRoomCapacity: z.number().int().min(1).max(10000),
  waitingRoomWindowMinutes: z.number().int().min(1).max(60),
});
export type EventFormValues = z.infer<typeof eventSchema>;
export const venueSchema = z.object({
  name: z.string().trim().min(3, "Enter at least 3 characters."),
  city: z.string().trim().min(2, "Enter a city."),
  address: z.string().trim().min(5, "Enter a full address."),
  description: z.string().trim().min(10, "Add a short description."),
  sections: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().trim().min(1, "Name this section."),
        rows: z
          .string()
          .regex(
            /^[A-Z](,[A-Z])*$/,
            "Use comma-separated capital letters, e.g. A,B,C.",
          )
          .refine((value) => {
            const rows = value.split(",");
            return rows.length <= 10 && new Set(rows).size === rows.length;
          }, "Use up to 10 unique rows."),
        seatsPerRow: z.number().int().min(1).max(16),
        price,
      }),
    )
    .min(1, "Add a section.")
    .max(5),
});
export type VenueFormValues = z.infer<typeof venueSchema>;
