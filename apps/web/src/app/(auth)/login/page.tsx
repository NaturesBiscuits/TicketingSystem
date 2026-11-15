import { AuthForm } from "@/features/auth/components/auth-form";
import type { UserRole } from "@/types/domain";
export const metadata = { title: "Sign in" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ role?: string }>;
}) {
  const { role } = await searchParams;
  const initialRole: UserRole =
    role === "ORGANIZER" || role === "ADMIN" ? role : "CUSTOMER";
  return <AuthForm mode="login" initialRole={initialRole} />;
}
