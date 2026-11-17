import { APIError, type APIErrorCode } from "@/services/errors";

// Database functions raise errors whose HINT is a stable application code
// (see ticketing_private.fail). Map those first; never parse message text.
const DATABASE_CODES: readonly APIErrorCode[] = [
  "NOT_FOUND",
  "SEAT_UNAVAILABLE",
  "RESERVATION_EXPIRED",
  "INVALID_REQUEST",
  "UNAUTHENTICATED",
  "QUEUE_REQUIRED",
];

export interface DatabaseError {
  message: string;
  code?: string | null;
  hint?: string | null;
  details?: string | null;
}

export function toAPIError(error: DatabaseError): APIError {
  const hint = error.hint as APIErrorCode | undefined;
  if (hint && DATABASE_CODES.includes(hint))
    return new APIError(hint, error.message);
  switch (error.code) {
    case "42501":
      return new APIError(
        "INVALID_REQUEST",
        "Your account doesn’t have permission to do that.",
      );
    case "PGRST301":
    case "PGRST302":
      return new APIError(
        "UNAUTHENTICATED",
        "Sign in to continue. Your session may have expired.",
      );
    case "PGRST116":
      return new APIError("NOT_FOUND", "We couldn’t find that.");
    case "23505":
      return new APIError(
        "INVALID_REQUEST",
        "That already exists. Refresh and try again.",
      );
    case "23503":
    case "23514":
    case "22P02":
      return new APIError("INVALID_REQUEST", error.message);
  }
  // supabase-js reports fetch failures without a database code.
  if (!error.code)
    return new APIError(
      "NETWORK_ERROR",
      "We couldn’t reach the ticketing service. Check your connection and try again.",
    );
  return new APIError("INVALID_REQUEST", error.message);
}

/** Unwraps a supabase-js result, converting errors to APIError. */
export function unwrap<T>(result: {
  data: T | null;
  error: DatabaseError | null;
}): T {
  if (result.error) throw toAPIError(result.error);
  if (result.data === null)
    throw new APIError("NOT_FOUND", "We couldn’t find that.");
  return result.data;
}
