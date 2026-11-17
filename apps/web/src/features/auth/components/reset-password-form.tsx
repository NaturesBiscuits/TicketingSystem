"use client";

import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { authService } from "@/services";
import { useUser } from "@/hooks/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import {
  EmptyState,
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import { routes } from "@/constants/routes";

const schema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters."),
    confirmation: z.string(),
  })
  .refine((values) => values.password === values.confirmation, {
    path: ["confirmation"],
    message: "Passwords must match.",
  });

export function ResetPasswordForm() {
  const user = useUser();
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { password: "", confirmation: "" },
  });
  const mutation = useMutation({
    mutationFn: ({ password }: z.infer<typeof schema>) =>
      authService.updatePassword(password),
    onSuccess: () => form.reset(),
  });

  return (
    <div className="container page" style={{ maxWidth: 540 }}>
      <h1>A FRESH START.</h1>
      <p className="lede">Choose a new password</p>
      {user.isPending ? (
        <PageSkeleton cards={1} />
      ) : user.isError ? (
        <ErrorState error={user.error} retry={() => void user.refetch()} />
      ) : !user.data ? (
        <EmptyState
          title="Request a new reset link"
          description="Open the link in your password reset email to continue. Your previous link may have expired."
          href={routes.recovery}
          action="Request reset link"
        />
      ) : mutation.isSuccess ? (
        <p role="status" className="feedback feedback-success">
          Your password has been updated.{" "}
          <Link href={routes.profile}>Continue to your profile</Link>.
        </p>
      ) : (
        <form
          className="form-stack"
          noValidate
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        >
          <FormField
            id="new-password"
            label="New password"
            error={form.formState.errors.password?.message}
          >
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              {...form.register("password")}
              aria-invalid={!!form.formState.errors.password}
              aria-describedby="new-password-error"
            />
          </FormField>
          <FormField
            id="confirm-password"
            label="Confirm password"
            error={form.formState.errors.confirmation?.message}
          >
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              {...form.register("confirmation")}
              aria-invalid={!!form.formState.errors.confirmation}
              aria-describedby="confirm-password-error"
            />
          </FormField>
          <InlineError error={mutation.error} />
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? "Saving…" : "Update password"}
          </Button>
        </form>
      )}
    </div>
  );
}
