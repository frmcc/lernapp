"use client";
// One account's row on /admin: the collapsed header and its four sections (Lernen, Extras, KI & Kosten, Altes Quiz).

import { useId } from "react";
import { PLAN_LABEL, PLAN_IDS, USER_GRANTS, STUDY_PROFILES, normalizePlan } from "@/lib/access/plans";
import { GRANT_SECTIONS, grantFlagWrite, headerSummary, type GrantKey, type GrantSectionId, type HeaderSummary } from "@/lib/access/admin-grants";
import { Tip } from "@/components/ui/Tooltip";
import { PILL, QUIET_BUTTON, type SaveState } from "@/app/admin/_components/AdminModelEditor";
import type { GrantFlag, PillPost, PillStatus, UserRow } from "@/app/admin/_components/AdminModelsPanel";

const CAPS = "text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-400";
/** The header's sentence pills (.pill-soft, SY3): the live engine in an ink outline, the old one a faint edge (amber stays the due). */
const CHIP = "pill pill-soft";
const TONE: Record<HeaderSummary["mode"]["tone"], string> = {
  accent: "pill-outline",
  legacy: "!bg-transparent !border-(--line-soft)",
  neutral: "",
};
const STATUS: Record<SaveState, string> = { idle: "", saving: "Speichert…", saved: "Gespeichert", error: "Fehler — nochmal tippen" };
const NOTE = "text-[11px] text-ink-400";

const sectionLabel = (id: GrantSectionId) => GRANT_SECTIONS.find((s) => s.id === id)?.de ?? id;
const keysOf = (id: GrantSectionId) => GRANT_SECTIONS.find((s) => s.id === id)?.keys ?? [];

/** A pill post's status line: always rendered, so a screen reader hears each change. */
function Status({ state }: { state: SaveState }) {
  return (
    <span role="status" className={`ml-auto text-[11px] ${state === "error" ? "text-(--grade-fail-text) font-semibold" : "text-ink-400"}`}>
      {STATUS[state]}
    </span>
  );
}

/** The grant pills of `keys`, in that order: the visible label is the name, the hint the description. */
function GrantPills({ keys, u, onFlag }: { keys: GrantKey[]; u: UserRow; onFlag: (flag: GrantFlag) => void }) {
  return (
    <>
      {USER_GRANTS.filter((g) => keys.includes(g.key))
        .sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key))
        .map((g) => (
          <Tip key={g.key} describe label={g.hint.de}>
            <button type="button" aria-pressed={u[g.flag]} className={PILL(u[g.flag])} onClick={() => onFlag(g.flag)}>
              {g.de}
            </button>
          </Tip>
        ))}
    </>
  );
}

