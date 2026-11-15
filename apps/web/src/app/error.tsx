"use client";
import { ErrorState } from "@/components/shared/states";
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <div className="container page">
      <h1>Let’s try that again.</h1>
      <ErrorState error={error} retry={reset} />
    </div>
  );
}
