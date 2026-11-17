"use client";
import { Info } from "lucide-react";
import { dataSource } from "@/services";

// Mock mode keeps bookings in this browser's storage, shared by every account
// that uses the browser. Say so, so demo tickets are never mistaken for real.
export function DemoDataNotice() {
  if (dataSource !== "mock") return null;
  return (
    <p className="feedback demo-data-notice" role="note">
      <Info size={18} />
      <span>
        <strong>Demo mode.</strong> These bookings are sample data saved in this
        browser only, shared by anyone using it. Set
        NEXT_PUBLIC_DATA_SOURCE=supabase for real accounts and tickets.
      </span>
    </p>
  );
}
