"use client";
// /admin's two owner sections and the state they share: „Modelle“ (which models exist, what each config runs,
// thinking levels) and „Konten“ (one row of grants per account).

import { useState, useCallback, useMemo, useRef } from "react";
import type { ConceptEngine } from "@/lib/concepts/concept-contract";
import type { GrantSectionId } from "@/lib/access/admin-grants";
import { aboSelectableModels, type AboModelPick } from "@/lib/llm/gemini-cli-exact";
import { pickerModels } from "@/lib/llm/picker-models";
import { modelEffortKey } from "@/lib/llm/step-models";
import AdminAboModelsPanel from "@/app/admin/_components/AdminAboModelsPanel";
import { ModelEditor, SELECT, type SaveState, type StepDef } from "@/app/admin/_components/AdminModelEditor";
import AdminSection from "@/app/admin/_components/AdminSection";
import AdminUserRow from "@/app/admin/_components/AdminUserRow";

/**
 * Owner-only model and account control (rendered inside /admin).
 *
 *  1. MODELLE — the one place for models and thinking levels (owner, 2026-11-19; the editor's
 *     note in AdminModelEditor.tsx): a select picks whose config it edits — an account's, or
 *     the standard every account without own models runs on —, then the editor, then the
 *     model list (AdminAboModelsPanel.tsx). Every change saves at once, in order.
 *  2. KONTEN — one collapsed row per account (AdminUserRow.tsx); open it for its three
 *     sections: Lernen (the „Konzept-Lernen“ switch: on = the agent team, off = nothing to
 *     study since v1 left on 2026-11-29; the study profile), Extras, KI & Kosten (billing, the
 *     model grants). A row shows
 *     its model and links up to „Modelle“; it sets none.
 *
 * The tier matrix (Standard / VIP / Personal) that used to sit on top is gone.
 * It described three bundles nobody actually assigned as bundles — every real
 * decision is "give THIS person chemistry" — so the bundles were noise between
 * the owner and the switch they wanted. Effective access still mirrors
 * src/lib/access/access.ts exactly: env allowlist OR the per-user grant.
 */

/** Every USER_GRANTS flag (src/lib/access/plans.ts), by hand: AdminUserRow hands each
 *  `g.flag` to a `GrantFlag` parameter without a cast, so a missing one fails typecheck. */
export type GrantFlag = "notebookLmOverride" | "chemOverride" | "scribbleOverride" | "modelOverride" | "subscriptionOnlyOverride" | "dailyReadingOverride" | "uniPortalOverride" | "conceptsOverride";
export type UserRow = {
  id: string;
  email: string;
  name: string | null;
  plan: string;

  aiModel: string;
  stepModels: Record<string, string>;
  modelOverride: boolean;
  studyProfile: string;
  notebookLmOverride: boolean;
  chemOverride: boolean;
  scribbleOverride: boolean;
  subscriptionOnlyOverride: boolean;
  dailyReadingOverride: boolean;
  uniPortalOverride: boolean;
  conceptsOverride: boolean;
  /** Setting OF the concepts grant, not a grant: never in GrantFlag. Switching the
   *  grant on writes "team"; "ladder" is only a legacy account's value. */
  conceptEngine: ConceptEngine;
};

/** A pill post's status, shown in the section that holds the pill (never in „Modelle“'s save status). */
export type PillStatus = { state: SaveState; section: GrantSectionId };
/** One pill post: the section to report in, the request body, the fields to patch at once. */
export type PillPost = (section: GrantSectionId, body: Record<string, unknown>, apply: Partial<UserRow>) => void;

