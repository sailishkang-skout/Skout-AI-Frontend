"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addProspectNav } from "@/components/workspace/nav-config";

/** "Add" on Search and Lists: add one person, or import a file. */
export function AddProspectsMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Button type="button" variant="outline" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Plus className="h-4 w-4" aria-hidden />
        Add
      </Button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-1 w-48 overflow-hidden rounded-lg border bg-popover py-1 shadow-lg">
          {addProspectNav.map((item) => (
            <Link key={item.href} href={item.href} role="menuitem" data-tour={item.tourId} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-accent">
              {item.icon && <item.icon className="h-4 w-4 text-muted-foreground" />}
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
