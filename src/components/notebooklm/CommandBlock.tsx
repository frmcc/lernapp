"use client";
// CommandBlock: a copyable shell command in the NotebookLM panels (status fix steps, the wrapper update).

import { ClipboardIcon, CheckIcon } from "@heroicons/react/24/outline";

export function CommandBlock({ cmd, copied, onCopy }: { cmd: string; copied: boolean; onCopy: () => void }) {
  return (
    <div className="relative group/cmd">
      <pre className="text-[11px] font-mono text-ink-700 bg-paper-0 border border-(--hairline-card) rounded-lg px-3 py-2.5 pr-10 overflow-x-auto custom-scrollbar whitespace-pre">
        {cmd}
      </pre>
      <button
        onClick={onCopy}
        aria-label="Copy"
        className="absolute top-2 right-2 w-6 h-6 flex items-center justify-center rounded-md text-ink-400 hover:text-ink-900 hover:bg-(--hairline) transition-colors cursor-pointer"
      >
        {/* The icon cross-pops instead of a hard swap. */}
        <span className="grid w-3.5 h-3.5">
          <ClipboardIcon className={`[grid-area:1/1] w-3.5 h-3.5 transition-[opacity,scale] duration-150 ${copied ? "opacity-0 scale-50" : ""}`} strokeWidth={1.8} />
          <CheckIcon className={`[grid-area:1/1] w-3.5 h-3.5 text-(--grade-pass-accent) transition-[opacity,scale] duration-150 ${copied ? "" : "opacity-0 scale-50"}`} strokeWidth={2.4} />
        </span>
      </button>
    </div>
  );
}
