import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { ReservationTimer } from "./reservation-timer";
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());
describe("reservation countdown", () => {
  it("uses the returned deadline and does not reset after remount", () => {
    const expiresAt = new Date(Date.now() + 600000).toISOString();
    const first = render(<ReservationTimer expiresAt={expiresAt} />);
    expect(screen.getByRole("timer")).toHaveTextContent("10:00");
    act(() => vi.advanceTimersByTime(65000));
    expect(screen.getByRole("timer")).toHaveTextContent("08:55");
    first.unmount();
    render(<ReservationTimer expiresAt={expiresAt} />);
    expect(screen.getByRole("timer")).toHaveTextContent("08:55");
  });
  it("stops at zero and announces expiration once", () => {
    const expired = vi.fn();
    render(
      <ReservationTimer
        expiresAt={new Date(Date.now() + 1000).toISOString()}
        onExpire={expired}
      />,
    );
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByRole("timer")).toHaveTextContent("00:00");
    expect(
      screen.getByText("Your reservation has expired"),
    ).toBeInTheDocument();
    expect(expired).toHaveBeenCalledTimes(1);
  });
});
