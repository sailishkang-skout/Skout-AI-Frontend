"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { formatMoney } from "@/lib/crm-display";
import { useCompaniesApi } from "@/lib/crm/companies";
import { useContactsApi } from "@/lib/crm/contacts";
import { useDealsApi } from "@/lib/crm/deals";

export type CrmRecordKind = "contact" | "deal" | "company";

const PAGE = 25;
const NOUN: Record<CrmRecordKind, { one: string; many: string; hint: string }> = {
  contact: { one: "contact", many: "contacts", hint: "Search by name, email or title" },
  deal: { one: "deal", many: "deals", hint: "Search deals by name" },
  company: { one: "account", many: "accounts", hint: "Search accounts by name" },
};

/** Picks one CRM record. Searches the whole CRM, not just the first page of it. */
export function CrmRecordPicker({
  kind,
  value,
  onChange,
  selectedLabel,
  className,
  "aria-label": ariaLabel,
}: {
  kind: CrmRecordKind;
  value: string;
  onChange: (id: string) => void;
  /** Name of `value`, when the page knows it (e.g. opened from a link). */
  selectedLabel?: string;
  className?: string;
  "aria-label"?: string;
}) {
  const authReady = useAuthReady();
  const contactsApi = useContactsApi();
  const dealsApi = useDealsApi();
  const companiesApi = useCompaniesApi();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ComboboxOption | null>(null);

  const records = useQuery({
    queryKey: ["crm-record-picker", kind, search],
    queryFn: async (): Promise<{ options: ComboboxOption[]; total: number }> => {
      const params = { limit: PAGE, ...(search ? { search } : {}) };
      if (kind === "contact") {
        const page = await contactsApi.list(params);
        return {
          total: page.total,
          options: page.data.map((c) => ({
            value: c.id,
            label: [c.firstName, c.lastName].filter(Boolean).join(" ") || c.email || "Unnamed contact",
            detail: [c.title, c.email].filter(Boolean).join(" · ") || undefined,
          })),
        };
      }
      if (kind === "deal") {
        const page = await dealsApi.list(params);
        return {
          total: page.total,
          options: page.data.map((d) => ({
            value: d.id,
            label: d.name,
            detail: [d.amount === null ? "No amount" : formatMoney(d.amount, d.currency), d.status].join(" · "),
          })),
        };
      }
      const page = await companiesApi.list(params);
      return {
        total: page.total,
        options: page.data.map((c) => ({ value: c.id, label: c.name, detail: c.domain ?? c.industry ?? undefined })),
      };
    },
    enabled: authReady,
    // The last results stay while the next ones load, but never those of another kind of record.
    placeholderData: (previous, query) => (query?.queryKey[1] === kind ? keepPreviousData(previous) : undefined),
    staleTime: 30_000,
  });

  const noun = NOUN[kind];
  const options = records.data?.options ?? [];
  const more = (records.data?.total ?? 0) - options.length;
  return (
    <Combobox
      className={className}
      aria-label={ariaLabel ?? `Choose ${noun.one === "account" ? "an" : "a"} ${noun.one}`}
      value={value}
      onChange={(id, option) => {
        setSelected(option);
        onChange(id);
      }}
      options={options}
      selected={selected?.value === value ? selected : selectedLabel ? { value, label: selectedLabel } : null}
      onSearch={setSearch}
      loading={records.isFetching}
      error={records.isError ? formatQueryError(records.error, `Could not load ${noun.many}.`) : undefined}
      placeholder={`Choose ${noun.one === "account" ? "an" : "a"} ${noun.one}`}
      searchPlaceholder={noun.hint}
      emptyText={search ? `No ${noun.many} match “${search}”.` : `No ${noun.many} yet.`}
      footer={more > 0 ? `${more.toLocaleString()} more. Type to narrow the list.` : undefined}
    />
  );
}
