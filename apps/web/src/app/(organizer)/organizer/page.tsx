import { redirect } from "next/navigation";
import { routes } from "@/constants/routes";
export default function Page() {
  redirect(routes.dashboard);
}
