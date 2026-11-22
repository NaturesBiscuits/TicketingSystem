import { GroupLabPage } from "@/features/lab/components/group-lab";
import { LabTabs } from "@/features/lab/components/lab-tabs";
import { PageHeading } from "@/components/shared/page-heading";
export const metadata = { title: "Group seating lab" };
export default function Page() {
  return (
    <div className="container page lab-page">
      <PageHeading
        eyebrow="WHEN A CROWD SPLITS A GROUP."
        title="GROUP SEATING LAB."
      >
        <p className="lab-heading-note">
          A crowd of friends and families grabs overlapping seats at the same
          instant. The database seats each group whole or not at all; whoever
          loses gets suggestions and tries again.
        </p>
      </PageHeading>
      <LabTabs />
      <GroupLabPage />
    </div>
  );
}
