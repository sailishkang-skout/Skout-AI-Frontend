"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api-client";
import { MAX_WORKBOOK_NAME } from "@/lib/workbooks-v2";
import { explainError } from "@/lib/workbooks-v2-errors";

/**
 * A question about one workbook, asked until the API has answered. The same request sent again after a failure carries
 * the same key, so nothing is made twice.
 */
function Ask({
  title,
  confirm,
  destructive,
  ready,
  fingerprint,
  failure,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  confirm: string;
  destructive?: boolean;
  ready: boolean;
  /** What would be sent; a different request gets a new key. */
  fingerprint: string;
  failure: string;
  onConfirm: (key: string) => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState({ fingerprint: "", key: "" });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !ready) return;
    const key = attempt.fingerprint === fingerprint && attempt.key ? attempt.key : crypto.randomUUID();
    setAttempt({ fingerprint, key });
    setBusy(true);
    setError(null);
    try {
      await onConfirm(key);
      onClose();
    } catch (caught) {
      if (caught instanceof ApiError && caught.status < 500) setAttempt({ fingerprint: "", key: "" });
      setError(explainError(caught, failure));
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={title}>
      <form className="space-y-4 text-sm" onSubmit={submit}>
        {children}
        {error ? <Alert variant="error">{error}</Alert> : null}
        <div className="flex gap-2">
          <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={busy || !ready}>
            {busy ? "Working…" : confirm}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function NameDialog({ title, confirm, initial = "", onConfirm, onClose }: { title: string; confirm: string; initial?: string; onConfirm: (name: string, key: string) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(initial);
  const trimmed = name.trim();
  return (
    <Ask title={title} confirm={confirm} ready={Boolean(trimmed)} fingerprint={trimmed} failure="The workbook could not be saved." onConfirm={(key) => onConfirm(trimmed, key)} onClose={onClose}>
      <label className="block space-y-1">
        <span className="font-medium">Workbook name</span>
        <Input autoFocus value={name} maxLength={MAX_WORKBOOK_NAME} onChange={(e) => setName(e.target.value)} />
      </label>
    </Ask>
  );
}

export function DuplicateDialog({ name, onConfirm, onClose }: { name: string; onConfirm: (includeRows: boolean, key: string) => Promise<void>; onClose: () => void }) {
  const [includeRows, setIncludeRows] = useState(false);
  return (
    <Ask title={`Duplicate “${name}”`} confirm="Duplicate" ready fingerprint={String(includeRows)} failure="The workbook could not be duplicated." onConfirm={(key) => onConfirm(includeRows, key)} onClose={onClose}>
      <fieldset className="space-y-2">
        <legend className="font-medium">Copy</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="copy" checked={!includeRows} onChange={() => setIncludeRows(false)} />
          Structure only: columns and views
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="copy" checked={includeRows} onChange={() => setIncludeRows(true)} />
          Structure and rows
        </label>
      </fieldset>
      <p className="text-muted-foreground">Duplicating runs nothing and uses no credits.</p>
    </Ask>
  );
}

export function DeleteDialog({ name, onConfirm, onClose }: { name: string; onConfirm: () => Promise<void>; onClose: () => void }) {
  return (
    <Ask title={`Delete “${name}”?`} confirm="Delete workbook" destructive ready fingerprint="delete" failure="The workbook could not be deleted." onConfirm={onConfirm} onClose={onClose}>
      <p>It moves to “Recently deleted”, where it can be restored for 30 days.</p>
    </Ask>
  );
}
