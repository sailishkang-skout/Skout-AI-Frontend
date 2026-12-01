"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useColumnForm } from "./column-form";

/**
 * The AI prompt (WB2-074): ordinary text, with columns put in from a list, opened by “Insert column” or by typing “/”.
 * They read as `«Column name»`; nobody types an id.
 */
export function PromptEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { options } = useColumnForm();
  const area = useRef<HTMLTextAreaElement>(null);
  const [picking, setPicking] = useState<{ from: number; to: number; slash: boolean } | null>(null);
  const [search, setSearch] = useState("");
  const found = options.filter((o) => o.label.toLowerCase().includes(search.trim().toLowerCase()));

  const open = (slash: boolean) => {
    const at = area.current;
    setSearch("");
    setPicking({ from: at?.selectionStart ?? value.length, to: at?.selectionEnd ?? value.length, slash });
  };
  const place = (text: string) => {
    if (!picking) return;
    onChange(value.slice(0, picking.from) + text + value.slice(picking.to));
    const caret = picking.from + text.length;
    setPicking(null);
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(caret, caret);
    });
  };
  /** Closing a list opened with “/” leaves the “/” that was typed. */
  const close = () => (picking?.slash ? place("/") : (setPicking(null), area.current?.focus()));

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "/") return;
    const before = value[(event.currentTarget.selectionStart ?? 0) - 1];
    // A “/” inside a word or web address is just a “/”.
    if (before !== undefined && !/\s/.test(before)) return;
    event.preventDefault();
    open(true);
  };
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      return close();
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("input, [role=option]"));
    const next = items.indexOf(document.activeElement as HTMLElement) + (event.key === "ArrowDown" ? 1 : -1);
    items[(next + items.length) % items.length]?.focus();
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="ai-prompt" className="font-medium">
          Prompt
        </label>
        <Button type="button" size="sm" variant="outline" disabled={!options.length} onClick={() => open(false)}>
          Insert column
        </Button>
      </div>
      <textarea
        id="ai-prompt"
        ref={area}
        rows={5}
        maxLength={8000}
        className="w-full rounded-md border border-input bg-background px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKey}
      />
      <p className="text-xs text-muted-foreground">Type “/” to put in a column.</p>
      {picking ? (
        <div className="space-y-1 rounded-md border bg-background p-2 shadow-md" onKeyDown={move}>
          <Input
            autoFocus
            aria-label="Find a column"
            placeholder="Find a column"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (found[0]) place(`«${found[0].token}»`);
            }}
          />
          <ul role="listbox" aria-label="Columns" className="max-h-40 overflow-y-auto">
            {found.map((o) => (
              <li key={o.key}>
                <button type="button" role="option" aria-selected="false" className="w-full rounded px-2 py-1 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none" onClick={() => place(`«${o.token}»`)}>
                  {o.label}
                </button>
              </li>
            ))}
          </ul>
          {found.length ? null : <p className="text-muted-foreground">No column matches.</p>}
          <Button type="button" size="sm" variant="ghost" onClick={close}>
            Close list
          </Button>
        </div>
      ) : null}
    </div>
  );
}
