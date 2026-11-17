import { AuthForm } from "@/features/auth/components/auth-form";
import { safeNext } from "@/constants/routes";
export const metadata = { title: "Sign in" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  return (
    <AuthForm
      mode="login"
      linkError={error === "auth_link"}
      next={safeNext(next)}
    />
  );
}
