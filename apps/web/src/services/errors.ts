export type APIErrorCode =
  | "NOT_FOUND"
  | "SEAT_UNAVAILABLE"
  | "RESERVATION_EXPIRED"
  | "NETWORK_ERROR"
  | "INVALID_REQUEST"
  | "DUPLICATE_CONFIRMATION"
  | "STORAGE_ERROR"
  | "UNAUTHENTICATED"
  | "QUEUE_REQUIRED"
  | "PAYMENT_DECLINED"
  | "PAYMENT_UNCONFIRMED";
export class APIError extends Error {
  constructor(
    public code: APIErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "APIError";
  }
}
export const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
/** True when the request failed only because nobody is signed in. */
export const isSignedOut = (error: unknown) =>
  error instanceof APIError && error.code === "UNAUTHENTICATED";
