import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireViewer } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  // First sign-in setup, and the waiting screen for people not approved yet.
  if (!viewer.onboarded || viewer.pending) redirect("/welcome");
  return <AppShell viewer={viewer}>{children}</AppShell>;
}
