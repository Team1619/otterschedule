import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import "./globals.css";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";

export async function generateMetadata(): Promise<Metadata> {
  // The team name lives in the database, which a build has no access to: read it per request.
  await connection();
  const team = teamLabel(await getTeam());
  return { title: `${team} · OtterSchedule`, description: `Build-season shift signup for ${team}` };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
