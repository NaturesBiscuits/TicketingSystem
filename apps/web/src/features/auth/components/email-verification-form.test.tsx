import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createTestWrapper } from "@/test/test-provider";

const mocks = vi.hoisted(() => ({
  verifyEmail: vi.fn(),
  resendConfirmation: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}));
vi.mock("@/services", () => ({
  authService: {
    verifyEmail: mocks.verifyEmail,
    resendConfirmation: mocks.resendConfirmation,
  },
}));

import { EmailVerificationForm } from "./email-verification-form";
import { readEmailConfirmation } from "../email-confirmation";

function pending(secondsAgo: number) {
  window.sessionStorage.setItem(
    "ticketing-email-confirmation",
    JSON.stringify({
      email: "alex@example.com",
      sentAt: Date.now() - secondsAgo * 1000,
    }),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
});

describe("email code verification", () => {
  it("restores the email and expiry across reloads without restarting the clock", () => {
    pending(120);
    const first = render(<EmailVerificationForm />, {
      wrapper: createTestWrapper().wrapper,
    });
    expect(screen.getByLabelText("Email address")).toHaveValue(
      "alex@example.com",
    );
    expect(screen.getByRole("timer")).toHaveTextContent(/^[78]:[0-5]\d$/);
    first.unmount();
    render(<EmailVerificationForm />, { wrapper: createTestWrapper().wrapper });
    expect(screen.getByRole("timer")).toHaveTextContent(/^[78]:[0-5]\d$/);
  });

  it("blocks expired codes and lets the user request another", () => {
    pending(601);
    render(<EmailVerificationForm />, { wrapper: createTestWrapper().wrapper });
    expect(
      screen.getByText("This code has expired. Request a new code below."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Confirm email" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Resend code" })).toBeEnabled();
  });

  it("enforces the resend cooldown and rejects short codes before contacting Supabase", async () => {
    pending(5);
    render(<EmailVerificationForm />, { wrapper: createTestWrapper().wrapper });
    expect(
      screen.getByRole("button", { name: /Resend code in/ }),
    ).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Confirmation code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm email" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("8-digit");
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });

  it("shows server rejection and keeps the user on the verification screen", async () => {
    pending(120);
    mocks.verifyEmail.mockRejectedValue(
      new Error("That code is incorrect or has expired."),
    );
    render(<EmailVerificationForm />, { wrapper: createTestWrapper().wrapper });
    fireEvent.change(screen.getByLabelText("Confirmation code"), {
      target: { value: "12345678" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm email" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "incorrect or has expired",
    );
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("clears pending confirmation and opens the profile only after successful verification", async () => {
    pending(120);
    mocks.verifyEmail.mockResolvedValue({
      id: "user-123",
      name: "Alex",
      email: "alex@example.com",
      role: "CUSTOMER",
    });
    render(<EmailVerificationForm />, { wrapper: createTestWrapper().wrapper });
    fireEvent.change(screen.getByLabelText("Confirmation code"), {
      target: { value: "01234567" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm email" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/profile"));
    expect(mocks.verifyEmail).toHaveBeenCalledWith({
      email: "alex@example.com",
      token: "01234567",
    });
    expect(readEmailConfirmation()).toBeNull();
  });

  it("resends a code, clears the old input, and starts a fresh countdown", async () => {
    pending(601);
    mocks.resendConfirmation.mockResolvedValue(undefined);
    render(<EmailVerificationForm />, { wrapper: createTestWrapper().wrapper });
    fireEvent.change(screen.getByLabelText("Confirmation code"), {
      target: { value: "12345678" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Resend code" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "If this address has an unconfirmed account",
    );
    expect(screen.getByLabelText("Confirmation code")).toHaveValue("");
    expect(screen.getByRole("timer")).toHaveTextContent(/^(10:00|9:59)$/);
    expect(
      screen.getByRole("button", { name: /Resend code in/ }),
    ).toBeDisabled();
    expect(mocks.resendConfirmation).toHaveBeenCalledWith("alex@example.com");
  });
});
