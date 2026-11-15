"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeading } from "@/components/shared/page-heading";
import { Button } from "@/components/ui/button";
import { routes } from "@/constants/routes";
import { Analytics } from "./analytics";
export function DashboardPage() {
  return (
    <>
      <PageHeading eyebrow="HERE’S HOW IT’S GOING." title="SET THE STAGE.">
        <Button asChild>
          <Link href={routes.createEvent}>
            <Plus size={17} />
            Create event
          </Link>
        </Button>
      </PageHeading>
      <Analytics />
      <div className="inline-actions" style={{ marginTop: 48 }}>
        <Button asChild variant="outline">
          <Link href={routes.organizerEvents}>Manage events</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={routes.organizerVenues}>Configure venues & seats</Link>
        </Button>
      </div>
    </>
  );
}
