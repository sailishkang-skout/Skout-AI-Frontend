"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MARGIN = 8;

/** How far to move a panel sideways so that it stays on the screen. */
export function nudge(left: number, right: number, width: number): number {
  if (right > width - MARGIN) return Math.max(width - MARGIN - right, MARGIN - left);
  return left < MARGIN ? MARGIN - left : 0;
}

/**
 * A button with a panel under it. Escape or a click elsewhere closes it and focus returns to the button. `open` and
 * `onOpen` let something else open it, such as a column's heading.
 */
export function Popover({
  label,
  icon,
  name,
  children,
  open: controlled,
  onOpen,
  className,
}: {
  label: ReactNode;
  icon?: ReactNode;
  /** What a screen reader calls the panel. */
  name: string;
  children: ReactNode | ((close: () => void) => ReactNode);
  open?: boolean;
  onOpen?: (open: boolean) => void;
  className?: string;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const set = (next: boolean) => (onOpen ?? setOwn)(next);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    if (!open || !panel.current) return setShift(0);
    // Measured where it would be without any shift.
    panel.current.style.transform = "";
    const box = panel.current.getBoundingClientRect();
    const next = nudge(box.left, box.right, document.documentElement.clientWidth);
    panel.current.style.transform = next ? `translateX(${next}px)` : "";
    setShift(next);
  }, [open]);
  const close = () => {
    set(false);
    button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) set(false);
    };
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  });

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <Button ref={button} type="button" size="sm" variant="outline" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => set(!open)}>
        {icon}
        {label}
      </Button>
      {open ? (
        <div
          ref={panel}
          id={id}
          role="group"
          aria-label={name}
          style={shift ? { transform: `translateX(${shift}px)` } : undefined}
          className={cn("absolute left-0 z-30 mt-1 w-80 max-w-[calc(100vw-1rem)] rounded-md border border-border bg-background p-3 text-sm shadow-md", className)}
        >
          {typeof children === "function" ? children(close) : children}
        </div>
      ) : null}
    </div>
  );
}
