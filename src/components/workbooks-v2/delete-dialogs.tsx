"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { explainError } from "@/lib/workbooks-v2-errors";

const n = (value: number) => value.toLocaleString("en-US");

/**
 * Asks before deleting rows or a column (WB2-071). Nothing is deleted until Delete is chosen, the window stays open
 * while the API answers, and a refusal is shown here rather than losing what was asked for.
 */
function Confirm({ title, confirm, failure, onConfirm, onClose, children }: { title: string; confirm: string; failure: string; onConfirm: () => Promise<void>; onClose: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (caught) {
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
          <Button type="submit" variant="destructive" disabled={busy}>
            {busy ? "Deleting…" : confirm}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function DeleteRowsDialog({ count, onConfirm, onClose }: { count: number; onConfirm: () => Promise<void>; onClose: () => void }) {
  const one = count === 1;
  return (
    <Confirm
      title={one ? "Delete this row?" : `Delete ${n(count)} rows?`}
      confirm={one ? "Delete row" : `Delete ${n(count)} rows`}
      failure={one ? "The row could not be deleted." : "The rows could not be deleted."}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <p>
        {one ? "The row and every value in it are" : `The ${n(count)} rows and every value in them are`} deleted from this workbook. This cannot be undone, and no Data Credits are given back for values already
        found.
      </p>
      <p className="text-muted-foreground">People in your lists and CRM are not touched, and your other workbooks keep their own rows.</p>
    </Confirm>
  );
}

export function DeleteColumnDialog({ name, onConfirm, onClose }: { name: string; onConfirm: () => Promise<void>; onClose: () => void }) {
  return (
    <Confirm title={`Delete “${name}”?`} confirm="Delete column" failure="The column could not be deleted." onConfirm={onConfirm} onClose={onClose}>
      <p>The column and its value in every row are deleted. This cannot be undone, and no Data Credits are given back for values already found.</p>
      <p className="text-muted-foreground">A column that another column uses cannot be deleted until that one is changed. Saved views stop filtering and sorting by it.</p>
    </Confirm>
  );
}
