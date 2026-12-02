"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export const TOUR_KEY = "skout.workbooks_v2.tour";

/** The four steps (Workbooks PRD UX-3); each points at the toolbar button marked with its name. */
export const TOUR = [
  { target: "add-rows", title: "1. Add rows", text: "Bring in people or companies: a CSV file, a Skout list, a paste, your CRM and more. Adding rows runs nothing." },
  { target: "add-column", title: "2. Add a column", text: "Add what you want to know, such as a work email, an AI answer or a formula." },
  { target: "run", title: "3. Run", text: "Run a column when you are ready. You see what it will cost, and confirm, before anything starts. Running is for workspace owners and admins." },
  { target: "export", title: "4. Export", text: "Download your rows as CSV: all of them, the filtered ones or those you tick." },
] as const;

function seen(): boolean {
  try {
    return window.localStorage.getItem(TOUR_KEY) !== null;
  } catch {
    // Without storage it can't be remembered, so it isn't shown again and again.
    return true;
  }
}
function remember(outcome: "completed" | "dismissed") {
  try {
    window.localStorage.setItem(TOUR_KEY, outcome);
  } catch {
    /* nothing to do */
  }
}

/**
 * The first-use guide (WB2-079): a card beside each button in turn. It covers nothing else and takes no focus, so the
 * grid works as usual; once finished or dismissed it isn't shown again in this browser.
 */
export function WorkbookTour() {
  const [step, setStep] = useState<number | null>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!seen()) setStep(0);
  }, []);

  useLayoutEffect(() => {
    if (step === null) return;
    const place = () => {
      const target = document.querySelector(`[data-tour="${TOUR[step]!.target}"]`);
      if (!target) return setAt(null);
      const box = target.getBoundingClientRect();
      const width = Math.min(320, window.innerWidth - 16);
      setAt({ top: Math.max(8, Math.min(box.bottom + 8, window.innerHeight - 180)), left: Math.max(8, Math.min(box.left, window.innerWidth - width - 8)) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [step]);

  const finish = (outcome: "completed" | "dismissed") => {
    remember(outcome);
    setStep(null);
  };
  if (step === null) return null;
  const current = TOUR[step]!;
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Workbook guide"
      className="fixed z-[150] w-80 max-w-[calc(100vw-1rem)] space-y-2 rounded-lg border border-primary bg-background p-4 text-sm shadow-xl"
      style={at ?? { bottom: 16, left: 16 }}
      onKeyDown={(e) => e.key === "Escape" && finish("dismissed")}
    >
      <div aria-live="polite" className="space-y-1">
        <p className="font-semibold">{current.title}</p>
        <p>{current.text}</p>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => finish("dismissed")}>
          Skip guide
        </Button>
        <span className="flex gap-2">
          {step > 0 ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          ) : null}
          <Button type="button" size="sm" onClick={() => (step === TOUR.length - 1 ? finish("completed") : setStep(step + 1))}>
            {step === TOUR.length - 1 ? "Done" : "Next"}
          </Button>
        </span>
      </div>
    </div>
  );
}
