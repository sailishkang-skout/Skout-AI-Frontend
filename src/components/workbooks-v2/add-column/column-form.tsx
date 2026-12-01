"use client";

import { createContext, useContext, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api-client";
import { columnsKey, useWorkbooksV2Api, type NewColumn } from "@/lib/workbooks-v2";
import { columnNameTaken, type RefOption } from "@/lib/workbooks-v2-columns";
import { MAX_COLUMN_NAME, refusalReasons, type WorkbookColumn } from "@/lib/workbooks-v2-import";

export interface ColumnFormScope {
  workbookId: string;
  columns: WorkbookColumn[];
  options: RefOption[];
  onDone: () => void;
  onBack: () => void;
}

export const ColumnFormContext = createContext<ColumnFormScope | null>(null);
export function useColumnForm() {
  const scope = useContext(ColumnFormContext);
  if (!scope) throw new Error("No column form here");
  return scope;
}

export type Built = Omit<NewColumn, "name"> | { problem: string };

/**
 * What every kind of new column shares: its name, adding it, and saying what is wrong. The column exists only once the
 * API has accepted it; a refusal leaves the form as it was.
 */
export function ColumnForm({ suggestedName, build, children }: { suggestedName: string; build: () => Built; children?: ReactNode }) {
  const { workbookId, columns, onDone, onBack } = useColumnForm();
  const api = useWorkbooksV2Api();
  const client = useQueryClient();
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  // The same key while the same settings are being sent again, so a retry adds one column.
  const [attempt, setAttempt] = useState<{ body: string; key: string }>({ body: "", key: "" });

  let free = suggestedName;
  for (let i = 2; columnNameTaken(free, columns); i++) free = `${suggestedName} ${i}`;
  const name = typed ?? free;
  const taken = columnNameTaken(name, columns);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // A form inside this one, such as the column picker, handles its own.
    if (event.target !== event.currentTarget || busy || !name.trim() || taken) return;
    const built = build();
    if ("problem" in built) return setProblems([built.problem]);
    const column = { name: name.trim(), ...built };
    const body = JSON.stringify(column);
    const key = attempt.body === body ? attempt.key : crypto.randomUUID();
    setAttempt({ body, key });
    setBusy(true);
    setProblems([]);
    try {
      const answer = await api.addColumn(workbookId, column, key);
      client.setQueryData(columnsKey(workbookId), answer.columns);
      onDone();
    } catch (error) {
      // A refusal ends that request: the next one is new.
      if (error instanceof ApiError && error.status < 500) setAttempt({ body: "", key: "" });
      setProblems(refusalReasons(error, "The column could not be added."));
      setBusy(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={submit} noValidate>
      <label className="block space-y-1">
        <span className="font-medium">Column name</span>
        <Input autoFocus value={name} maxLength={MAX_COLUMN_NAME} aria-invalid={taken} onChange={(e) => setTyped(e.target.value)} />
        {taken ? (
          <span role="alert" className="block text-destructive">
            Another column already has this name.
          </span>
        ) : null}
      </label>
      {children}
      {problems.length ? (
        <Alert variant="error">
          {problems.map((problem) => (
            <p key={problem}>{problem}</p>
          ))}
        </Alert>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !name.trim() || taken}>
          {busy ? "Adding…" : "Add column"}
        </Button>
        <Button type="button" variant="ghost" onClick={onBack}>
          Back
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Adding a column runs nothing and uses no credits.</p>
    </form>
  );
}
