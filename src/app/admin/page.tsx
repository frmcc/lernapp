import Link from "next/link";
import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isAdminEmail } from "@/lib/access/admin";
import { MARGIN } from "@/lib/billing/metering";
import { TOKENS_PER_CREDIT } from "@/lib/billing/billing";
import { PIPELINE_STEPS, parseStepModels } from "@/lib/llm/step-models";
import { getGlobalConfig, DEFAULT_MODEL } from "@/lib/llm/model-resolution";
import AdminModelsPanel from "@/app/admin/_components/AdminModelsPanel";
import AdminCliLoginsPanel from "@/app/admin/_components/AdminCliLoginsPanel";
import Section from "@/app/admin/_components/AdminSection";
import { geminiCliBuiltinSource } from "@/lib/llm/gemini-cli-agent";
import { parseAboModels, parseHiddenModels } from "@/lib/llm/gemini-cli-exact";
import { geminiCliLoginsView } from "@/lib/llm/gemini-cli-logins-view";

export const dynamic = "force-dynamic";

/**
 * Owner-only operations panel (/admin, gated by ADMIN_EMAILS):
 * who is registered, every metered AI call with its token counts, credit
 * purchases, and the realized margin — all filterable by timeframe.
 * Server-rendered; the timeframe chips are plain links and the custom range is
 * a GET form. The only client JS is its two panels: AdminModelsPanel (the
 * sections „Modelle“ and „Konten“, which share their state) and AdminCliLoginsPanel.
 */

const RANGES: Record<string, { label: string; ms: number | null }> = {
  "24h": { label: "24 h", ms: 24 * 60 * 60 * 1000 },
  "7d": { label: "7 days", ms: 7 * 24 * 60 * 60 * 1000 },
  "30d": { label: "30 days", ms: 30 * 24 * 60 * 60 * 1000 },
  "90d": { label: "90 days", ms: 90 * 24 * 60 * 60 * 1000 },
  all: { label: "All time", ms: null },
};

function resolveWindow(range: string | undefined, from: string | undefined, to: string | undefined): { gte?: Date; lte?: Date; label: string; range: string } {
  if (from || to) {
    const gte = from ? new Date(`${from}T00:00:00`) : undefined;
    const lte = to ? new Date(`${to}T23:59:59.999`) : undefined;
    if ((!gte || !isNaN(gte.getTime())) && (!lte || !isNaN(lte.getTime()))) {
      return { gte, lte, label: `${from || "…"} → ${to || "today"}`, range: "custom" };
    }
  }
  const key = range && RANGES[range] ? range : "30d";
  const ms = RANGES[key].ms;
  return { gte: ms === null ? undefined : new Date(Date.now() - ms), label: RANGES[key].label, range: key };
}

