// Keep these values aligned with Supabase's Email OTP settings. The server,
// rather than the browser countdown, decides whether a code is valid.
export const EMAIL_CODE_EXPIRY_SECONDS = 600;
export const EMAIL_CODE_RESEND_SECONDS = 60;
const STORAGE_KEY = "ticketing-email-confirmation";

export interface PendingEmailConfirmation {
  email: string;
  sentAt: number;
}

export function rememberEmailConfirmation(
  email: string,
): PendingEmailConfirmation {
  const pending = { email: email.trim(), sentAt: Date.now() };
  try {
    // Never store the password or verification code.
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
  } catch {
    // Verification still works by entering the email when storage is disabled.
  }
  return pending;
}

export function readEmailConfirmation(): PendingEmailConfirmation | null {
  try {
    const value = JSON.parse(
      window.sessionStorage.getItem(STORAGE_KEY) ?? "null",
    );
    if (
      typeof value?.email === "string" &&
      typeof value?.sentAt === "number" &&
      Number.isFinite(value.sentAt) &&
      value.sentAt > 0
    )
      return { email: value.email, sentAt: value.sentAt };
  } catch {
    // Ignore missing, malformed, or unavailable browser storage.
  }
  return null;
}

export function clearEmailConfirmation() {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Browser storage is optional.
  }
}
