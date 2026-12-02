"use client";

import { useState, type FormEvent } from "react";
import { Bookmark } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { Popover } from "../popover";
import type { WorkbookView } from "../use-workbook-view";
import { explainError } from "@/lib/workbooks-v2-errors";
import { useEditHint } from "@/lib/workbook-access";

type Asking = "new" | "rename" | "delete" | null;

/** Saved views: filters, sorting and hidden columns under a name, shared with the workspace (WB2-072). */
export function ViewsMenu({ view, canEdit }: { view: WorkbookView; canEdit: boolean }) {
  const editHint = useEditHint("Saving views needs permission to edit workbooks.");
  const [asking, setAsking] = useState<Asking>(null);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = (what: Asking) => {
    setError(null);
    setName(what === "rename" ? (view.selected?.name ?? "") : "");
    setKey(crypto.randomUUID());
    setAsking(what);
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setAsking(null);
    } catch (failure) {
      setError(explainError(failure, "The view could not be saved."));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (asking === "delete") return void run(view.remove);
    if (!name.trim()) return;
    void run(() => (asking === "rename" ? view.rename(name.trim()) : view.saveAs(name.trim(), key)));
  };

  return (
    <>
      <Popover name="Saved views" icon={<Bookmark aria-hidden />} label={`View: ${view.selected ? view.selected.name : "All rows"}${view.changed ? " (changed)" : ""}`}>
        {(close) => (
          <div className="space-y-2">
            {view.viewsError ? (
              <Alert variant="error" onRetry={view.retryViews}>
                {explainError(view.viewsError, "Saved views could not be loaded.")}
              </Alert>
            ) : null}
            <ul className="max-h-56 overflow-y-auto">
              {[null, ...view.views].map((item) => (
                <li key={item?.id ?? "all"}>
                  <button
                    type="button"
                    aria-current={(view.selected?.id ?? null) === (item?.id ?? null) ? "true" : undefined}
                    className="w-full rounded px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:font-semibold"
                    onClick={() => {
                      view.choose(item?.id ?? null);
                      close();
                    }}
                  >
                    {item?.name ?? "All rows"}
                  </button>
                </li>
              ))}
            </ul>
            {canEdit ? (
              <div className="flex flex-wrap gap-2 border-t pt-2">
                {view.changed ? (
                  <>
                    <Button type="button" size="sm" disabled={busy} onClick={() => void run(view.save)}>
                      Save changes
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={view.revert}>
                      Undo changes
                    </Button>
                  </>
                ) : null}
                <Button type="button" size="sm" variant="outline" onClick={() => ask("new")}>
                  Save as new view
                </Button>
                {view.selected ? (
                  <>
                    <Button type="button" size="sm" variant="outline" onClick={() => ask("rename")}>
                      Rename view
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => ask("delete")}>
                      Delete view
                    </Button>
                  </>
                ) : null}
              </div>
            ) : (
              <p className="border-t pt-2 text-xs text-muted-foreground">{editHint}</p>
            )}
            {error && !asking ? <Alert variant="error">{error}</Alert> : null}
          </div>
        )}
      </Popover>

      <Dialog open={asking !== null} onClose={() => setAsking(null)} title={asking === "delete" ? `Delete the view “${view.selected?.name ?? ""}”?` : asking === "rename" ? "Rename view" : "Save as a view"}>
        <form className="space-y-4 p-4 text-sm" onSubmit={submit}>
          {asking === "delete" ? (
            <p>Everyone in the workspace loses this view. No rows or columns are deleted.</p>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="font-medium">View name</span>
                <Input autoFocus value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
              </label>
              {asking === "new" ? <p className="text-muted-foreground">Saves the filters, sorting and hidden columns you see now. Search text is not saved.</p> : null}
            </>
          )}
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex gap-2">
            <Button type="submit" variant={asking === "delete" ? "destructive" : "default"} disabled={busy || (asking !== "delete" && !name.trim())}>
              {asking === "delete" ? "Delete view" : asking === "rename" ? "Rename" : "Save view"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAsking(null)}>
              Cancel
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
