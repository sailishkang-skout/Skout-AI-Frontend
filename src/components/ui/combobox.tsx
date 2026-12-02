"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Command } from "cmdk";
import { Check, ChevronDown, Loader2, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ComboboxOption {
  value: string;
  label: string;
  /** Second line: email, amount, domain. */
  detail?: string;
}

const GAP = 4;
const MARGIN = 12;
const MAX_HEIGHT = 340;

/**
 * A dropdown with a search box, for lists too long to scroll. Looks like `Select`.
 *
 * The caller does the searching when `onSearch` is given (the text is debounced); otherwise `options`
 * is filtered here. The list opens in the top layer, so no card, dialog or sticky bar can cover it.
 */
export function Combobox({
  value,
  onChange,
  options,
  selected,
  onSearch,
  loading,
  error,
  placeholder = "Choose…",
  searchPlaceholder = "Search…",
  emptyText = "Nothing found.",
  footer,
  disabled,
  compact,
  className,
  id,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string, option: ComboboxOption) => void;
  options: ComboboxOption[];
  /** The chosen option, when it may not be among `options` (a later search no longer returns it). */
  selected?: ComboboxOption | null;
  onSearch?: (query: string) => void;
  loading?: boolean;
  error?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** A line under the list, e.g. how many more there are. */
  footer?: React.ReactNode;
  disabled?: boolean;
  /** For toolbars: a shorter control with smaller text. */
  compact?: boolean;
  className?: string;
  id?: string;
  "aria-label": string;
}) {
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef(onSearch);
  searchRef.current = onSearch;
  // When the caller searches, results arrive later than the typing: the first of them is highlighted
  // then (cmdk would keep a highlight that is no longer listed), and Enter waits for them.
  const [highlighted, setHighlighted] = useState("");
  const [searched, setSearched] = useState("");
  const first = options[0]?.value ?? "";
  useEffect(() => setHighlighted(first), [first, searched]);
  const waiting = Boolean(onSearch) && (loading || query.trim() !== searched);

  const current = options.find((o) => o.value === value) ?? (selected?.value === value ? selected : undefined);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(
      () => {
        searchRef.current?.(query.trim());
        setSearched(query.trim());
      },
      query ? 200 : 0
    );
    return () => clearTimeout(timer);
  }, [open, query]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!open || !panel || !trigger) return;
    if (typeof panel.showPopover === "function") panel.showPopover();
    const place = () => {
      const r = trigger.getBoundingClientRect();
      const width = Math.min(Math.max(r.width, 260), window.innerWidth - 2 * MARGIN);
      const below = window.innerHeight - r.bottom - GAP - MARGIN;
      const above = r.top - GAP - MARGIN;
      const up = below < 220 && above > below;
      panel.style.width = `${width}px`;
      panel.style.left = `${Math.max(MARGIN, Math.min(r.left, window.innerWidth - width - MARGIN))}px`;
      panel.style.right = "auto";
      panel.style.maxHeight = `${Math.max(160, Math.min(MAX_HEIGHT, up ? above : below))}px`;
      panel.style.top = up ? "auto" : `${r.bottom + GAP}px`;
      panel.style.bottom = up ? `${window.innerHeight - r.top + GAP}px` : "auto";
    };
    place();
    panel.querySelector("input")?.focus();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panel.contains(target) && !trigger.contains(target)) setOpen(false);
    };
    // Only this list closes, not a dialog it may be in. On the window, capturing, to come before the dialog's own listener.
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      trigger.focus();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onEscape, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [open]);

  const show = () => {
    setQuery("");
    setOpen(true);
  };

  return (
    <div className={cn("min-w-0", className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            show();
          }
        }}
        className={cn(
          "flex h-10 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-left text-sm shadow-sm",
          "ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          "disabled:cursor-not-allowed disabled:opacity-50",
          compact && "h-8 py-1 text-xs"
        )}
      >
        <span className={cn("truncate", !current && "text-muted-foreground")}>{current?.label ?? placeholder}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      {open && (
        <div
          ref={panelRef}
          {...{ popover: "manual" }}
          className="picker-panel fixed z-[300] m-0 flex flex-col overflow-hidden p-0"
          onKeyDownCapture={(e) => {
            if (e.key === "Tab") setOpen(false);
            if (e.key === "Enter" && waiting) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
        >
          <Command
            shouldFilter={!onSearch}
            {...(onSearch ? { value: highlighted, onValueChange: setHighlighted } : {})}
            label={ariaLabel}
            className="flex min-h-0 flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b px-3">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder={searchPlaceholder}
                className="h-10 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
              {loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" aria-label="Loading" />}
            </div>
            <Command.List id={listId} className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-1">
              {error ? (
                <p role="alert" className="px-3 py-6 text-center text-sm text-destructive">
                  {error}
                </p>
              ) : (
                <>
                  {!loading && <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">{emptyText}</Command.Empty>}
                  {options.map((option) => (
                    <Command.Item
                      key={option.value}
                      value={option.value}
                      keywords={[option.label, option.detail ?? ""]}
                      onSelect={() => {
                        onChange(option.value, option);
                        setOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className="picker-option"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{option.label}</span>
                        {option.detail && <span className="block truncate text-xs text-muted-foreground">{option.detail}</span>}
                      </span>
                      {option.value === value && <Check className="h-4 w-4 shrink-0 text-primary" aria-label="Selected" />}
                    </Command.Item>
                  ))}
                </>
              )}
            </Command.List>
            {footer && <p className="shrink-0 border-t px-3 py-2 text-xs text-muted-foreground">{footer}</p>}
          </Command>
        </div>
      )}
    </div>
  );
}
