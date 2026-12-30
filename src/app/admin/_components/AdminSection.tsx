// One collapsible section of /admin. <details>/<summary> needs no client JS, so the server page renders it for its
// tables and the client panel (AdminModelsPanel.tsx) for „Modelle“ and „Konten“.

/**
 * Module scope on purpose: defined inside a page or panel component it would be a new component type per render
 * and remount its whole section. `id` is the anchor a link or a row's „Modelle einstellen“ scrolls to.
 */
export default function AdminSection({
  id, title, hint, open = false, children,
}: {
  id?: string;
  title: string;
  hint?: string;
  open?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details id={id} open={open} className="group scroll-mt-4 rounded-[14px] border border-(--line-soft) bg-paper-0 overflow-hidden">
      <summary className="cursor-pointer list-none px-4 py-3 flex items-center gap-2 hover:bg-(--paper-hover) transition-colors">
        <span className="text-ink-300 text-[11px] transition-transform group-open:rotate-90">▶</span>
        <span className="caps-label !text-ink-600">{title}</span>
        {hint && <span className="text-[12px] text-ink-400 ml-auto">{hint}</span>}
      </summary>
      <div className="px-4 pb-4 pt-1 border-t border-(--hairline)">{children}</div>
    </details>
  );
}
