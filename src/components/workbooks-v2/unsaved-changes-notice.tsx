"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { queuesOf, troubled } from "./unsaved-changes";

/** Away from a workbook, says that some of its changes were not saved, and leads back to them. */
export function UnsavedChangesNotice() {
  const client = useQueryClient();
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const read = () => setIds(troubled(client));
    read();
    const stop = Array.from(queuesOf(client).values(), (queue) => queue.subscribe(read));
    return () => stop.forEach((unsubscribe) => unsubscribe());
  }, [client]);
  if (!ids.length) return null;
  return (
    <Alert variant="error">
      <p>Some changes were not saved.</p>
      <ul>
        {ids.map((id, i) => (
          <li key={id}>
            <Link href={`/enrichment/workbooks-v2/${id}`} className="font-medium underline underline-offset-4">
              Open the workbook{ids.length > 1 ? ` (${i + 1})` : ""} to see them
            </Link>
          </li>
        ))}
      </ul>
    </Alert>
  );
}
