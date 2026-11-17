import { EmailVerificationForm } from "@/features/auth/components/email-verification-form";

export const metadata = { title: "Confirm your email" };

export default function Page() {
  return <EmailVerificationForm />;
}
