import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: {
    getUser: vi.fn(),
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
    verifyOtp: vi.fn(),
    resend: vi.fn(),
  },
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  update: vi.fn(),
  single: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => ({ auth: mocks.auth, from: mocks.from }),
}));

import { authService } from "./auth.service";

const identity = { id: "user-123", email: "customer@example.com" };
const profile = { id: identity.id, name: "Alex Reyes", role: "CUSTOMER" };

beforeEach(() => {
  vi.resetAllMocks();
  const query = {
    select: mocks.select,
    eq: mocks.eq,
    update: mocks.update,
    single: mocks.single,
  };
  mocks.from.mockReturnValue(query);
  mocks.select.mockReturnValue(query);
  mocks.eq.mockReturnValue(query);
  mocks.update.mockReturnValue(query);
  mocks.single.mockResolvedValue({ data: profile, error: null });
  mocks.auth.getUser.mockResolvedValue({
    data: { user: identity },
    error: null,
  });
});

describe("Supabase authentication", () => {
  it("verifies the full email code with Supabase before reading the profile", async () => {
    mocks.auth.verifyOtp.mockResolvedValue({
      data: { user: identity, session: { access_token: "test-only" } },
      error: null,
    });
    await expect(
      authService.verifyEmail({
        email: " customer@example.com ",
        token: "01234567",
      }),
    ).resolves.toEqual({ ...profile, email: identity.email });
    expect(mocks.auth.verifyOtp).toHaveBeenCalledWith({
      email: identity.email,
      token: "01234567",
      type: "email",
    });
  });

  it("rejects short, long, and malformed codes without sending a verification request", async () => {
    for (const token of [
      "1234",
      "123456",
      "1234567",
      "123456789",
      "1234567x",
    ]) {
      await expect(
        authService.verifyEmail({ email: identity.email, token }),
      ).rejects.toThrow("8-digit");
    }
    expect(mocks.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("lets Supabase reject expired or reused codes without loading a profile", async () => {
    mocks.auth.verifyOtp.mockResolvedValue({
      data: { user: null, session: null },
      error: {
        code: "otp_expired",
        message: "Token has expired or is invalid",
      },
    });
    await expect(
      authService.verifyEmail({ email: identity.email, token: "12345678" }),
    ).rejects.toThrow("incorrect or has expired");
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("resends signup codes and preserves server rate-limit failures", async () => {
    mocks.auth.resend
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({
        error: {
          message:
            "For security purposes, you can only request this after 60 seconds",
          status: 429,
        },
      });
    await authService.resendConfirmation(" customer@example.com ");
    expect(mocks.auth.resend).toHaveBeenCalledWith({
      email: identity.email,
      type: "signup",
    });
    await expect(
      authService.resendConfirmation(identity.email),
    ).rejects.toThrow("60 seconds");
  });

  it("treats a missing session as signed out without reading profiles", async () => {
    mocks.auth.getUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthSessionMissingError" },
    });
    await expect(authService.getUser()).resolves.toBeNull();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("loads the role from the profile, ignoring caller-supplied role and metadata", async () => {
    mocks.auth.signInWithPassword.mockResolvedValue({
      data: { user: { ...identity, user_metadata: { role: "ADMIN" } } },
      error: null,
    });
    const input = {
      email: " customer@example.com ",
      password: "secret-password",
      role: "ADMIN",
    };
    await expect(authService.login(input)).resolves.toEqual({
      ...profile,
      email: identity.email,
    });
    expect(mocks.auth.signInWithPassword).toHaveBeenCalledWith({
      email: identity.email,
      password: input.password,
    });
    expect(mocks.eq).toHaveBeenCalledWith("id", identity.id);
  });

  it("does not turn invalid credentials into a signed-in demo user", async () => {
    mocks.auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { message: "Invalid login credentials", status: 400 },
    });
    await expect(
      authService.login({ email: identity.email, password: "wrong-password" }),
    ).rejects.toThrow("Invalid login credentials");
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("returns confirmation-required without trying an unauthenticated profile read", async () => {
    mocks.auth.signUp.mockResolvedValue({
      data: { user: identity, session: null },
      error: null,
    });
    await expect(
      authService.register({
        name: " Alex Reyes ",
        email: identity.email,
        password: "secret-password",
      }),
    ).resolves.toBeNull();
    expect(mocks.auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: {
          data: { name: "Alex Reyes" },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      }),
    );
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("loads the profile immediately when confirmation is disabled", async () => {
    mocks.auth.signUp.mockResolvedValue({
      data: { user: identity, session: { access_token: "test-only" } },
      error: null,
    });
    await expect(
      authService.register({
        name: profile.name,
        email: identity.email,
        password: "secret-password",
      }),
    ).resolves.toEqual({ ...profile, email: identity.email });
  });

  it("fails closed when the profile is missing or has an unexpected role", async () => {
    mocks.single.mockResolvedValueOnce({
      data: null,
      error: { message: "No rows" },
    });
    await expect(authService.getUser()).rejects.toThrow(
      "profile could not be loaded",
    );
    mocks.single.mockResolvedValueOnce({
      data: { ...profile, role: "UNKNOWN" },
      error: null,
    });
    await expect(authService.getUser()).rejects.toThrow("invalid role");
  });

  it("updates only the authenticated user's name", async () => {
    mocks.single
      .mockResolvedValueOnce({ data: profile, error: null })
      .mockResolvedValueOnce({
        data: { ...profile, name: "New Name" },
        error: null,
      });
    await expect(
      authService.updateProfile({ name: " New Name " }),
    ).resolves.toEqual({ ...profile, email: identity.email, name: "New Name" });
    expect(mocks.update).toHaveBeenCalledWith({ name: "New Name" });
    expect(mocks.eq).toHaveBeenLastCalledWith("id", identity.id);
  });

  it("surfaces invalid API keys without pretending to sign in", async () => {
    mocks.auth.getUser.mockResolvedValue({
      data: { user: null },
      error: { message: "Invalid API key", status: 401 },
    });
    await expect(authService.getUser()).rejects.toThrow("same project");
  });

  it("sends reset links to the callback and updates passwords through Auth", async () => {
    mocks.auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    mocks.auth.updateUser.mockResolvedValue({ error: null });
    await authService.recoverPassword(identity.email);
    expect(mocks.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      identity.email,
      {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      },
    );
    await authService.updatePassword("new-secret-password");
    expect(mocks.auth.updateUser).toHaveBeenCalledWith({
      password: "new-secret-password",
    });
    await expect(authService.updatePassword("short")).rejects.toThrow(
      "8 characters",
    );
  });

  it("reports logout errors rather than showing a false signed-out state", async () => {
    mocks.auth.signOut
      .mockResolvedValueOnce({ error: { message: "Network unavailable" } })
      .mockResolvedValueOnce({ error: null });
    await expect(authService.logout()).rejects.toThrow("Network unavailable");
    await expect(authService.logout()).resolves.toBeUndefined();
  });
});