const usd = (microDollars: number) =>
  `$${(microDollars / 1_000_000).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money = (cents: number, currency: string) =>
  `${(cents / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency.toUpperCase()}`;
const num = (n: number) => n.toLocaleString("en-GB");
const dt = (d: Date) => d.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (!isAdminEmail(session.user.email)) redirect("/");

  const { range, from, to } = await searchParams;
  const win = resolveWindow(range, from, to);
  const createdAt = win.gte || win.lte ? { ...(win.gte ? { gte: win.gte } : {}), ...(win.lte ? { lte: win.lte } : {}) } : undefined;
  const windowWhere = createdAt ? { createdAt } : {};

  const [users, spendAgg, grantAgg, actionAgg, modelAgg, lastCallAgg, purchaseAgg, currencyAgg, purchases, recentCalls, appConfigs, globalConfig, cliLogins] = await Promise.all([
    prisma.user.findMany({
      select: { id: true, email: true, name: true, createdAt: true, tokenBalance: true, plan: true },
      orderBy: { createdAt: "asc" },
    }),
    // Charged usage in the window (positive rows; negative rows are grants).
    prisma.tokenUsageLog.groupBy({
      by: ["userId"],
      where: { ...windowWhere, creditsDeducted: { gt: 0 } },
      _sum: { inputTokens: true, outputTokens: true, creditsDeducted: true },
      _count: { _all: true },
    }),
    // Grants only — negative creditsDeducted alone also matches refunds, and
    // its UNIT differs between legacy grant rows (user-facing credits) and
    // current ones (micro-dollar tokens). The action string encodes the
    // credit amount identically in both generations, so it is the source of
    // truth (parsed below).
    prisma.tokenUsageLog.findMany({
      where: { ...windowWhere, action: { startsWith: "manual_grant:" } },
      select: { userId: true, action: true },
    }),
    prisma.tokenUsageLog.groupBy({
      by: ["userId", "action"],
      where: { ...windowWhere, creditsDeducted: { gt: 0 } },
      _sum: { inputTokens: true, outputTokens: true, creditsDeducted: true },
      _count: { _all: true },
    }),
    prisma.tokenUsageLog.groupBy({
      by: ["model"],
      where: { ...windowWhere, creditsDeducted: { gt: 0 } },
      _sum: { inputTokens: true, outputTokens: true, creditsDeducted: true },
      _count: { _all: true },
    }),
    prisma.tokenUsageLog.groupBy({
      by: ["userId"],
      _max: { createdAt: true },
    }),
    prisma.creditPurchase.groupBy({
      by: ["userId"],
      where: windowWhere,
      _sum: { amountCents: true, credits: true },
      _count: { _all: true },
    }),
    // Per-currency revenue from an UNCAPPED aggregate — the capped `purchases`
    // list (take:50) undercounts and can mislabel a cross-currency cent sum.
    prisma.creditPurchase.groupBy({
      by: ["currency"],
      where: windowWhere,
      _sum: { amountCents: true, credits: true },
    }),
    prisma.creditPurchase.findMany({
      where: windowWhere,
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { user: { select: { email: true } } },
    }),
    prisma.tokenUsageLog.findMany({
      where: windowWhere,
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { user: { select: { email: true } } },
    }),
    // Per-user model config (for the model editor) + the global non-VIP defaults.
    prisma.appConfig.findMany({ select: { userId: true, aiModel: true, stepModels: true, modelOverride: true, studyProfile: true, notebookLmOverride: true, chemOverride: true, scribbleOverride: true, subscriptionOnlyOverride: true, dailyReadingOverride: true, uniPortalOverride: true, conceptsOverride: true, conceptEngine: true } }),
    getGlobalConfig(),
    // The Gemini-Abo login pool — token-free, and never throws (an unreadable
    // table comes back as `unavailable` rather than taking the page down).
    geminiCliLoginsView(geminiCliBuiltinSource()),
  ]);

  // Per-user model editor rows (VIP status + effective config).
  const cfgByUser = new Map(appConfigs.map((c) => [c.userId, c]));
  const modelUserRows = users.map((u) => {
    const c = cfgByUser.get(u.id);
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      plan: u.plan,

      aiModel: c?.aiModel || DEFAULT_MODEL,
      stepModels: parseStepModels(c?.stepModels),
      modelOverride: c?.modelOverride ?? false,
      studyProfile: c?.studyProfile ?? "universal",
      notebookLmOverride: c?.notebookLmOverride ?? false,
      chemOverride: c?.chemOverride ?? false,
      scribbleOverride: c?.scribbleOverride ?? false,
      subscriptionOnlyOverride: c?.subscriptionOnlyOverride ?? false,
      dailyReadingOverride: c?.dailyReadingOverride ?? false,
      uniPortalOverride: c?.uniPortalOverride ?? false,
      conceptsOverride: c?.conceptsOverride ?? false,
      // accessFor's rule: only the exact "team" leaves the ladder.
      conceptEngine: c?.conceptEngine === "team" ? ("team" as const) : ("ladder" as const),
    };
  });
  const initialGlobal = { aiModel: globalConfig.nonVipAiModel, stepModels: parseStepModels(globalConfig.nonVipStepModels) };
  const aboPicks = parseAboModels(globalConfig.aboModels);
  const hiddenModels = parseHiddenModels(globalConfig.aboModels);
  const stepDefs = PIPELINE_STEPS.map((s) => ({ key: s.key, label: s.de }));

  const spendByUser = new Map(spendAgg.map((r) => [r.userId, r]));
  // Positive credit totals per user, parsed from "manual_grant:{credits}".
  const grantsByUser = new Map<string, number>();
  for (const g of grantAgg) {
    const cr = parseInt(g.action.slice("manual_grant:".length), 10);
    if (Number.isFinite(cr) && cr > 0) grantsByUser.set(g.userId, (grantsByUser.get(g.userId) ?? 0) + cr);
  }
  const purchasesByUser = new Map(purchaseAgg.map((r) => [r.userId, r]));
  const lastCallByUser = new Map(lastCallAgg.map((r) => [r.userId, r._max.createdAt]));
  const actionsByUser = new Map<string, typeof actionAgg>();
  for (const row of actionAgg) {
    const list = actionsByUser.get(row.userId) ?? [];
    list.push(row);
    actionsByUser.set(row.userId, list);
  }
  for (const list of actionsByUser.values()) {
    list.sort((a, b) => (b._sum.creditsDeducted ?? 0) - (a._sum.creditsDeducted ?? 0));
  }

  // ── Window totals ──────────────────────────────────────────────────────────
  const burned = spendAgg.reduce((s, r) => s + (r._sum.creditsDeducted ?? 0), 0); // micro-$
  const calls = spendAgg.reduce((s, r) => s + r._count._all, 0);
  const estCogs = burned / MARGIN; // deduction = list cost × MARGIN, so cost = deduction / MARGIN
  // Per-currency revenue from the UNCAPPED aggregate (not the take:50 slice).
  const revenueByCurrency = new Map<string, number>();
  for (const r of currencyAgg) {
    revenueByCurrency.set(r.currency, (revenueByCurrency.get(r.currency) ?? 0) + (r._sum.amountCents ?? 0));
  }
  const revenueTotal = currencyAgg.reduce((s, r) => s + (r._sum.amountCents ?? 0), 0);
  const creditsSold = currencyAgg.reduce((s, r) => s + (r._sum.credits ?? 0), 0);
  const activeUsers = spendAgg.length;

  const chip = (active: boolean) =>
    `inline-flex items-center h-8 px-3.5 rounded-full border text-[13px] font-semibold transition-colors ${
      active ? "bg-ink-900 text-(--paper-0) border-transparent" : "bg-paper-0 text-ink-600 border-(--line-soft) hover:text-ink-900"
    }`;

  const card = "rounded-[14px] border border-(--line-soft) bg-paper-0 p-4";
  // 16px on phones (iOS zooms into smaller fields) and the app's focus ring.
  const dateField = `h-8 min-w-0 px-2.5 rounded-full border text-base sm:text-[13px] bg-paper-0 outline-none transition-[border-color,box-shadow] focus:border-(--focus-ring) focus:shadow-[0_0_0_3px_var(--focus-halo)] ${win.range === "custom" ? "border-(--accent-border)" : "border-(--line-soft)"}`;
  const th = "text-left text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400 px-3 py-2 whitespace-nowrap";
  const td = "px-3 py-2.5 text-[13px] text-ink-900 align-top";

  return (
    <div className="min-h-screen bg-(--background) text-ink-900 px-4 sm:px-8 py-8">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-[26px]" style={{ fontWeight: 520 }}>Admin</h1>
            <p className="text-[13px] text-ink-400 mt-0.5">
              {session.user.email} · Zeitraum: {win.label}
            </p>
          </div>
          <Link href="/" className="text-[13px] font-semibold text-ink-600 hover:text-ink-900 transition-colors">← Back to app</Link>
        </div>

        {/* Timeframe picker — plain links + a GET form (no client JS) */}
        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(RANGES).map(([key, r]) => (
            <a key={key} href={`/admin?range=${key}`} className={chip(win.range === key)}>{r.label}</a>
          ))}
          <form method="GET" action="/admin" className="flex flex-wrap items-center gap-2 ml-1">
            <input type="date" name="from" aria-label="From" defaultValue={from} className={dateField} />
            <span className="text-ink-400 text-xs">→</span>
            <input type="date" name="to" aria-label="To" defaultValue={to} className={dateField} />
            <button type="submit" className={chip(win.range === "custom")}>Apply</button>
          </form>
        </div>

        {/* Summary cards — the four numbers worth seeing without a click. */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className={card}>
            <p className="caps-label mb-1.5">Revenue</p>
            <p className="text-[20px] tnum" style={{ fontWeight: 650 }}>
              {revenueByCurrency.size > 1
                ? [...revenueByCurrency.entries()].map(([c, v]) => money(v, c)).join(" + ")
                : money(revenueTotal, [...revenueByCurrency.keys()][0] ?? "eur")}
            </p>
            <p className="text-[11px] text-ink-400 mt-1 tnum">{num(creditsSold)} credits sold</p>
          </div>
          <div className={card}>
            <p className="caps-label mb-1.5">Usage billed</p>
            <p className="text-[20px] tnum" style={{ fontWeight: 650 }}>{usd(burned)}</p>
            <p className="text-[11px] text-ink-400 mt-1 tnum">{num(Math.round(burned / TOKENS_PER_CREDIT))} credits burned</p>
          </div>
          <div className={card}>
            <p className="caps-label mb-1.5">Est. API cost</p>
            <p className="text-[20px] tnum" style={{ fontWeight: 650 }}>{usd(estCogs)}</p>
            <p className="text-[11px] text-ink-400 mt-1 tnum">markup {usd(burned - estCogs)}</p>
          </div>
          <div className={card}>
            <p className="caps-label mb-1.5">AI calls</p>
            <p className="text-[20px] tnum" style={{ fontWeight: 650 }}>{num(calls)}</p>
            <p className="text-[11px] text-ink-400 mt-1 tnum">{activeUsers} active user{activeUsers === 1 ? "" : "s"}</p>
          </div>
        </div>

        <Section title="Nutzung nach Modell" hint={`${modelAgg.length} Modell${modelAgg.length === 1 ? "" : "e"}`}>
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-sm">
              <thead className="border-b border-(--hairline)">
                <tr>
                  <th className={th}>Model</th>
                  <th className={th}>Calls</th>
                  <th className={th}>Tokens in</th>
                  <th className={th}>Tokens out</th>
                  <th className={th}>Billed</th>
                </tr>
              </thead>
              <tbody>
                {modelAgg.length === 0 && (
                  <tr><td className={`${td} text-ink-400`} colSpan={5}>Keine abgerechneten Aufrufe in diesem Zeitraum.</td></tr>
                )}
                {modelAgg
                  .sort((a, b) => (b._sum.creditsDeducted ?? 0) - (a._sum.creditsDeducted ?? 0))
                  .map((m) => (
                    <tr key={m.model ?? "flat"} className="border-b border-(--hairline) last:border-b-0">
                      <td className={`${td} font-medium`}>{m.model ?? "flat-rate / legacy"}</td>
                      <td className={`${td} tnum`}>{num(m._count._all)}</td>
                      <td className={`${td} tnum`}>{num(m._sum.inputTokens ?? 0)}</td>
                      <td className={`${td} tnum`}>{num(m._sum.outputTokens ?? 0)}</td>
                      <td className={`${td} tnum`}>{usd(m._sum.creditsDeducted ?? 0)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="Nutzer" hint={`${users.length}`} open>
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-sm">
              <thead className="border-b border-(--hairline)">
                <tr>
                  <th className={th}>User</th>
                  <th className={th}>Joined</th>
                  <th className={th}>Balance</th>
                  <th className={th}>Bought</th>
                  <th className={th}>Calls</th>
                  <th className={th}>Tokens in / out</th>
                  <th className={th}>Billed</th>
                  <th className={th}>Last call</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const spend = spendByUser.get(u.id);
                  const bought = purchasesByUser.get(u.id);
                  const grants = grantsByUser.get(u.id) ?? 0;
                  const lastCall = lastCallByUser.get(u.id);
                  const actions = actionsByUser.get(u.id) ?? [];
                  return (
                    <tr key={u.id} className="border-b border-(--hairline) last:border-b-0">
                      <td className={td}>
                        <details>
                          <summary className="cursor-pointer list-none">
                            <span className="font-medium">{u.email}</span>
                            {u.name && <span className="text-ink-400"> · {u.name}</span>}
                            {actions.length > 0 && <span className="text-(--accent-text-strong) text-[11px] ml-1.5">▾ {actions.length} action type{actions.length === 1 ? "" : "s"}</span>}
                          </summary>
                          {actions.length > 0 && (
                            <div className="mt-2.5 mb-1 rounded-[10px] border border-(--hairline) overflow-hidden">
                              <table className="w-full text-[12px]">
                                <thead className="bg-(--paper-hover)">
                                  <tr>
                                    <th className={`${th} !py-1.5`}>Action</th>
                                    <th className={`${th} !py-1.5`}>Calls</th>
                                    <th className={`${th} !py-1.5`}>In</th>
                                    <th className={`${th} !py-1.5`}>Out</th>
                                    <th className={`${th} !py-1.5`}>Billed</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {actions.map((a) => (
                                    <tr key={a.action} className="border-t border-(--hairline)">
                                      <td className="px-3 py-1.5">{a.action}</td>
                                      <td className="px-3 py-1.5 tnum">{num(a._count._all)}</td>
                                      <td className="px-3 py-1.5 tnum">{num(a._sum.inputTokens ?? 0)}</td>
                                      <td className="px-3 py-1.5 tnum">{num(a._sum.outputTokens ?? 0)}</td>
                                      <td className="px-3 py-1.5 tnum">{usd(a._sum.creditsDeducted ?? 0)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </details>
                      </td>
                      <td className={`${td} tnum whitespace-nowrap`}>{u.createdAt.toLocaleDateString("en-GB")}</td>
                      <td className={`${td} tnum whitespace-nowrap`}>
                        {num(Math.round(u.tokenBalance / TOKENS_PER_CREDIT))} cr
                        {grants > 0 && <span className="block text-[10px] text-(--accent-text-strong)">+{num(grants)} cr granted</span>}
                      </td>
                      <td className={`${td} tnum whitespace-nowrap`}>
                        {bought ? (
                          <>
                            {money(bought._sum.amountCents ?? 0, "eur")}
                            <span className="block text-[10px] text-ink-400">{num(bought._sum.credits ?? 0)} cr · {bought._count._all}×</span>
                          </>
                        ) : (
                          <span className="text-ink-300">—</span>
                        )}
                      </td>
                      <td className={`${td} tnum`}>{spend ? num(spend._count._all) : <span className="text-ink-300">—</span>}</td>
                      <td className={`${td} tnum whitespace-nowrap`}>
                        {spend ? `${num(spend._sum.inputTokens ?? 0)} / ${num(spend._sum.outputTokens ?? 0)}` : <span className="text-ink-300">—</span>}
                      </td>
                      <td className={`${td} tnum whitespace-nowrap`}>{spend ? usd(spend._sum.creditsDeducted ?? 0) : <span className="text-ink-300">—</span>}</td>
                      <td className={`${td} tnum whitespace-nowrap text-ink-600`}>{lastCall ? dt(lastCall) : <span className="text-ink-300">never</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-ink-400 mt-2">
            Gekauft / Aufrufe / Tokens / Abgerechnet gelten für den gewählten Zeitraum; Guthaben und Beitritt sind aktuell. Einen Nutzer aufklappen für die Aufschlüsselung je Aktion.
          </p>
        </Section>

        {/* Two sections, „Modelle“ and „Konten“, from one client panel: they share the accounts' state. */}
        <AdminModelsPanel
          steps={stepDefs}
          initialPicks={aboPicks}
          initialHidden={hiddenModels}
          initialGlobal={initialGlobal}
          initialUsers={modelUserRows}
          meId={users.find((u) => u.email === session.user?.email)?.id ?? null}
        />

        {/* Static hint on purpose: a count here is rendered once per page load
            and would go stale the moment the panel adds or pauses a login. */}
        <Section title="Gemini-Abo-Logins" hint="Module wechseln sich ab" open>
          <AdminCliLoginsPanel initial={cliLogins} />
        </Section>

        <Section title="Käufe" hint={`${purchases.length}${purchases.length === 50 ? "+" : ""} im Zeitraum`}>
          <div className="overflow-x-auto -mx-1">
              <table className="w-full text-sm">
                <thead className="border-b border-(--hairline)">
                  <tr>
                    <th className={th}>When</th>
                    <th className={th}>User</th>
                    <th className={th}>Pack</th>
                    <th className={th}>Credits</th>
                    <th className={th}>Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.length === 0 && (
                    <tr><td className={`${td} text-ink-400`} colSpan={5}>No purchases in this window. (The ledger records checkouts from today onwards.)</td></tr>
                  )}
                  {purchases.map((p) => (
                    <tr key={p.id} className="border-b border-(--hairline) last:border-b-0">
                      <td className={`${td} tnum whitespace-nowrap`}>{dt(p.createdAt)}</td>
                      <td className={td}>{p.user.email}</td>
                      <td className={td}>{p.tier ?? "—"}</td>
                      <td className={`${td} tnum`}>{num(p.credits)}</td>
                      <td className={`${td} tnum whitespace-nowrap`}>{money(p.amountCents, p.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
          </div>
        </Section>

        <Section title="Letzte abgerechnete Aufrufe" hint={`${recentCalls.length}`}>
          <div className="overflow-x-auto -mx-1">
              <table className="w-full text-sm">
                <thead className="border-b border-(--hairline)">
                  <tr>
                    <th className={th}>When</th>
                    <th className={th}>User</th>
                    <th className={th}>Action</th>
                    <th className={th}>In / out</th>
                    <th className={th}>Billed</th>
                  </tr>
                </thead>
                <tbody>
                  {recentCalls.length === 0 && (
                    <tr><td className={`${td} text-ink-400`} colSpan={5}>No calls in this window.</td></tr>
                  )}
                  {recentCalls.map((c) => (
                    <tr key={c.id} className="border-b border-(--hairline) last:border-b-0">
                      <td className={`${td} tnum whitespace-nowrap`}>{dt(c.createdAt)}</td>
                      <td className={td}>{c.user.email}</td>
                      <td className={td}>
                        {c.action}
                        {c.model && <span className="block text-[10px] text-ink-400">{c.model}</span>}
                      </td>
                      <td className={`${td} tnum whitespace-nowrap`}>{num(c.inputTokens)} / {num(c.outputTokens)}</td>
                      <td className={`${td} tnum whitespace-nowrap`}>
                        {c.creditsDeducted < 0
                          ? (c.action.startsWith("manual_grant:")
                              // Credit amount from the action string — legacy rows
                              // stored creditsDeducted in credits, current ones in
                              // micro-dollar tokens; the action is unit-stable.
                              ? <span className="text-(--accent-text-strong)">grant +{num(parseInt(c.action.slice("manual_grant:".length), 10) || 0)} cr</span>
                              // Any other negative row is a refund in micro-dollars
                              // (e.g. grade-concurrency-refund) — never a grant.
                              : <span className="text-(--accent-text-strong)">refund {usd(-c.creditsDeducted)}</span>)
                          : usd(c.creditsDeducted)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
          </div>
        </Section>
      </div>
    </div>
  );
}
