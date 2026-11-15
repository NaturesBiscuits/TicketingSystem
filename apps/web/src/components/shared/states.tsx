"use client";
import { AlertCircle, ArrowUpRight, Ticket } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/services/errors";

export function ErrorState({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  return (
    <div role="alert" className="feedback feedback-error">
      <AlertCircle size={20} />
      <div>
        <strong>We couldn’t load that.</strong>
        <p>{errorMessage(error)}</p>
        {retry && (
          <Button variant="outline" size="sm" onClick={retry}>
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
export function EmptyState({
  title,
  description,
  href,
  action,
}: {
  title: string;
  description: string;
  href?: string;
  action?: string;
}) {
  return (
    <div className="empty-state">
      <Ticket size={32} strokeWidth={1.5} />
      <h2>{title}</h2>
      <p>{description}</p>
      {href && (
        <Button asChild>
          <Link href={href}>
            {action ?? "Explore events"}
            <ArrowUpRight size={17} />
          </Link>
        </Button>
      )}
    </div>
  );
}
export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div role="status" aria-label="Loading content" className="skeleton-grid">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i}>
          <div className="skeleton skeleton-poster" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line short" />
        </div>
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}
export function InlineError({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="form-error">
      {errorMessage(error)}
    </p>
  ) : null;
}
