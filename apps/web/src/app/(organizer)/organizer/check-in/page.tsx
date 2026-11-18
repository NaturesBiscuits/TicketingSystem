import { CheckInPage } from "@/features/check-in/components/check-in-page";
import { PageHeading } from "@/components/shared/page-heading";
export const metadata = { title: "Door check-in" };
export default function Page() {
  return (
    <>
      <PageHeading
        eyebrow="DOORS OPEN."
        title="CHECK-IN."
        description="Scan each pass once. A copied or shared pass is refused at every other gate."
      />
      <CheckInPage />
    </>
  );
}
