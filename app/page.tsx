import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/current-user";

export default async function RootPage() {
  const profile = await getCurrentProfile();

  if (profile.kind === "agency") {
    redirect("/clients");
  }

  redirect("/calendar");
}
