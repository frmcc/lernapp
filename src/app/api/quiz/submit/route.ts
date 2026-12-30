// v1 is removed (docs/decisions.md 2026-11-29): this URL stays as a frozen contract for its outside callers —
// the iPhone Shortcut's upload and its job poll (POST and GET) — and answers 410 Gone with a plain message instead of a 404 page.
// The engine it ran is in git: `git show v1-final:src/app/api/quiz/submit/route.ts`.
import { NextResponse } from "next/server";

function gone(): NextResponse {
  return NextResponse.json(
    {
      error: "Die alte Quiz-Engine (v1) wurde entfernt — Vorlesungen laufen jetzt über Konzept-Lernen in der App.",
      errorEn: "The old quiz engine (v1) was removed — lectures now go through Konzept-Lernen in the app.",
    },
    { status: 410 },
  );
}

export async function POST(): Promise<NextResponse> {
  return gone();
}

export async function GET(): Promise<NextResponse> {
  return gone();
}
