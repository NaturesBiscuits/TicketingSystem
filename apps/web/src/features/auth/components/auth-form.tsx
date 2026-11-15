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
import type { UserRole } from "@/types/domain";

export function AuthForm({
  mode,
  initialRole = "CUSTOMER",
}: {
  mode: "login" | "register";
  initialRole?: UserRole;
}) {
  const router = useRouter(),
    client = useQueryClient(),
    exclusive = useExclusiveAction();
  const clearSelection = useBookingStore((s) => s.clear);
  const schema = z
    .object({
      name: z.string(),
      email: z.email("Enter a valid email address."),
      password: z.string().min(8, "Use at least 8 characters."),
      role: z.enum(["CUSTOMER", "ORGANIZER", "ADMIN"]),
    })
    .superRefine((values, context) => {
      if (mode === "register" && values.name.trim().length < 2)
        context.addIssue({
          code: "custom",
          path: ["name"],
          message: "Enter your full name.",
        });
    });
  type Values = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", password: "", role: initialRole },
  });
  const mutation = useMutation({
    mutationFn: (values: Values) =>
      mode === "login"
        ? authService.login(values)
        : authService.register(values),
    onSuccess: (user) => {
      clearSelection();
      client.clear();
      client.setQueryData(keys.user, user);
      router.push(user.role === "CUSTOMER" ? routes.tickets : routes.dashboard);
    },
  });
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
        <h2>{mode === "login" ? "WELCOME BACK." : "COME ON IN."}</h2>
        <p>
          {mode === "login"
            ? "Sign in to get back to your plans."
            : "A few details and you’re ready for what’s next."}
        </p>
        <div className="demo-note">
          Mock authentication: any valid email and password of 8+ characters
          works. Passwords are never stored.{" "}
          {mode === "login" && "Choose a demo role to explore its interface."}
        </div>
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
          >
            <Input
              id="password"
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              placeholder="At least 8 characters"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "password-error" : undefined}
              {...register("password")}
            />
          </FormField>
          {mode === "login" && (
            <FormField
              id="role"
              label="Demo role"
              hint="Role visibility is a frontend preview. Backend authorization will be required."
            >
              <select id="role" {...register("role")}>
                <option value="CUSTOMER">Customer</option>
                <option value="ORGANIZER">Organizer</option>
                <option value="ADMIN">Admin</option>
              </select>
            </FormField>
          )}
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
          {mode === "login" ? (
            <>
              <Link href={routes.recovery}>Forgot your password?</Link>
              <span>
                New here? <Link href={routes.register}>Create an account</Link>
              </span>
            </>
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
