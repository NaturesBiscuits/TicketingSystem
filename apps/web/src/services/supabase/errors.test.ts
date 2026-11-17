import { describe, expect, it } from "vitest";
import { toAPIError } from "./errors";

describe("database error mapping", () => {
  it("uses the stable hint code raised by database functions", () => {
    const error = toAPIError({
      code: "P0001",
      hint: "SEAT_UNAVAILABLE",
      message: "One or more seats were just taken.",
    });
    expect(error.code).toBe("SEAT_UNAVAILABLE");
    expect(error.message).toBe("One or more seats were just taken.");
  });
  it("maps the queue and sign-in requirements", () => {
    expect(
      toAPIError({ code: "P0001", hint: "QUEUE_REQUIRED", message: "x" }).code,
    ).toBe("QUEUE_REQUIRED");
    expect(
      toAPIError({ code: "42501", hint: "UNAUTHENTICATED", message: "x" }).code,
    ).toBe("UNAUTHENTICATED");
    expect(toAPIError({ code: "PGRST301", message: "JWT expired" }).code).toBe(
      "UNAUTHENTICATED",
    );
  });
  it("ignores unknown hints and reports permission errors plainly", () => {
    expect(
      toAPIError({ code: "42501", hint: "SOMETHING", message: "denied" }),
    ).toMatchObject({
      code: "INVALID_REQUEST",
      message: "Your account doesn’t have permission to do that.",
    });
  });
  it("treats failures without a database code as network errors", () => {
    expect(toAPIError({ message: "TypeError: Failed to fetch" }).code).toBe(
      "NETWORK_ERROR",
    );
  });
});
