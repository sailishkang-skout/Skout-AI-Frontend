"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { authQueryOptions, formatQueryError } from "@/lib/api-client";
import { COMPANY_FIELDS, ENRICHMENTS, PROFILE_FIELDS, ROLE_LABEL, useColumnToolsApi, type ColumnRef, type EnrichmentOperation, type InputRole } from "@/lib/workbooks-v2-columns";
import { ColumnForm, useColumnForm, type Built } from "./column-form";
import { ColumnSelect } from "./column-picker";

type Inputs = Partial<Record<InputRole, ColumnRef | null>>;

/** An enrichment column: which columns it reads, started from the API's suggestion, and what it should return. */
export function EnrichmentForm({ operation }: { operation: EnrichmentOperation }) {
  const spec = ENRICHMENTS.find((e) => e.operation === operation)!;
  const { workbookId } = useColumnForm();
  const api = useColumnToolsApi();
  const suggestion = useQuery({ ...authQueryOptions, queryKey: ["workbooks-v2", workbookId, "input-suggestions", operation], queryFn: () => api.suggestions(workbookId, operation), staleTime: 0, gcTime: 0 });
  /** What the person chose; null where they cleared a suggestion. */
  const [chosen, setChosen] = useState<Inputs>({});
  const [mustBeValid, setMustBeValid] = useState(true);
  const [catchAll, setCatchAll] = useState(false);
  const [phones, setPhones] = useState({ mobile: true, direct: true });
  const all = operation === "company_data" ? COMPANY_FIELDS : operation === "linkedin_profile" ? PROFILE_FIELDS : null;
  const [fields, setFields] = useState<string[]>(() => all?.map((f) => f.value) ?? []);

  const valueOf = (role: InputRole) => (role in chosen ? (chosen[role] ?? undefined) : suggestion.data?.inputs[role]);

  const build = (): Built => {
    const inputs = Object.fromEntries(spec.roles.flatMap((role) => (valueOf(role) ? [[role, valueOf(role)!]] : []))) as Partial<Record<InputRole, ColumnRef>>;
    const hasName = Boolean(inputs.fullName) || Boolean(inputs.firstName && inputs.lastName);
    if (inputs.fullName && (inputs.firstName || inputs.lastName)) return { problem: "Choose either a full name, or a first and last name, not both." };
    if (Boolean(inputs.firstName) !== Boolean(inputs.lastName)) return { problem: "Choose both a first name and a last name." };
    const company = Boolean(inputs.companyDomain || inputs.companyName);
    if ((operation === "find_email" || operation === "find_phone") && !inputs.linkedinUrl && !(hasName && inputs.companyDomain)) return { problem: "Choose a LinkedIn URL column, or a name and a company domain." };
    if (operation === "linkedin_profile" && !inputs.linkedinUrl && !(hasName && company)) return { problem: "Choose a LinkedIn URL column, or a name and a company." };
    if (operation === "company_data" && !company) return { problem: "Choose a company domain or company name column." };
    if (operation === "verify_email" && !inputs.email) return { problem: "Choose the email column to check." };
    if (operation === "company_domain" && !inputs.companyName) return { problem: "Choose the company name column." };
    if (operation === "find_phone" && !phones.mobile && !phones.direct) return { problem: "Choose at least one kind of phone number." };
    if (all && !fields.length) return { problem: "Choose at least one value to return." };
    return {
      type: "enrichment",
      operation,
      config: {
        inputs,
        ...(operation === "find_email" ? { quality: { mustBeValid, acceptCatchAll: mustBeValid && catchAll } } : {}),
        ...(operation === "find_phone" ? { quality: { phoneTypes: (["mobile", "direct"] as const).filter((p) => phones[p]) } } : {}),
        ...(all ? { fields: all.map((f) => f.value).filter((f) => fields.includes(f)) } : {}),
      },
    };
  };

  return (
    <ColumnForm suggestedName={spec.label} build={build}>
      <p className="text-muted-foreground">{spec.description}</p>
      {suggestion.isError ? <Alert variant="warning">{formatQueryError(suggestion.error, "No columns could be suggested. Choose them yourself.")}</Alert> : null}
      {suggestion.isLoading ? <p role="status">Finding likely columns…</p> : null}
      {spec.roles.map((role) => (
        <ColumnSelect key={role} label={ROLE_LABEL[role]} empty="Not used" value={valueOf(role)} onChange={(ref) => setChosen((c) => ({ ...c, [role]: ref ?? null }))} />
      ))}
      {operation === "find_email" ? (
        <fieldset className="space-y-1">
          <legend className="font-medium">Result quality</legend>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={mustBeValid} onChange={(e) => setMustBeValid(e.target.checked)} />
            Only keep addresses that verify as valid
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={mustBeValid && catchAll} disabled={!mustBeValid} onChange={(e) => setCatchAll(e.target.checked)} />
            Also accept catch-all addresses
          </label>
        </fieldset>
      ) : null}
      {operation === "find_phone" ? (
        <fieldset className="space-y-1">
          <legend className="font-medium">Phone numbers to look for</legend>
          {(["mobile", "direct"] as const).map((p) => (
            <label key={p} className="flex items-center gap-2">
              <input type="checkbox" checked={phones[p]} onChange={(e) => setPhones((v) => ({ ...v, [p]: e.target.checked }))} />
              {p === "mobile" ? "Mobile" : "Direct line"}
            </label>
          ))}
        </fieldset>
      ) : null}
      {all ? (
        <fieldset className="space-y-1">
          <legend className="font-medium">Values to return</legend>
          {all.map((f) => (
            <label key={f.value} className="flex items-center gap-2">
              <input type="checkbox" checked={fields.includes(f.value)} onChange={(e) => setFields((list) => (e.target.checked ? [...list, f.value] : list.filter((v) => v !== f.value)))} />
              {f.label}
            </label>
          ))}
        </fieldset>
      ) : null}
    </ColumnForm>
  );
}
