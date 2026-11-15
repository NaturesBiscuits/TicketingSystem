"use client";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { authService } from "@/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { InlineError } from "@/components/shared/states";
import { routes } from "@/constants/routes";
const schema = z.object({ email: z.email("Enter a valid email address.") });
export function RecoveryForm() {
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: "" },
  });
  const mutation = useMutation({
    mutationFn: ({ email }: z.infer<typeof schema>) =>
      authService.recoverPassword(email),
  });
  return (
    <div className="container page" style={{ maxWidth: 540 }}>
      <h1>BACK IN A BEAT.</h1>
      <p className="lede">Password recovery preview</p>
      {mutation.isSuccess ? (
        <p role="status" className="feedback feedback-success">
          Recovery request simulated. No email has been sent. A real recovery
          link will be supported when authentication is connected.
        </p>
      ) : (
        <form
          className="form-stack"
          noValidate
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        >
          <FormField
            id="email"
            label="Email address"
            error={form.formState.errors.email?.message}
          >
            <Input
              id="email"
              type="email"
              autoComplete="email"
              aria-invalid={!!form.formState.errors.email}
              aria-describedby="email-error"
              {...form.register("email")}
            />
          </FormField>
          <InlineError error={mutation.error} />
          <Button disabled={mutation.isPending} type="submit">
            {mutation.isPending ? "Submitting…" : "Simulate recovery request"}
          </Button>
        </form>
      )}
      <Link className="text-link" href={routes.login} style={{ marginTop: 24 }}>
        Back to sign in
      </Link>
    </div>
  );
}
