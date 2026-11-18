import type { CheckInService } from "./contracts";
import { APIError } from "./errors";

// Demo mode keeps tickets in this browser only; there is no door to scan at.
const unavailable = () =>
  Promise.reject(
    new APIError(
      "INVALID_REQUEST",
      "Door check-in runs against the real database. Set NEXT_PUBLIC_DATA_SOURCE=supabase.",
    ),
  );
export const checkInService: CheckInService = {
  scan: unavailable,
  getSummary: unavailable,
};
