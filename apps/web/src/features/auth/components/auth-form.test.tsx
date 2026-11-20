import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createTestWrapper } from "@/test/test-provider";

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/services", () => ({
  authService: { login: mocks.login, register: mocks.register },
}));

import { AuthForm } from "./auth-form";
import { demoAccount } from "../demo-account";

beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
});

function fillForm(mode: "login" | "register") {
  if (mode === "register")
    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Alex Reyes" },
    });
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "alex@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: {
      value: mode === "register" ? "Secret-password1!" : "secret-password",
    },
  });
  fireEvent.click(
    screen.getByRole("button", {
      name: mode === "login" ? "Sign in" : "Create account",
    }),
  );
}

describe("real auth forms", () => {
  it.each([
    "weak",
    "lowercase1!",
    "UPPERCASE1!",
    "NoNumbers!",
    "NoSymbols123",
    "Whitespace1 ",
  ])(
    "rejects a sign-up password missing a requirement: %s",
    async (password) => {
      render(<AuthForm mode="register" />, {
        wrapper: createTestWrapper().wrapper,
      });
      fireEvent.change(screen.getByLabelText("Full name"), {
        target: { value: "Alex Reyes" },
      });
      fireEvent.change(screen.getByLabelText("Email address"), {
        target: { value: "alex@example.com" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: password },
      });
      fireEvent.click(screen.getByRole("button", { name: "Create account" }));
      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(mocks.register).not.toHaveBeenCalled();
    },
  );
  it("signs in with any non-empty password and leaves strength rules to sign-up", async () => {
    mocks.login.mockResolvedValue({
      id: "u1",
      name: "Alex Reyes",
      email: "alex@example.com",
      role: "CUSTOMER",
    });
    render(<AuthForm mode="login" />, { wrapper: createTestWrapper().wrapper });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "alex@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "short" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() =>
      expect(mocks.login).toHaveBeenCalledWith(
        expect.objectContaining({ password: "short" }),
      ),
    );
    expect(screen.queryByText("Use at least 8 characters.")).toBeNull();
  });
  it("asks for a password when signing in with an empty one", async () => {
    render(<AuthForm mode="login" />, { wrapper: createTestWrapper().wrapper });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "alex@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter your password.")).toBeInTheDocument();
    expect(mocks.login).not.toHaveBeenCalled();
  });
  it("opens code verification without signing in or storing the password", async () => {
    mocks.register.mockResolvedValue(null);
    render(<AuthForm mode="register" />, {
      wrapper: createTestWrapper().wrapper,
    });
    fillForm("register");
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith("/verify-email"),
    );
    const pending = window.sessionStorage.getItem(
      "ticketing-email-confirmation",
    )!;
    expect(JSON.parse(pending)).toEqual({
      email: "alex@example.com",
      sentAt: expect.any(Number),
    });
    expect(pending).not.toContain("Secret-password1!");
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("removes demo roles and opens the profile after a successful login", async () => {
    mocks.login.mockResolvedValue({
      id: "user-123",
      name: "Alex",
      email: "alex@example.com",
      role: "CUSTOMER",
    });
    render(<AuthForm mode="login" />, { wrapper: createTestWrapper().wrapper });
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    fillForm("login");
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/profile"));
    expect(mocks.login.mock.calls[0][0]).not.toHaveProperty("role");
  });

  it("keeps login failures visible and never navigates", async () => {
    mocks.login.mockRejectedValue(new Error("Invalid login credentials"));
    render(<AuthForm mode="login" />, { wrapper: createTestWrapper().wrapper });
    fillForm("login");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid login credentials",
    );
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

describe("sample account notice", () => {
  it("shows the sample login and fills the form on request", async () => {
    mocks.login.mockResolvedValue({
      id: "guest",
      name: "Guest Reviewer",
      email: demoAccount.email,
      role: "CUSTOMER",
    });
    render(<AuthForm mode="login" />, { wrapper: createTestWrapper().wrapper });
    expect(screen.getByText(demoAccount.email)).toBeInTheDocument();
    expect(screen.getByText(demoAccount.password)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Fill in the sample account" }),
    );
    expect(screen.getByLabelText("Email address")).toHaveValue(
      demoAccount.email,
    );
    expect(screen.getByLabelText("Password")).toHaveValue(demoAccount.password);
    expect(mocks.login).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() =>
      expect(mocks.login).toHaveBeenCalledWith(
        expect.objectContaining(demoAccount),
      ),
    );
  });

  it("never appears on the sign-up form", () => {
    render(<AuthForm mode="register" />, {
      wrapper: createTestWrapper().wrapper,
    });
    expect(screen.queryByText("Just looking around?")).toBeNull();
  });
});