export default function AdminUserRow({
  u, modelLabel, isOpen, onToggle, pill, post, onShowModels,
}: {
  u: UserRow;
  /** The account's own default model, by its picker name. */
  modelLabel: string;
  isOpen: boolean;
  onToggle: () => void;
  pill: PillStatus | undefined;
  post: PillPost;
  /** Opens „Modelle“ above on this account: models and levels are set there, nowhere in the row. */
  onShowModels: () => void;
}) {
  const id = useId();
  const plan = normalizePlan(u.plan);
  const sum = headerSummary(u);
  const team = u.conceptsOverride && u.conceptEngine === "team";
  const statusOf = (section: GrantSectionId): SaveState => (pill?.section === section ? pill.state : "idle");
  const flip = (section: GrantSectionId) => (flag: GrantFlag) => {
    const next = !u[flag];
    post(section, { action: "set_user_flag", flag, value: next }, grantFlagWrite(flag, next));
  };
  const head = (section: GrantSectionId) => (
    <div className="flex items-baseline gap-2">
      <span id={`${id}-${section}`} className={CAPS}>{sectionLabel(section)}</span>
      <Status state={statusOf(section)} />
    </div>
  );

  return (
    <div className="rounded-[12px] border border-(--line-soft) bg-paper-0">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={`${id}-body`}
        onClick={onToggle}
        className={`w-full px-3.5 py-2.5 flex items-start gap-2.5 text-left hover:bg-(--paper-hover) transition-colors cursor-pointer ${isOpen ? "rounded-t-[12px]" : "rounded-[12px]"}`}
      >
        <span aria-hidden className={`text-ink-400 text-[13px] leading-5 transition-transform ${isOpen ? "rotate-90" : ""}`}>▸</span>
        <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="max-w-full truncate text-[13px] leading-5 font-medium text-ink-900">{u.email}</span>
          <span className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <span className={`${CHIP} ${TONE[sum.mode.tone]}`}>{sum.mode.label}</span>
            {sum.free && <span className={`${CHIP} pill-pass`}>{PLAN_LABEL.personal.de}</span>}
            {sum.others.length > 0 ? (
              <Tip label={sum.others.join(" · ")}>
                <span className={CHIP}>
                  <span aria-hidden>+{sum.others.length}</span>
                  <span className="sr-only">Weitere Freigaben: {sum.others.join(", ")}</span>
                </span>
              </Tip>
            ) : (
              <span className="text-[11px] text-ink-300">keine Extras</span>
            )}
          </span>
        </span>
      </button>

      <div id={`${id}-body`} hidden={!isOpen} className="px-3.5 pb-3.5 pt-3 border-t border-(--hairline) space-y-5">
        {isOpen && (
          <>
            {/* a) Lernen: the one switch — on = the agent team, off = nothing to study (v1 left on 2026-11-29) */}
            <div role="group" aria-labelledby={`${id}-learn`} className="space-y-2">
              {head("learn")}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <GrantPills keys={["concepts"]} u={u} onFlag={flip("learn")} />
                {!u.conceptsOverride && <span className="text-[12px] text-ink-600">Aus: das Konto sieht nur „nicht freigeschaltet“</span>}
                {team && <span className="text-[12px] text-ink-600">An: Agenten-Team (Fakten, Runden, Übungsblatt, Probeklausur)</span>}
              </div>
              {u.conceptsOverride && !team && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-paper-1 px-2.5 py-2">
                  <span className="text-[12px] text-ink-600">Läuft noch auf der alten Leiter-Engine.</span>
                  <button
                    type="button"
                    className={QUIET_BUTTON}
                    onClick={() => post("learn", { action: "set_concept_engine", engine: "team" }, { conceptEngine: "team" })}
                  >
                    Auf Team umstellen
                  </button>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                <GrantPills keys={keysOf("learn").filter((k) => k !== "concepts")} u={u} onFlag={flip("learn")} />
              </div>
              <div role="group" aria-labelledby={`${id}-profile`} className="flex flex-wrap items-center gap-1.5">
                <span id={`${id}-profile`} className="text-[12px] text-ink-400 mr-1">Lernprofil</span>
                {STUDY_PROFILES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={u.studyProfile === p.id}
                    className={PILL(u.studyProfile === p.id)}
                    onClick={() => { if (u.studyProfile !== p.id) post("learn", { action: "set_user_profile", profile: p.id }, { studyProfile: p.id }); }}
                  >
                    {p.de}
                  </button>
                ))}
                <span className={NOTE}>schärft die Bewertung der Leiter-Engine</span>
              </div>
            </div>

            {/* b) Extras */}
            <div role="group" aria-labelledby={`${id}-extras`} className="space-y-2">
              {head("extras")}
              <div className="flex flex-wrap gap-1.5">
                <GrantPills keys={keysOf("extras")} u={u} onFlag={flip("extras")} />
              </div>
            </div>

            {/* c) KI & Kosten: billing, the model grants; the models themselves are set in „Modelle“ */}
            <div role="group" aria-labelledby={`${id}-ai`} className="space-y-2">
              {head("ai")}
              <div role="group" aria-labelledby={`${id}-plan`} className="flex flex-wrap items-center gap-1.5">
                <span id={`${id}-plan`} className="text-[12px] text-ink-400 mr-1">Abrechnung</span>
                {PLAN_IDS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={plan === p}
                    className={PILL(plan === p)}
                    onClick={() => { if (plan !== p) post("ai", { action: "set_user_plan", plan: p }, { plan: p }); }}
                  >
                    {PLAN_LABEL[p].de}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <GrantPills keys={keysOf("ai")} u={u} onFlag={flip("ai")} />
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 pt-1">
                <span className="text-[12px] text-ink-600">{u.modelOverride ? `Modell: ${modelLabel}` : "Modell: folgt dem Standard für alle"}</span>
                <button type="button" className={QUIET_BUTTON} onClick={onShowModels}>Modelle einstellen</button>
              </div>
            </div>

          </>
        )}
      </div>
    </div>
  );
}
