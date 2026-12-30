"use client";
// Providers: wraps the app in NextAuth's SessionProvider (used by src/app/layout.tsx), with KeepWarm beside the pages
// (src/components/shell/KeepWarm.tsx: the server stays warm while he uses the app).

import { SessionProvider } from "next-auth/react";
import { KeepWarm } from "@/components/shell/KeepWarm";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <KeepWarm />
      {children}
    </SessionProvider>
  );
}
