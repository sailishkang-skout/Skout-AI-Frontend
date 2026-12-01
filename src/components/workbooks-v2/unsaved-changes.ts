import type { QueryClient } from "@tanstack/react-query";
import type { EditQueue } from "@/lib/workbooks-v2-edit-queue";

/**
 * Changes on their way to the API, by workbook, for as long as the app is open: leaving a workbook neither stops them
 * nor forgets one that failed. Kept per query client, which there is one of in the app.
 */
const queues = new WeakMap<QueryClient, Map<string, EditQueue>>();
const missed = new WeakMap<QueryClient, Map<string, string>>();

export function queuesOf(client: QueryClient): Map<string, EditQueue> {
  let mine = queues.get(client);
  if (!mine) {
    const made = (mine = new Map<string, EditQueue>());
    queues.set(client, made);
    // Closing or reloading the page would lose changes still on their way, whichever screen is showing.
    window.addEventListener("beforeunload", (event) => {
      if (Array.from(made.values()).some((q) => q.snapshot().waiting.length)) event.preventDefault();
    });
  }
  return mine;
}

/** Remembers that a change was refused while its workbook was not on screen. */
export function missedChange(client: QueryClient, workbookId: string, message: string) {
  const mine = missed.get(client) ?? new Map<string, string>();
  missed.set(client, mine.set(workbookId, message));
}

export function takeMissed(client: QueryClient, workbookId: string): string | undefined {
  const message = missed.get(client)?.get(workbookId);
  missed.get(client)?.delete(workbookId);
  return message;
}

/** Workbooks with a change that failed, or was refused unseen. */
export function troubled(client: QueryClient): string[] {
  const failed = Array.from(queuesOf(client)).flatMap(([id, queue]) => (queue.snapshot().failure ? [id] : []));
  return Array.from(new Set([...failed, ...Array.from(missed.get(client)?.keys() ?? [])]));
}
