import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { authOptions } from "@/lib/auth";
import LoginClient from "@/app/login/_components/LoginClient";

export const metadata: Metadata = {
  title: "Anmelden",
  description: "Melde dich an, um deine Vorlesungen, Konzepte und Wiederholungen zu öffnen.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  // Already signed in — straight to the dashboard.
  const session = await getServerSession(authOptions);
  if (session?.user) redirect("/");

  const { error, callbackUrl } = await searchParams;

  // Only allow same-site relative targets (open-redirect guard). Must start with
  // a single "/" and contain no backslashes — "/\evil.com" and "//evil.com" are
  // both browser-normalised to another origin, so reject them.
  const safeCallbackUrl =
    callbackUrl &&
    callbackUrl.startsWith("/") &&
    !callbackUrl.startsWith("//") &&
    !callbackUrl.includes("\\")
      ? callbackUrl
      : "/";

  return <LoginClient error={error} callbackUrl={safeCallbackUrl} />;
}
