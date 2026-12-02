import { ClipboardPaste, FileUp, ListPlus } from "lucide-react";
import { Button } from "@/components/ui/button";

/** A workbook with no rows: the three ways to begin (WB2-079; Workbooks PRD UX-2). */
export function EmptyWorkbook({ onCsv, onList, onPaste }: { onCsv: () => void; onList: () => void; onPaste: () => void }) {
  return (
    <section aria-label="Add your first rows" className="space-y-3 rounded-lg border border-dashed border-border px-6 py-6 text-center text-sm">
      <p className="font-medium">This workbook has no rows yet. Start here:</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" onClick={onCsv}>
          <FileUp aria-hidden />
          Upload CSV
        </Button>
        <Button type="button" variant="outline" onClick={onList}>
          <ListPlus aria-hidden />
          Add from a Skout list
        </Button>
        <Button type="button" variant="outline" onClick={onPaste}>
          <ClipboardPaste aria-hidden />
          Paste rows
        </Button>
      </div>
    </section>
  );
}
