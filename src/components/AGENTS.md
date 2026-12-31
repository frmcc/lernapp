# src/components — React views by domain

One folder per domain (`docs/INDEX.md › "Domains"`). Views take props and render; state
lives in `src/hooks/`, logic in `src/lib/<domain>/`.

## Invariants

- Every file starts `"use client"`, unless it is a server component (calls no `use*`
  function, passes no `on*` prop). Props only — no React context (root rule 9).
- A folder's `.ts` data file is imported only from its own folder; the moment a hook, lib
  module, route or test needs it, it moves to `src/lib/<domain>/`.
- A file exporting several components lists them in its header.
- `src/components/shell/DashboardClient.tsx` is the orchestrator only (its `§` banners):
  props → hook calls (call order = effect order, `src/hooks/AGENTS.md`) → bootstrap
  effect → JSX skeleton. Views get hook values as `name={name}` props. New UI goes into
  a domain folder, never into that file.
- Wrappers stay in the parent (keyed `AnimatePresence` / `.map` roots, modal backdrops);
  only children move. The task queue panel renders outside `AnimatePresence`.
- Escape order is one list, `src/hooks/useEscapeCascade.ts › closeTopmostOverlay` (keep
  it verbatim). A NEW overlay adds no key listener and joins it (ST-keys). Allowlisted in
  `tests/guards/key-listeners.json` besides the cascade: own Escape listeners in
  `src/components/ui/Tooltip.tsx`, `src/components/uni/UniEventDialog.tsx`,
  `src/components/uni/UniMaterialPicker.tsx`; the Hörsaal's slide keys, `src/hooks/useLectureHall.ts`.
- Overlays sit inside `print:hidden`. Answer fields block paste on purpose (anti-cheat).
- An account without the Konzept-Lernen grant sees `src/components/concepts/ConceptsOffNotice.tsx`
  on the desk, the library and the upload tab (v1 left on 2026-11-29).
- Copy is inline: `language === "german" ? … : …`.
- Design-audit comment ids (IA- AX- CC- EL- EM- IS- LS- MC- MO- MT- PP- TY-) move with their code.
- Differ on purpose: sidebar vs bottom-bar labels.
- Upload types: change every side of the `=ext` row together; `test:docs` compares each
  side's extensions (the whole string around an anchored literal; upper-case names count).
- CSS: root rule 10. The Uni-Portal week grid is styled by the `uni-cal-*` classes in
  `src/app/globals.css`.

## Explanations

[owner, 2026-12-30] What a switch, tab or setting does stands behind a small „?“ (`src/components/ui/HelpTip.tsx ›
HelpTip`) beside its name, never as a paragraph under it. On screen: the name, his state and numbers, errors, the next
step, and what an armed second press destroys. The „?“ is a sibling of the label (not inside a heading, `<summary>`,
`<label>` or button), its text full sentences in both languages. `Tip` only names an icon on hover.

## Mirrors

- =ext `src/lib/quiz/upload-contract.ts › UPLOAD_EXTENSIONS` ↔ `src/components/upload/UploadTab.tsx › ".pdf,.xlsx,.csv,.docx,.txt"` ↔ `src/components/upload/UploadTab.tsx › "PDF, DOCX, XLSX, CSV oder TXT · oder füge unten Text ein"` ↔ `src/components/upload/UploadTab.tsx › "PDF, DOCX, XLSX, CSV or TXT · or paste text below"` ↔ `src/hooks/useUploadPipeline.ts › "bitte PDF, DOCX, XLSX, CSV oder TXT"` ↔ `src/hooks/useUploadPipeline.ts › "please use PDF, DOCX, XLSX, CSV or TXT"` ↔ `src/hooks/useUniHandover.ts › "nur PDF, DOCX, XLSX, CSV, TXT"` ↔ `src/hooks/useUniHandover.ts › "PDF, DOCX, XLSX, CSV, TXT only"` ↔ `src/lib/uni/uni-material-types.ts › QUIZABLE_MATERIAL_TYPES`
- ~ `src/lib/billing/credit-packs.ts › CREDIT_PACKS` ↔ `src/lib/billing/billing.ts › TIER_CREDITS`
- = `src/lib/ui/ui-timing.ts › ARM_CONFIRM_MS` ↔ `src/lib/uni/uni-portal-rows.ts › ARM_CONFIRM_MS`

## Recipes

`docs/recipes.md › R15` tab or nav item · `docs/recipes.md › R16` overlay or modal ·
`docs/recipes.md › R7` user setting.
