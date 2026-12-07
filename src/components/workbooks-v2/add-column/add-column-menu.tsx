"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ACTIONS, ENRICHMENTS, FORMULAS, OFFERED_ENRICHMENTS, refOptions } from "@/lib/workbooks-v2-columns";
import { DATA_TYPES, type DataType, type WorkbookColumn } from "@/lib/workbooks-v2-import";
import { ActionForm } from "./action-form";
import { AiForm } from "./ai-form";
import { ColumnFormContext } from "./column-form";
import { EnrichmentForm } from "./enrichment-form";
import { FormulaForm } from "./formula-form";
import { InputForm } from "./input-form";

type Kind =
  | { group: "input"; dataType: DataType }
  | { group: "enrichment"; operation: (typeof ENRICHMENTS)[number]["operation"] }
  | { group: "ai" }
  | { group: "formula"; fn: (typeof FORMULAS)[number]["fn"] }
  | { group: "action"; operation: (typeof ACTIONS)[number]["operation"] };

const GROUPS: Array<{ title: string; items: Array<{ label: string; kind: Kind }> }> = [
  { title: "Input", items: DATA_TYPES.map((t) => ({ label: t.label, kind: { group: "input", dataType: t.value } })) },
  { title: "Enrichment", items: OFFERED_ENRICHMENTS.map((e) => ({ label: e.label, kind: { group: "enrichment", operation: e.operation } })) },
  { title: "AI", items: [{ label: "AI column", kind: { group: "ai" } }] },
  { title: "Formula", items: FORMULAS.map((f) => ({ label: f.label, kind: { group: "formula", fn: f.fn } })) },
  { title: "Actions", items: ACTIONS.map((a) => ({ label: a.label, kind: { group: "action", operation: a.operation } })) },
];

/** "Add column" (WB2-074): the kinds of column by group, then the chosen kind's settings. */
export function AddColumnMenu({ workbookId, columns, onAdded }: { workbookId: string; columns: WorkbookColumn[]; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<{ label: string; kind: Kind } | null>(null);
  const options = useMemo(() => refOptions(columns), [columns]);
  const close = () => {
    setOpen(false);
    setChosen(null);
  };
  const scope = {
    workbookId,
    columns,
    options,
    onBack: () => setChosen(null),
    onDone: () => {
      close();
      onAdded();
    },
  };
  const kind = chosen?.kind;

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Add column
      </Button>
      <Dialog open={open} onClose={close} title={chosen ? `Add column: ${chosen.label}` : "Add a column"} className="max-w-lg">
        <div className="max-h-[75vh] overflow-y-auto p-4 text-sm">
          {kind ? (
            <ColumnFormContext.Provider value={scope}>
              {kind.group === "input" ? (
                <InputForm dataType={kind.dataType} />
              ) : kind.group === "enrichment" ? (
                <EnrichmentForm operation={kind.operation} />
              ) : kind.group === "ai" ? (
                <AiForm />
              ) : kind.group === "formula" ? (
                <FormulaForm fn={kind.fn} />
              ) : (
                <ActionForm operation={kind.operation} />
              )}
            </ColumnFormContext.Provider>
          ) : (
            <div className="space-y-4">
              {GROUPS.map((group) => (
                <section key={group.title} aria-label={group.title} className="space-y-2">
                  <h3 className="font-semibold">{group.title}</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {group.items.map((item) => (
                      <Button key={item.label} type="button" size="sm" variant="outline" className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => setChosen(item)}>
                        {item.label}
                      </Button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </Dialog>
    </>
  );
}
