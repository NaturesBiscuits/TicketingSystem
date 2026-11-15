"use client";
import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { authService } from "@/services";
import { keys, useUser } from "@/hooks/queries";
import { useBookingStore } from "@/stores/booking.store";
import { PageHeading } from "@/components/shared/page-heading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { FormField } from "@/components/shared/form-field";
import {
  EmptyState,
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import { routes } from "@/constants/routes";
const schema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters."),
});
export function ProfilePage() {
  const user = useUser(),
    client = useQueryClient(),
    router = useRouter();
  const clear = useBookingStore((s) => s.clear);
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: "" },
  });
  useEffect(() => {
    if (user.data) form.reset({ name: user.data.name });
  }, [user.data, form]);
  const update = useMutation({
    mutationFn: authService.updateProfile,
    onSuccess: (value) => {
      client.setQueryData(keys.user, value);
    },
  });
  const logout = useMutation({
    mutationFn: authService.logout,
    onSuccess: () => {
      clear();
      client.clear();
      client.setQueryData(keys.user, null);
      router.replace(routes.home);
    },
  });
  if (user.isPending)
    return (
      <div className="container page">
        <PageSkeleton cards={1} />
      </div>
    );
  if (user.isError)
    return (
      <div className="container page">
        <ErrorState error={user.error} retry={() => void user.refetch()} />
      </div>
    );
  if (!user.data)
    return (
      <div className="container page">
        <EmptyState
          title="Make yourself at home."
          description="Sign in with a demo account to view your profile."
          href={routes.login}
          action="Sign in"
        />
      </div>
    );
  return (
    <div className="container page">
      <PageHeading eyebrow="A LITTLE ABOUT YOU." title="YOUR PROFILE." />
      <div className="profile-layout">
        <form
          className="form-stack"
          onSubmit={form.handleSubmit((values) => update.mutate(values))}
        >
          <Badge>{user.data.role}</Badge>
          <FormField
            id="profile-name"
            label="Full name"
            error={form.formState.errors.name?.message}
          >
            <Input
              id="profile-name"
              autoComplete="name"
              {...form.register("name")}
              aria-invalid={!!form.formState.errors.name}
              aria-describedby="profile-name-error"
            />
          </FormField>
          <FormField
            id="profile-email"
            label="Email address"
            hint="Email changes will be available with the authentication provider."
          >
            <Input
              id="profile-email"
              type="email"
              value={user.data.email}
              readOnly
            />
          </FormField>
          <InlineError error={update.error} />
          {update.isSuccess && <p role="status">Profile saved.</p>}
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? "Saving…" : "Save changes"}
          </Button>
        </form>
        <div className="profile-actions">
          <Link className="text-link" href={routes.tickets}>
            My tickets
          </Link>
          <Link className="text-link" href={routes.orders}>
            Order history
          </Link>
          {user.data.role !== "CUSTOMER" && (
            <Link className="text-link" href={routes.dashboard}>
              Organizer dashboard
            </Link>
          )}
          <Button
            variant="outline"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            {logout.isPending ? "Signing out…" : "Sign out"}
          </Button>
          <InlineError error={logout.error} />
          <p className="fine-print">
            This profile belongs to a local demo identity. No authentication
            provider is connected.
          </p>
        </div>
      </div>
    </div>
  );
}
