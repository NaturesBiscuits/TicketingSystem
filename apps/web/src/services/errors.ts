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
