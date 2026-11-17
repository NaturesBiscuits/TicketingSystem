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
          description={
            user.data
              ? "Your account needs Organizer or Admin access to manage events. Contact the site administrator."
              : "Sign in with an organizer account to manage events, venues, and ticket prices."
          }
          href={user.data ? routes.profile : routes.login}
          action={user.data ? "View profile" : "Open organizer sign in"}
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
