import { Analytics } from "@/features/organizer/components/analytics";
import { PageHeading } from "@/components/shared/page-heading";
export const metadata = { title: "Analytics" };
export default function Page() {
  return (
    <>
      <PageHeading eyebrow="KNOW YOUR NUMBERS." title="THE BIG PICTURE." />
      <Analytics />
    </>
  );
}
