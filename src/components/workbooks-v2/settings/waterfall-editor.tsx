"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { move, stepKey, type OwnKeySource, type Step } from "@/lib/workbooks-v2-settings";

/**
 * The order a column's sources are tried in (WB2-075): Skout data as one block, and the workspace's own provider keys
 * by name, each on or off, dragged or moved with the arrow buttons. Which of Skout's sources are inside the block is
 * never told to the browser.
 */
export function WaterfallEditor({ steps, connected, onChange }: { steps: Step[]; connected: OwnKeySource[]; onChange: (steps: Step[]) => void }) {
  const [dragging, setDragging] = useState<number | null>(null);
  const name = (step: Step) => (step.source === "skout" ? "Skout data" : (connected.find((c) => c.provider === step.provider)?.name ?? step.provider));
  const missing = (step: Step) => step.source === "own_key" && !connected.some((c) => c.provider === step.provider);
  return (
    <fieldset className="space-y-2">
      <legend className="font-medium">Where to look, in order</legend>
      <p className="text-muted-foreground">Sources are tried from the top until one returns a value that passes the quality rule.</p>
      <ol className="space-y-1">
        {steps.map((step, i) => (
          <li
            key={stepKey(step)}
            draggable
            onDragStart={() => setDragging(i)}
            onDragEnd={() => setDragging(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragging !== null) onChange(move(steps, dragging, i));
              setDragging(null);
            }}
            className={`flex items-center gap-2 rounded-md border px-2 py-1 ${step.source === "skout" ? "bg-muted" : ""} ${dragging === i ? "opacity-50" : ""}`}
          >
            <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground" aria-hidden />
            <label className="flex min-w-0 flex-1 items-center gap-2">
              <input type="checkbox" checked={step.enabled} onChange={(e) => onChange(steps.map((s, at) => (at === i ? { ...s, enabled: e.target.checked } : s)))} />
              <span className="truncate font-medium">{name(step)}</span>
              <span className="text-xs text-muted-foreground">{step.source === "own_key" ? (missing(step) ? "your key (not connected: skipped)" : "your key") : ""}</span>
            </label>
            <Button type="button" size="sm" variant="ghost" aria-label={`Move ${name(step)} earlier`} disabled={i === 0} onClick={() => onChange(move(steps, i, i - 1))}>
              <ArrowUp aria-hidden />
            </Button>
            <Button type="button" size="sm" variant="ghost" aria-label={`Move ${name(step)} later`} disabled={i === steps.length - 1} onClick={() => onChange(move(steps, i, i + 1))}>
              <ArrowDown aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      <p className="text-muted-foreground">
        {connected.length ? "Values found with your own key are charged at your own-key price. " : "To use your own provider keys, connect them first. "}
        <Link href="/settings/data-providers" className="font-medium text-primary underline underline-offset-4">
          Data providers
        </Link>
      </p>
    </fieldset>
  );
}
