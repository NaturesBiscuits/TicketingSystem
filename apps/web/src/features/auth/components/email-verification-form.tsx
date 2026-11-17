"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, MailCheck } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { authService } from "@/services";
import { keys } from "@/hooks/queries";
import { routes } from "@/constants/routes";
import {
  EMAIL_CODE_LENGTH,
  EMAIL_CODE_PATTERN,
  EMAIL_CODE_REGEX,
} from "@/constants/auth";
import { useBookingStore } from "@/stores/booking.store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { InlineError } from "@/components/shared/states";
import {
  clearEmailConfirmation,
  EMAIL_CODE_EXPIRY_SECONDS,
  EMAIL_CODE_RESEND_SECONDS,
  readEmailConfirmation,
  rememberEmailConfirmation,
  type PendingEmailConfirmation,
} from "../email-confirmation";

const schema = z.object({
  email: z.email("Enter the email address you registered with."),
  token: z
    .string()
    .regex(
      EMAIL_CODE_REGEX,
      `Enter the ${EMAIL_CODE_LENGTH}-digit code from your email.`,
    ),
});
type Values = z.infer<typeof schema>;

export function EmailVerificationForm() {
  const router = useRouter();
  const client = useQueryClient();
  const [pending, setPending] = useState<PendingEmailConfirmation | null>(null);
  const [now, setNow] = useState(0);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", token: "" },
  });
  const { setValue, watch } = form;
  const email = watch("email");

  useEffect(() => {
    const saved = readEmailConfirmation();
    if (saved) {
      setPending(saved);
      setValue("email", saved.email);
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [setValue]);

  const matchesPending =
    pending?.email.toLowerCase() === email.trim().toLowerCase();
  const secondsLeft =
    pending && matchesPending
      ? Math.max(
          0,
          Math.ceil(
            (pending.sentAt + EMAIL_CODE_EXPIRY_SECONDS * 1000 - now) / 1000,
          ),
        )
      : null;
  // Keep the resend cooldown even when the address is edited. Supabase also
  // enforces its own rate limits, including across tabs and devices.
  const resendWait = pending
    ? Math.max(
        0,
        Math.ceil(
          (pending.sentAt + EMAIL_CODE_RESEND_SECONDS * 1000 - now) / 1000,
        ),
      )
    : 0;

  const verify = useMutation({
    mutationFn: (values: Values) => authService.verifyEmail(values),
    onSuccess: (user) => {
      clearEmailConfirmation();
      useBookingStore.getState().clear();
      client.clear();
      client.setQueryData(keys.user, user);
      router.replace(
        user.role === "CUSTOMER" ? routes.profile : routes.dashboard,
      );
      router.refresh();
    },
  });
  const resend = useMutation({
    mutationFn: (address: string) => authService.resendConfirmation(address),
    onSuccess: (_result, address) => {
      setPending(rememberEmailConfirmation(address));
      setNow(Date.now());
      setValue("token", "");
      form.clearErrors("token");
      verify.reset();
    },
  });
  const busy = verify.isPending || resend.isPending;

  return (
    <div className="auth-shell">
      <div className="auth-intro">
        <MailCheck size={42} strokeWidth={1.2} />
        <div>
          <p className="eyebrow">ONE LAST THING. THEN YOU’RE IN.</p>
          <h1>
            CHECK YOUR
            <br />
            INBOX.
            <br />
            BE THERE.
          </h1>
          <p>
            Your next great night is waiting. Confirm your email to make
            yourself at home.
          </p>
        </div>
        <p className="fine-print" style={{ color: "inherit" }}>
          LIVE A LITTLE. BE THERE.
        </p>
      </div>
      <div className="auth-form-wrap">
        <p className="eyebrow">YOUR ACCOUNT. ALMOST READY.</p>
        <h2>CHECK YOUR EMAIL.</h2>
        <p>
          Enter the {EMAIL_CODE_LENGTH}-digit confirmation code sent to your
          email. Codes expire after 10 minutes.
        </p>
        <form
          className="form-stack"
          noValidate
          onSubmit={form.handleSubmit((values) => {
            resend.reset();
            verify.mutate(values);
          })}
        >
          <FormField
            id="confirmation-email"
            label="Email address"
            error={form.formState.errors.email?.message}
          >
            <Input
              id="confirmation-email"
              type="email"
              autoComplete="email"
              {...form.register("email")}
              disabled={busy}
              aria-invalid={!!form.formState.errors.email}
              aria-describedby="confirmation-email-error"
            />
          </FormField>
          <FormField
            id="confirmation-code"
            label="Confirmation code"
            error={form.formState.errors.token?.message}
          >
            <Input
              id="confirmation-code"
              className="confirmation-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={EMAIL_CODE_LENGTH}
              pattern={EMAIL_CODE_PATTERN}
              placeholder={"0".repeat(EMAIL_CODE_LENGTH)}
              {...form.register("token")}
              disabled={busy}
              aria-invalid={!!form.formState.errors.token}
              aria-describedby="confirmation-code-error confirmation-code-help"
              onChange={(event) => {
                setValue(
                  "token",
                  event.target.value
                    .replace(/\D/g, "")
                    .slice(0, EMAIL_CODE_LENGTH),
                  { shouldValidate: form.formState.isSubmitted },
                );
                verify.reset();
              }}
            />
          </FormField>
          <p id="confirmation-code-help" className="fine-print">
            {secondsLeft === 0 ? (
              "This code has expired. Request a new code below."
            ) : secondsLeft !== null ? (
              <>
                Code expires in{" "}
                <span role="timer" aria-label="Code time remaining">
                  {Math.floor(secondsLeft / 60)}:
                  {String(secondsLeft % 60).padStart(2, "0")}
                </span>
                .
              </>
            ) : (
              "Use the code in your most recent confirmation email."
            )}
          </p>
          <InlineError error={verify.error} />
          <Button type="submit" disabled={busy || secondsLeft === 0}>
            {verify.isPending ? "Confirming…" : "Confirm email"}
            <ArrowUpRight size={18} />
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || resendWait > 0}
            onClick={async () => {
              if (await form.trigger("email"))
                resend.mutate(form.getValues("email"));
            }}
          >
            {resend.isPending
              ? "Sending…"
              : resendWait > 0
                ? `Resend code in ${resendWait}s`
                : "Resend code"}
          </Button>
          <InlineError error={resend.error} />
          {resend.isSuccess && (
            <p role="status" className="feedback feedback-success">
              If this address has an unconfirmed account, a new code is on its
              way. Check your inbox and spam folder.
            </p>
          )}
        </form>
        <div className="form-links">
          <Link href={routes.login}>Already confirmed? Sign in</Link>
          <Link href={routes.register}>Use a different account</Link>
        </div>
      </div>
    </div>
  );
}
