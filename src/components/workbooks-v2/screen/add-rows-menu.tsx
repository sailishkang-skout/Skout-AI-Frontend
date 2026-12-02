"use client";

import Link from "next/link";
import { ChevronDown, ListPlus, Webhook } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFeatureOn } from "@/lib/access";
import { Popover } from "../popover";

export type RowSourcePanel = "csv" | "lists" | "crm" | "apollo" | "google_sheets" | "webhook";

const item = "block w-full rounded px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

/**
 * "Add rows" (WB2-073): every way rows get into a workbook. Each opens the import the API runs; the browser reads no
 * source itself, and none of them runs a column.
 */
export function AddRowsMenu({ onChoose, onPaste }: { onChoose: (source: RowSourcePanel) => void; onPaste: () => void }) {
  const crm = useFeatureOn("crm");
  return (
    <Popover name="Add rows from" label={<>Add rows<ChevronDown aria-hidden /></>} icon={<ListPlus aria-hidden />}>
      {(close) => {
        const choose = (action: () => void) => () => {
          close();
          action();
        };
        const source = (id: RowSourcePanel, label: string) => (
          <li>
            <button type="button" className={item} onClick={choose(() => onChoose(id))}>
              {label}
            </button>
          </li>
        );
        return (
          <div className="space-y-2">
            <ul>
              {source("csv", "CSV file")}
              {source("lists", "Lists and smart lists")}
              <li>
                <Link href="/prospects/search" className={item}>
                  People from Prospect Search
                </Link>
              </li>
              <li>
                <button type="button" className={item} onClick={choose(onPaste)}>
                  Paste or type
                </button>
              </li>
              {crm ? source("crm", "HubSpot contacts or companies") : null}
              {["Salesforce", "Pipedrive"].map((name) => (
                <li key={name}>
                  <button type="button" className={item} disabled>
                    {name} (not available yet)
                  </button>
                </li>
              ))}
              {source("apollo", "Apollo saved contacts")}
              {source("google_sheets", "Google Sheets")}
              {source("webhook", "Inbound webhook")}
            </ul>
            <p className="border-t pt-2 text-xs text-muted-foreground">Adding rows runs no enrichment, AI or action column.</p>
          </div>
        );
      }}
    </Popover>
  );
}

/** For someone who may look but not add: the webhook's state. */
export function WebhookStatusButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" size="sm" variant="outline" onClick={onClick}>
      <Webhook aria-hidden />
      Inbound webhook
    </Button>
  );
}
