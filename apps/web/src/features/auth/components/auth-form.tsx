"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Ticket } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { authService } from "@/services";
import { keys } from "@/hooks/queries";
import { useExclusiveAction } from "@/hooks/use-exclusive-action";
import { useBookingStore } from "@/stores/booking.store";
import { routes } from "@/constants/routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { InlineError } from "@/components/shared/states";
import { rememberEmailConfirmation } from "../email-confirmation";
import { demoAccount } from "../demo-account";
import { DemoAccountNotice } from "./demo-account-notice";

export function AuthForm({
  mode,
  linkError = false,
  next,
}: {
  mode: "login" | "register";
  linkError?: boolean;
  /** Same-site path to return to after signing in (already validated). */
  next?: string;
}) {
  const router = useRouter(),
    client = useQueryClient(),
    exclusive = useExclusiveAction();
  const clearSelection = useBookingStore((s) => s.clear);
  const schema = z
    .object({
      name: z.string(),
      email: z.email("Enter a valid email address."),
      // Sign-in only needs a password; Supabase decides if it is correct. The
      // strength rules apply to new passwords (sign-up) only.
      password: z.string().min(1, "Enter your password."),
    })
    .superRefine((values, context) => {
      if (mode === "register" && values.password.length < 8)
        context.addIssue({
          code: "custom",
          path: ["password"],
          message: "Use at least 8 characters.",
        });
      else if (
        mode === "register" &&
        !/(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9\s])/.test(
          values.password,
        )
      )
        context.addIssue({
          code: "custom",
          path: ["password"],
          message:
            "Include uppercase and lowercase letters, a number, and a special character.",
        });
      if (mode === "register" && values.name.trim().length < 2)
        context.addIssue({
          code: "custom",
          path: ["name"],
          message: "Enter your full name.",
        });
      if (mode === "register" && values.name.trim().length > 100)
        context.addIssue({
          code: "custom",
          path: ["name"],
          message: "Use at most 100 characters.",
        });
    });
  type Values = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    resetField,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", password: "" },
  });
  const mutation = useMutation({
    mutationFn: (values: Values) =>
      mode === "login"
        ? authService.login(values)
        : authService.register(values),
    onSuccess: (user, values) => {
      if (!user) {
        rememberEmailConfirmation(values.email);
        resetField("password");
        router.push(routes.verifyEmail);
        return;
      }
      clearSelection();
      client.clear();
      client.setQueryData(keys.user, user);
      router.push(
        next ?? (user.role === "CUSTOMER" ? routes.profile : routes.dashboard),
      );
      router.refresh();
    },
  });
  const fillDemoAccount = () => {
    const options = { shouldDirty: true, shouldValidate: true };
    setValue("email", demoAccount.email, options);
    setValue("password", demoAccount.password, options);
  };
  const submit = handleSubmit((values) =>
    exclusive(() => mutation.mutateAsync(values).catch(() => undefined)),
  );
  return (
    <div className="auth-shell">
      <div className="auth-intro">
        <Ticket size={42} strokeWidth={1.2} />
        <div>
          <p className="eyebrow">YOUR NEXT MOMENT IS OUT THERE.</p>
          <h1>
            GOOD NIGHTS.
            <br />
            GREAT STORIES.
            <br />
            YOU, THERE.
          </h1>
          <p>
            Keep your tickets close and your plans a little more interesting.
          </p>
        </div>
        <p className="fine-print" style={{ color: "inherit" }}>
          LIVE A LITTLE. BE THERE.
        </p>
      </div>
      <div className="auth-form-wrap">
        {mode === "login" && (
          <DemoAccountNotice account={demoAccount} onUse={fillDemoAccount} />
        )}
        {mode === "login" && (
          <Link href={routes.register} className="auth-signup-callout">
            <span>
              New here? <strong>Create an account</strong>
            </span>
            <ArrowUpRight size={20} aria-hidden="true" />
          </Link>
        )}
        <h2>{mode === "login" ? "WELCOME BACK." : "COME ON IN."}</h2>
        <p>
          {mode === "login"
            ? "Sign in to get back to your plans."
            : "A few details and you’re ready for what’s next."}
        </p>
        {linkError && (
          <p role="alert" className="feedback feedback-error">
            This confirmation or reset link is invalid or expired. Request a new
            link, or sign in if your email is already confirmed.
          </p>
        )}
        <form className="form-stack" noValidate onSubmit={submit}>
          {mode === "register" && (
            <FormField id="name" label="Full name" error={errors.name?.message}>
              <Input
                id="name"
                autoComplete="name"
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? "name-error" : undefined}
                {...register("name")}
              />
            </FormField>
          )}
          <FormField
            id="email"
            label="Email address"
            error={errors.email?.message}
          >
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? "email-error" : undefined}
              {...register("email")}
            />
          </FormField>
          <FormField
            id="password"
            label="Password"
            error={errors.password?.message}
            hint={
              mode === "register"
                ? "Use at least 8 characters, including uppercase and lowercase letters, a number, and a special character (e.g. !, @, #)."
                : undefined
            }
          >
            <Input
              id="password"
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              placeholder={
                mode === "register"
                  ? "Create a strong password"
                  : "Enter your password"
              }
              aria-invalid={!!errors.password}
              aria-describedby={
                [
                  mode === "register" ? "password-hint" : "",
                  errors.password ? "password-error" : "",
                ]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              {...register("password")}
            />
          </FormField>
          <InlineError error={mutation.error} />
          <Button type="submit" disabled={isSubmitting || mutation.isPending}>
            {mutation.isPending
              ? "One moment…"
              : mode === "login"
                ? "Sign in"
                : "Create account"}
            <ArrowUpRight size={18} />
          </Button>
        </form>
        <div className="form-links">
          <Link href={routes.verifyEmail}>
            Already have a confirmation code?
          </Link>
          {mode === "login" ? (
            <Link href={routes.recovery}>Forgot your password?</Link>
          ) : (
            <span>
              Already have an account? <Link href={routes.login}>Sign in</Link>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
