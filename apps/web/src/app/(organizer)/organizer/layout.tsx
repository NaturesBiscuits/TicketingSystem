import type { ReactNode } from "react";
import { OrganizerShell } from "@/features/organizer/components/organizer-shell";
export default function Layout({ children }: { children: ReactNode }) {
  return <OrganizerShell>{children}</OrganizerShell>;
}
