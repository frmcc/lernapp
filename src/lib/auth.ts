// NextAuth options (authOptions): Google sign-in, Prisma adapter, JWT sessions. Used by every
// route that calls getServerSession and by src/app/api/auth/[...nextauth]/route.ts.
import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/db";
import type { Adapter } from "next-auth/adapters";
import { applyConfiguredCreditGrant } from "@/lib/billing/billing";

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma) as Adapter,
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      allowDangerousEmailAccountLinking: true,
      // Always show Google's account chooser on sign-in. Without this, Google
      // silently reuses the browser's last-used account, so after logging out
      // you can't switch to a different account. "select_account" forces the
      // picker every time (no extra consent-screen friction).
      authorization: { params: { prompt: "select_account" } },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  pages: {
    // Branded sign-in page instead of NextAuth's bare default form.
    signIn: "/login",
    error: "/login",
  },
  events: {
    // Configured credit grants (SIGNUP_CREDIT_GRANTS): applied at account
    // creation AND re-checked on sign-in so pre-existing accounts get theirs
    // on the next login. Idempotent via TokenUsageLog; must never break auth.
    async createUser({ user }) {
      try {
        await applyConfiguredCreditGrant(user.id, user.email);
      } catch (err) {
        console.error("[auth] credit grant on createUser failed:", err);
      }
    },
    async signIn({ user }) {
      try {
        if (user?.id) await applyConfiguredCreditGrant(user.id, user.email);
      } catch (err) {
        console.error("[auth] credit grant on signIn failed:", err);
      }
    },
  },
  callbacks: {
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
      }
      return token;
    },
  },
};
