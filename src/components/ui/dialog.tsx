"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const FOCUSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]';

/** What Tab stops at inside the dialog, in order. A group of radio buttons is one stop: the chosen one. */
function tabStops(panel: HTMLElement): HTMLElement[] {
  const all = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.matches(":disabled") && el.tabIndex >= 0 && !el.closest("[hidden], [inert]"));
  return all.filter((el) => {
    if (!(el instanceof HTMLInputElement) || el.type !== "radio" || el.checked) return true;
    return !all.some((other) => other instanceof HTMLInputElement && other.type === "radio" && other.name === el.name && other.checked);
  });
}

/** Open dialogs, oldest first: only the one on top keeps the keyboard. */
const stack: HTMLElement[] = [];

/** Centered modal. Used for all CRM entity create/edit forms; other areas of the app
 * still use the slide-over `Sheet` for full entity forms. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const [mounted, setMounted] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  // Noted while rendering, before anything inside the dialog can take the focus (an autoFocus field does on commit).
  if (!open) opener.current = null;
  else if (!opener.current && typeof document !== "undefined" && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;

  useEffect(() => {
    setMounted(true);
  }, []);

  // A modal keeps the keyboard: focus moves into it, Tab stays inside, and closing it goes back to where it was opened.
  useEffect(() => {
    const box = panel.current;
    if (!open || !mounted || !box) return;
    const from = opener.current;
    stack.push(box);
    if (!box.contains(document.activeElement)) box.focus();
    const onTab = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || stack[stack.length - 1] !== box) return;
      const stops = tabStops(box);
      const first = stops[0];
      const last = stops[stops.length - 1];
      const at = document.activeElement;
      // Also covers focus lost to the page, as when the button that had it is replaced.
      const outside = !box.contains(at);
      const next = !first ? box : e.shiftKey ? (outside || at === first || at === box ? last : null) : outside || at === last ? first : null;
      if (!next) return;
      e.preventDefault();
      next.focus();
    };
    document.addEventListener("keydown", onTab);
    return () => {
      document.removeEventListener("keydown", onTab);
      stack.splice(stack.indexOf(box), 1);
      if (from?.isConnected) from.focus();
    };
  }, [open, mounted]);

  // The button that had the focus may be replaced or disabled by what it did: keep the focus in the dialog, not the page.
  useEffect(() => {
    const box = panel.current;
    const at = document.activeElement;
    if (open && box && stack[stack.length - 1] === box && (at === document.body || (box.contains(at) && at?.matches(":disabled")))) box.focus();
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <>
      <button
        type="button"
        className="fixed inset-0 z-[200] bg-black/45"
        aria-label="Close dialog"
        onClick={onClose}
      />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        className={cn(
          "fixed left-1/2 top-1/2 z-[201] w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-popover shadow-[0_22px_44px_-18px_rgba(28,20,12,0.42)]",
          className
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b px-4 py-4">
          <div className="min-w-0">
            <h2 id="dialog-title" className="font-serif text-2xl font-normal leading-tight">
              {title}
            </h2>
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-4 py-4">{children}</div>
      </div>
    </>,
    document.body
  );
}
