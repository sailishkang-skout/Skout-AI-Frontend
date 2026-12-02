"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { ActiveTab } from "./active-tab";
import { ArchivedTab } from "./archived-tab";
import { DeletedTab } from "./deleted-tab";

export type Tab = "active" | "archived" | "deleted";

/** The Workbooks V2 list (WB2-070): live workbooks, the older ones archived, and recently deleted ones. */
export function WorkbookList({ canEdit, mayEdit = canEdit, onOpen, initialTab = "active" }: { canEdit: boolean; mayEdit?: boolean; onOpen: (workbookId: string) => void; initialTab?: Exclude<Tab, "deleted"> }) {
  // Restoring needs edit access, so the deleted ones are listed only for those who have it.
  const tabs: Array<{ id: Tab; label: string }> = [{ id: "active", label: "Workbooks" }, { id: "archived", label: "Archived workbooks" }, ...(mayEdit ? [{ id: "deleted" as const, label: "Recently deleted" }] : [])];
  const [tab, setTab] = useState<Tab>(initialTab);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const move = (event: KeyboardEvent, from: number) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (from + step + tabs.length) % tabs.length;
    setTab(tabs[next]!.id);
    buttons.current[next]?.focus();
  };
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Which workbooks" className="flex flex-wrap gap-1 border-b">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => void (buttons.current[i] = el)}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="workbooks-panel"
            tabIndex={tab === t.id ? 0 : -1}
            className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-selected:border-primary aria-selected:text-foreground"
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => move(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="workbooks-panel" aria-labelledby={`tab-${tab}`}>
        {tab === "active" ? <ActiveTab canEdit={canEdit} onOpen={onOpen} /> : tab === "archived" ? <ArchivedTab canEdit={canEdit} /> : <DeletedTab canRestore={canEdit} />}
      </div>
    </div>
  );
}
