"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

/**
 * Shows a newly created or rotated key exactly once (UI-2, KEY-2). The caller holds the key only
 * in component state and drops it in `onClose`, so after this dialog closes the full key is no
 * longer anywhere in the DOM or the query cache.
 */
export function NewKeyDialog({ apiKey, title, onClose }: { apiKey: string | null; title: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!apiKey) return;
    try {
      await navigator.clipboard.writeText(apiKey);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const close = () => {
    setCopied(false);
    onClose();
  };

  return (
    <Dialog open={apiKey !== null} onClose={close} title={title}>
      <div className="space-y-4">
        <Alert variant="warning">Copy this key now. You won&apos;t be able to see it again.</Alert>
        <div className="flex items-center gap-2">
          <code data-testid="new-api-key" className="flex-1 break-all rounded-md border border-border bg-muted px-3 py-2 font-mono text-xs">
            {apiKey}
          </code>
          <Button type="button" variant="outline" size="sm" onClick={copy} aria-label="Copy key">
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            <span className="ml-1">{copied ? "Copied" : "Copy"}</span>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Store it in a secret manager. Never put it in client-side code or a public repository.</p>
        <div className="flex justify-end">
          <Button type="button" onClick={close}>
            I&apos;ve saved the key
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
