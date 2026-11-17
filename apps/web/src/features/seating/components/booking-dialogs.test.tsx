import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { JoinQueueDialog, SignInToReserveDialog } from "./booking-dialogs";

describe("booking pop-ups", () => {
  it("asks a signed-out fan to sign in, returning to the seats", () => {
    render(
      <SignInToReserveDialog
        open
        onOpenChange={() => {}}
        eventId="after-hours"
      />,
    );
    expect(
      screen.getByRole("dialog", { name: "SIGN IN TO RESERVE SEATS." }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sign in/ })).toHaveAttribute(
      "href",
      "/login?next=%2Fevents%2Fafter-hours%23seats",
    );
  });
  it("explains the lobby before joining, and can be dismissed", () => {
    const onOpenChange = vi.fn();
    render(
      <JoinQueueDialog
        open
        onOpenChange={onOpenChange}
        eventId="after-hours"
        eventTitle="AFTER HOURS"
        capacity={2}
        windowMinutes={10}
        signedIn
      />,
    );
    expect(
      screen.getByRole("dialog", { name: "HERE’S HOW THE LOBBY WORKS." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("2 fans shop at a time, for up to 10 minutes each."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Join the queue/ }),
    ).toHaveAttribute("href", "/events/after-hours/queue");
    fireEvent.click(screen.getByRole("button", { name: "Not yet" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
  it("sends a signed-out fan through sign-in before the queue", () => {
    render(
      <JoinQueueDialog
        open
        onOpenChange={() => {}}
        eventId="after-hours"
        eventTitle="AFTER HOURS"
        capacity={1}
        windowMinutes={1}
        signedIn={false}
      />,
    );
    expect(
      screen.getByText("1 fan shops at a time, for up to 1 minute each."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Sign in to join the queue/ }),
    ).toHaveAttribute("href", "/login?next=%2Fevents%2Fafter-hours%2Fqueue");
  });
});
