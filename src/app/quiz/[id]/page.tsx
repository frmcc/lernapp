import { redirect } from "next/navigation";

/**
 * A v1 quiz's deep link (calendar events, shared links). v1 is removed (docs/decisions.md 2026-11-29),
 * so the frozen URL lands on the dashboard; its old page is `git show v1-final:src/app/quiz/[id]/page.tsx`.
 */
export default function QuizDeepLink() {
  redirect("/");
}
