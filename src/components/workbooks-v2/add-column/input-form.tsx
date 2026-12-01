"use client";

import { dataTypeLabel, type DataType } from "@/lib/workbooks-v2-import";
import { ColumnForm } from "./column-form";

export function InputForm({ dataType }: { dataType: DataType }) {
  return (
    <ColumnForm suggestedName={dataTypeLabel(dataType)} build={() => ({ type: "input", config: { dataType } })}>
      <p className="text-muted-foreground">A column you type, paste or import into. Values that don’t fit are kept and flagged.</p>
    </ColumnForm>
  );
}
