import type { AuthService } from "./contracts";
import { APIError } from "./errors";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import type { User } from "@/types/domain";
import { EMAIL_CODE_LENGTH, EMAIL_CODE_REGEX } from "@/constants/auth";

function authError(error: { message: string; status?: number }) {
  if (error.message.toLowerCase().includes("api key")) {
    return new APIError(
      "INVALID_REQUEST",
      "Supabase rejected the API key. Check that the URL and publishable key belong to the same project, then restart the app.",
    );
  }
  return new APIError("INVALID_REQUEST", error.message);
}

async function loadProfile(user: SupabaseUser): Promise<User> {
  const { data, error } = await getSupabaseBrowserClient()
    .from("profiles")
    .select("id, name, role")
    .eq("id", user.id)
    .single();
  if (error)
    throw new APIError(
      "INVALID_REQUEST",
      "Your account profile could not be loaded. Check the profiles table, signup trigger, and access policies.",
    );
  if (!data || !["CUSTOMER", "ORGANIZER", "ADMIN"].includes(data.role)) {
    throw new APIError(
      "INVALID_REQUEST",
      "Your account profile has an invalid role.",
    );
  }
  return {
    id: user.id,
    email: user.email ?? "",
    name: data.name,
    role: data.role,
  };
}

export const authService: AuthService = {
  async getUser() {
    const { data, error } = await getSupabaseBrowserClient().auth.getUser();
    if (error) {
      if (
        error.name === "AuthSessionMissingError" ||
        error.code === "session_not_found" ||
        error.code === "refresh_token_not_found"
      )
        return null;
      throw authError(error);
    }
    return data.user ? loadProfile(data.user) : null;
  },
  async login({ email, password }) {
    const { data, error } =
      await getSupabaseBrowserClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
    if (error) throw authError(error);
    return loadProfile(data.user);
  },
  async register({ name, email, password }) {
    const { data, error } = await getSupabaseBrowserClient().auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { name: name.trim() },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) throw authError(error);
    // Unconfirmed accounts cannot read profiles until they have a session.
    if (!data.session || !data.user) return null;
    return loadProfile(data.user);
  },
  async logout() {
    const { error } = await getSupabaseBrowserClient().auth.signOut();
    if (error) throw authError(error);
  },
  async verifyEmail({ email, token }) {
    if (!EMAIL_CODE_REGEX.test(token)) {
      throw new APIError(
        "INVALID_REQUEST",
        `Enter the ${EMAIL_CODE_LENGTH}-digit code from your email.`,
      );
    }
    const { data, error } = await getSupabaseBrowserClient().auth.verifyOtp({
      email: email.trim(),
      token,
      type: "email",
    });
    if (error) {
      if (
        error.code === "otp_expired" ||
        /token has expired or is invalid/i.test(error.message)
      ) {
        throw new APIError(
          "INVALID_REQUEST",
          "That code is incorrect or has expired. Check it or request a new code.",
        );
      }
      throw authError(error);
    }
    if (!data.user || !data.session) {
      throw new APIError(
        "INVALID_REQUEST",
        "Your email could not be confirmed. Request a new code and try again.",
      );
    }
    return loadProfile(data.user);
  },
  async resendConfirmation(email) {
    const { error } = await getSupabaseBrowserClient().auth.resend({
      type: "signup",
      email: email.trim(),
    });
    if (error) throw authError(error);
  },
  async updateProfile({ name }) {
    const value = name.trim();
    if (value.length < 2 || value.length > 100)
      throw new APIError(
        "INVALID_REQUEST",
        "Enter a name between 2 and 100 characters.",
      );
    const user = await authService.getUser();
    if (!user)
      throw new APIError("INVALID_REQUEST", "Sign in to update your profile.");
    const { data, error } = await getSupabaseBrowserClient()
      .from("profiles")
      .update({ name: value })
      .eq("id", user.id)
      .select("id, name, role")
      .single();
    if (error) throw authError(error);
    return { ...user, name: data.name };
  },
  async recoverPassword(email) {
    const { error } =
      await getSupabaseBrowserClient().auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        },
      );
    if (error) throw authError(error);
  },
  async updatePassword(password) {
    if (password.length < 8)
      throw new APIError("INVALID_REQUEST", "Use at least 8 characters.");
    const { error } = await getSupabaseBrowserClient().auth.updateUser({
      password,
    });
    if (error) throw authError(error);
  },
};
