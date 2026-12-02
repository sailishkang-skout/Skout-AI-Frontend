/**
 * Recently opened pages and records for the command palette, kept per browser. Storage can be
 * missing or blocked (private windows, previews), so every read and write is best effort.
 */
export type RecentKind = "page" | "company" | "contact" | "deal" | "prospect";

export interface RecentItem {
  kind: RecentKind;
  /** Identifies the entry. Pages and CRM records navigate to it; prospects open in place instead. */
  href: string;
  label: string;
  /** Set for prospects only. */
  prospectId?: string;
  /** Second line, e.g. a domain or a person's company. */
  detail?: string;
}

const KEY = "skout.commandPalette.recent";
export const RECENT_LIMIT = 6;

function isRecentItem(value: unknown): value is RecentItem {
  const v = value as RecentItem;
  return (
    typeof v === "object" &&
    v !== null &&
    typeof v.href === "string" &&
    typeof v.label === "string" &&
    ["page", "company", "contact", "deal", "prospect"].includes(v.kind) &&
    (v.kind !== "prospect" || typeof v.prospectId === "string")
  );
}

export function readRecentItems(): RecentItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isRecentItem).slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

/** Puts the item first, dropping any older entry for the same link. */
export function rememberRecentItem(item: RecentItem): RecentItem[] {
  const next = [item, ...readRecentItems().filter((r) => r.href !== item.href)].slice(0, RECENT_LIMIT);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Not remembered; nothing else depends on it.
  }
  return next;
}
