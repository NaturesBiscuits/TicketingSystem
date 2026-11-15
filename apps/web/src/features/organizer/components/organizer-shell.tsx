"use client";
import type { ReactNode } from "react";
import { useUser } from "@/hooks/queries";
import {
  EmptyState,
  ErrorState,
  PageSkeleton,
} from "@/components/shared/states";
import { Sidebar } from "@/components/layout/sidebar";
import { routes } from "@/constants/routes";
export function OrganizerShell({ children }: { children: ReactNode }) {
  const user = useUser();
  if (user.isPending)
    return (
      <div className="container page">
        <PageSkeleton cards={2} />
      </div>
    );
  if (user.isError)
    return (
      <div className="container page">
        <ErrorState error={user.error} retry={() => void user.refetch()} />
      </div>
    );
  if (!user.data || user.data.role === "CUSTOMER")
    return (
      <div className="container page">
        <EmptyState
          title="LET’S SET THE STAGE."
          description="Sign in with the Organizer or Admin demo role to manage events, venues, and ticket prices. This is frontend role visibility only."
          href={`${routes.login}?role=ORGANIZER`}
          action="Open organizer sign in"
        />
      </div>
    );
  return (
    <div className="container organizer-shell">
      <Sidebar />
      <div className="organizer-content">{children}</div>
    </div>
  );
}
