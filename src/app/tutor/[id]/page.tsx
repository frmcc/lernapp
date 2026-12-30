import { redirect } from "next/navigation";

/**
 * A v1 lecture's tutor link (calendar events, shared links). v1 and its Live-Tutor are removed
 * (docs/decisions.md 2026-11-29), so the frozen URL lands on the dashboard; its old page is
 * `git show v1-final:src/app/tutor/[id]/page.tsx`.
 */
export default function TutorDeepLink() {
  redirect("/");
}
