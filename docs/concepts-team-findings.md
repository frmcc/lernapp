# Konzept-Lernen — what the team's Abo runs found (engine `team`)

Findings of the team engine's live runs on the Abo. Split from `docs/concepts-team.md` along the
size cap (P9h4); the engine itself: `docs/concepts-team.md`; how a preview is measured:
`docs/concepts-team-upload.md › "Upload-Ablauf"`.

## Befunde aus den Abo-Läufen

Reports and findings in v2-design/agent-team-build/ (outside the repo).

- **EoAI26-02** (49 slides, 2026-09-26; P6b): Kern on an umbrella term, 6 topics, a title
  subject rejected, joined table cells lost, ≈ 770k output tokens — the Reader prompt's rules 3
  and 7, the topic cap, the heading and table rows (`docs/concepts-knowledge.md`) and the token
  warning above.
- **Hämatologie–Immunologie** (69 slides, 2026-09-28; P9b): the disease half had no studied fact
  — first-come rooms and the T3 cap dropped 71 facts, header, short anchors, the figure rule and
  whole-anchor qualifiers ≈ 58 text facts, picture slides their text. Fixed by the settle and
  dedupe, the page and anchor rules (`docs/concepts-knowledge.md`), the T1 split by content pages
  and T3 per page (`src/lib/concepts/concept-policy.ts › t1CapOf`), the transcriber
  (Upload-Ablauf) and pro verifiers (Modelle je Rolle; all-flash since P9f). The load P9b left (set members and every
  core fact on top of the caps) overran his budget (simulation 4/7): FID-5 (P9c) counts every
  memory row inside the caps and makes a list he recalls by name one set row.

Open: every Abo call runs at high effort (`GEMINI_CLI_EFFORT`), so flash-medium is not yet
measurable.
