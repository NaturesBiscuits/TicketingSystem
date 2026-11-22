import { LabPage } from "@/features/lab/components/lab-page";
import { LabTabs } from "@/features/lab/components/lab-tabs";
import { PageHeading } from "@/components/shared/page-heading";
export const metadata = { title: "Concurrency lab" };
export default function Page() {
  return (
    <div className="container page lab-page">
      <PageHeading
        eyebrow="DON’T TAKE OUR WORD FOR IT."
        title="CONCURRENCY LAB."
      >
        <p className="lab-heading-note">
          Send a crowd of bots at the real booking engine, all at the same
          instant, and watch the database refuse every duplicate.
        </p>
      </PageHeading>
      <LabTabs />
      <LabPage />
    </div>
  );
}
