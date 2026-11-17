# Ticketing authentication emails

These HTML templates use the site's orange `#F54927`, pink `#FFF2F2`, warm white, dark text, and typography with email-safe fallbacks. They use inline styles and presentation tables, with no scripts, remote images, or external fonts. Previewing them in a browser is useful for layout; check your actual mail clients after saving them in Supabase.

## Apply to your hosted Supabase project

1. In **Authentication → Sign In / Providers → Email**, enable **Confirm email**. Set **Email OTP length** to **8** and **Email OTP expiration** to **600 seconds**. The frontend expects eight digits, with a shared definition in `apps/web/src/constants/auth.ts`. The email template displays the full `{{ .Token }}` automatically.
2. Keep the email resend interval at **60 seconds** (or align `EMAIL_CODE_RESEND_SECONDS` in `apps/web/src/features/auth/email-confirmation.ts` with your server configuration). Supabase enforces request and verification rate limits; the UI cooldown is only a convenience.
3. In **Authentication → Email → Templates** (sometimes labeled **Email Templates**), open **Confirm signup**:
   - Subject: **Your Ticketing confirmation code**
   - Paste the entire contents of [confirm-signup.html](./confirm-signup.html) into the HTML body and save.
4. Open **Reset Password**:
   - Subject: **Reset your Ticketing password**
   - Paste [reset-password.html](./reset-password.html) into the HTML body and save.
5. Set **Site URL** to `http://127.0.0.1:3000` for local testing, or your production origin when deployed. Keep the callback redirect URLs listed in the root README for password recovery and older email links.

These settings apply to Supabase Auth, not the SQL Editor. No new database table is needed. Saving files in this repository does **not** upload the templates or change the hosted project's configuration.

The Email OTP expiration setting also controls password reset and other email confirmation links. With 600 seconds configured, the recovery link in the reset template also expires in 10 minutes. If you change that setting, update both email copies and `EMAIL_CODE_EXPIRY_SECONDS` in the frontend.

Registration continues to use email/password signup. Supabase sends its own `{{ .Token }}`; the frontend verifies it with `verifyOtp({ email, token, type: "email" })`. The confirmation email's button opens `/verify-email` without consuming the code. Resending uses `auth.resend({ type: "signup", email })`. Codes, passwords, and tokens are never written to the pending-confirmation browser record.

Use custom SMTP for delivery to real users. Test the signup, resend, wrong/expired code, successful confirmation, login, and password reset with a mailbox you control after applying these dashboard settings.

References: [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates), [OTP length and expiry](https://supabase.com/docs/guides/local-development/cli/config#auth.email.otp_length), [OTP expiry scope](https://supabase.com/docs/guides/auth/auth-email-passwordless#enabling-email-otp).