const postJson = (body: Record<string, unknown>) =>
  fetch("/api/admin/models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** The models of one config: an account's own, or the standard's. */
type ModelConfig = { aiModel: string; stepModels: Record<string, string> };
/** „Modelle“ edits the standard for all under this target; any other target is a user id. */
const STANDARD = "standard";
/** The section's DOM id: a row's „Modelle einstellen“ and Settings' link (`/admin#modelle`) scroll here. */
const MODELS_ANCHOR = "modelle";
const SAVE_TEXT: Record<SaveState, string> = { idle: "", saving: "Speichert…", saved: "Gespeichert ✓", error: "Nicht gespeichert." };

const withStep = (map: Record<string, string>, key: string, v: string) => {
  const next = { ...map };
  if (v) next[key] = v; else delete next[key];
  return next;
};

export default function AdminModelsPanel({
  steps, initialPicks, initialHidden, initialGlobal, initialUsers, meId,
}: {
  steps: StepDef[];
  initialPicks: AboModelPick[];
  initialHidden: string[];
  initialGlobal: ModelConfig;
  initialUsers: UserRow[];
  /** The signed-in owner's own account: what „Modelle“ edits first. */
  meId: string | null;
}) {
  const [global, setGlobal] = useState(initialGlobal);
  const [users, setUsers] = useState<UserRow[]>(initialUsers);
  /** The Abo's catalogue picks and the built-in models he removed: both feed every select at once. */
  const [picks, setPicks] = useState(initialPicks);
  const [hidden, setHidden] = useState(initialHidden);
  const [target, setTarget] = useState<string>(meId && initialUsers.some((u) => u.id === meId) ? meId : STANDARD);
  const [modelSave, setModelSave] = useState<SaveState>("idle");
  const [pill, setPill] = useState<Record<string, PillStatus>>({});
  const [open, setOpen] = useState<string | null>(null);
  /** Per account: the latest pill post, so an older post's „saved“ timer never clears a newer status. */
  const pillSeq = useRef<Record<string, number>>({});
  /** Model saves go out one after another, so a later change is never overwritten by an earlier post. */
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveSeq = useRef(0);

  const selectable = useMemo(() => aboSelectableModels(picks), [picks]);
  const models = useMemo(() => pickerModels(selectable, hidden), [selectable, hidden]);
  const targetUser = users.find((u) => u.id === target);
  const cfg: ModelConfig = targetUser ?? global;

  const patch = useCallback((id: string, p: Partial<UserRow>) =>
    setUsers((list) => list.map((u) => (u.id === id ? { ...u, ...p } : u))), []);

  /** Fire-and-revert: the row flips instantly, and rolls back if the write fails. */
  const post = useCallback(async (u: UserRow, section: GrantSectionId, body: Record<string, unknown>, apply: Partial<UserRow>) => {
    const revert = Object.fromEntries(Object.keys(apply).map((k) => [k, u[k as keyof UserRow]])) as Partial<UserRow>;
    const seq = (pillSeq.current[u.id] ?? 0) + 1;
    pillSeq.current[u.id] = seq;
    patch(u.id, apply);
    setPill((s) => ({ ...s, [u.id]: { state: "saving", section } }));
    try {
      const res = await postJson({ userId: u.id, ...body });
      if (!res.ok) throw new Error();
      setPill((s) => ({ ...s, [u.id]: { state: "saved", section } }));
      setTimeout(() => {
        if (pillSeq.current[u.id] === seq) setPill((s) => ({ ...s, [u.id]: { state: "idle", section } }));
      }, 1800);
    } catch {
      patch(u.id, revert);
      setPill((s) => ({ ...s, [u.id]: { state: "error", section } }));
    }
  }, [patch]);

  /**
   * One change to the config „Modelle“ is editing: shown at once, then written. An account's save also
   * switches its own models on (`override`) — its own columns have to be the ones that count, or the
   * edit would look like it did nothing.
   */
  const saveModels = useCallback((id: string, next: ModelConfig) => {
    if (id === STANDARD) setGlobal(next);
    else patch(id, { ...next, modelOverride: true });
    const seq = ++saveSeq.current;
    setModelSave("saving");
    saveQueue.current = saveQueue.current.then(async () => {
      let ok = false;
      try {
        const res = await postJson(id === STANDARD
          ? { action: "set_global_nonvip", ...next }
          : { action: "set_user_models", userId: id, ...next, override: true });
        ok = res.ok;
      } catch {
        ok = false;
      }
      if (saveSeq.current !== seq) return;
      setModelSave(ok ? "saved" : "error");
      if (ok) setTimeout(() => { if (saveSeq.current === seq) setModelSave("idle"); }, 1800);
    });
  }, [patch]);

  const setStep = (key: string, v: string) => saveModels(target, { aiModel: cfg.aiModel, stepModels: withStep(cfg.stepModels, key, v) });

  /** A row's „Modelle einstellen“: „Modelle“ on that account, opened and in view. */
  const showModels = (id: string) => {
    setTarget(id);
    setModelSave("idle");
    const section = document.getElementById(MODELS_ANCHOR);
    if (section instanceof HTMLDetailsElement) section.open = true;
    section?.scrollIntoView({ block: "start" });
  };

  return (
    <>
      <AdminSection id={MODELS_ANCHOR} title="Modelle" hint="Modell, Rolle, Denkstufe — alles hier" open>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-3">
          <label htmlFor="admin-model-target" className="text-[13px] font-semibold text-ink-900">Einstellungen für</label>
          <select
            id="admin-model-target"
            className={SELECT}
            value={target}
            onChange={(e) => { setTarget(e.target.value); setModelSave("idle"); }}
          >
            {/* His own account first, then the standard, then everyone else. */}
            {users.filter((u) => u.id === meId).map((u) => <option key={u.id} value={u.id}>{u.email} (ich)</option>)}
            <option value={STANDARD}>Standard für alle</option>
            {users.filter((u) => u.id !== meId).map((u) => <option key={u.id} value={u.id}>{u.email}</option>)}
          </select>
          <span role="status" className={`ml-auto text-[11px] ${modelSave === "error" ? "text-(--grade-fail-text) font-semibold" : "text-ink-400"}`}>
            {SAVE_TEXT[modelSave]}
            {modelSave === "error" && (
              <button type="button" className="ml-1.5 underline cursor-pointer" onClick={() => saveModels(target, cfg)}>Nochmal</button>
            )}
          </span>
        </div>
        <p className="text-[11px] text-ink-400 mt-1 mb-3">
          {!targetUser
            ? "Gilt für jedes Konto ohne eigene Modelle — auch für künftige. Jede Änderung wird sofort gespeichert."
            : targetUser.modelOverride
            ? "Jede Änderung wird sofort gespeichert."
            : "Folgt aktuell dem Standard für alle — die erste Änderung hier gibt diesem Konto eigene Modelle."}
        </p>
        <ModelEditor
          key={target}
          steps={steps}
          models={models}
          picks={selectable}
          hidden={hidden}
          aiModel={cfg.aiModel}
          stepModels={cfg.stepModels}
          team={!!targetUser && targetUser.conceptsOverride && targetUser.conceptEngine === "team"}
          onDefault={(v) => saveModels(target, { aiModel: v, stepModels: cfg.stepModels })}
          onStep={setStep}
        />
        <AdminAboModelsPanel
          picks={picks}
          hidden={hidden}
          onPicks={setPicks}
          onHidden={setHidden}
          levels={cfg.stepModels}
          onLevel={(model, effort) => setStep(modelEffortKey(model), effort)}
        />
      </AdminSection>

      <AdminSection title="Konten" hint="Rechte je Person" open>
        <div className="space-y-1.5 pt-3">
          {users.map((u) => (
            <AdminUserRow
              key={u.id}
              u={u}
              modelLabel={models.find((m) => m.id === u.aiModel)?.label ?? u.aiModel}
              isOpen={open === u.id}
              onToggle={() => setOpen(open === u.id ? null : u.id)}
              pill={pill[u.id]}
              post={(section, body, apply) => post(u, section, body, apply)}
              onShowModels={() => showModels(u.id)}
            />
          ))}
        </div>
      </AdminSection>
    </>
  );
}
