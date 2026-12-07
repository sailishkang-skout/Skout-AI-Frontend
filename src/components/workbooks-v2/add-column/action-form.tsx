"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { authQueryOptions } from "@/lib/api-client";
import { ACTIONS, PUSH_CRMS, useColumnToolsApi, type PushCrm, type ActionOperation, type ColumnRef, type Named } from "@/lib/workbooks-v2-columns";
import { useWorkbookPermissions } from "@/lib/workbook-permissions";
import { ColumnForm, useColumnForm, type Built } from "./column-form";
import { ColumnChecklist, ColumnSelect } from "./column-picker";
import { explainError } from "@/lib/workbooks-v2-errors";

/** An action column. It is only set up here: running it is a separate, confirmed step. */
export function ActionForm({ operation }: { operation: ActionOperation }) {
  const spec = ACTIONS.find((a) => a.operation === operation)!;
  if (operation === "push_to_crm") return <CrmForm label={spec.label} />;
  if (operation === "send_to_webhook") return <WebhookForm label={spec.label} />;
  return <TargetForm operation={operation} label={spec.label} />;
}

type Who = Partial<Record<"email" | "linkedinUrl" | "fullName" | "companyDomain", ColumnRef>>;
const WHO: Array<{ role: keyof Who; label: string }> = [
  { role: "email", label: "Email" },
  { role: "linkedinUrl", label: "LinkedIn URL" },
  { role: "fullName", label: "Full name" },
  { role: "companyDomain", label: "Company domain" },
];

/**
 * Which columns say who a row's person is, filled in with what the workbook suggests. An email found by the workbook's
 * own Find work email column counts as well as one that was imported (WB2-074).
 */
function useWho() {
  const { workbookId, columns } = useColumnForm();
  const api = useColumnToolsApi();
  const suggestion = useQuery({ ...authQueryOptions, queryKey: ["workbooks-v2", workbookId, "input-suggestions", "find_email"], queryFn: () => api.suggestions(workbookId, "find_email"), staleTime: 0, gcTime: 0 });
  const [who, setWho] = useState<Who>({});
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready || (!suggestion.data && !suggestion.isError)) return;
    const found = columns.filter((c) => c.type === "enrichment" && c.operation === "find_email");
    const typed = columns.filter((c) => c.type === "input" && (c.config as { dataType?: string }).dataType === "email");
    const email = found.length === 1 ? found[0] : typed.length === 1 ? typed[0] : undefined;
    const inputs = suggestion.data?.inputs ?? {};
    setWho({ ...(email ? { email: { columnId: email.id } } : {}), ...(inputs.linkedinUrl ? { linkedinUrl: inputs.linkedinUrl } : {}), ...(inputs.fullName ? { fullName: inputs.fullName } : {}), ...(inputs.companyDomain ? { companyDomain: inputs.companyDomain } : {}) });
    setReady(true);
  }, [ready, suggestion.data, suggestion.isError, columns]);
  const chosen = Object.fromEntries(Object.entries(who).filter(([, ref]) => ref)) as Who;
  return { who, setWho, chosen, ready };
}

function TargetForm({ operation, label }: { operation: "add_to_sequence" | "add_to_list"; label: string }) {
  const api = useColumnToolsApi();
  const sequence = operation === "add_to_sequence";
  const targets = useQuery<Named[]>({ ...authQueryOptions, queryKey: ["column-targets", operation], queryFn: sequence ? api.sequences : api.lists, staleTime: 0 });
  const [target, setTarget] = useState("");
  const { who, setWho, chosen, ready } = useWho();
  const [email, setEmail] = useState<ColumnRef | undefined>();
  const what = sequence ? "sequence" : "list";
  // The sequence's email column starts as the one suggested for who the row is.
  const sendTo = email ?? (sequence ? who.email : undefined);
  const build = (): Built => {
    if (!target) return { problem: `Choose a ${what}.` };
    if (sequence && !sendTo) return { problem: "Choose the email column." };
    if (!sequence && !ready) return { problem: "Wait a moment: the workbook's columns are still being read." };
    if (!sequence && !chosen.email && !chosen.linkedinUrl) return { problem: "Choose an email or a LinkedIn URL column, so Skout can tell who each row is." };
    const inputs = Object.keys(chosen).length ? { inputs: chosen } : {};
    return { type: "action", operation, config: sequence ? { sequenceId: target, emailColumn: sendTo } : { listId: target, ...inputs } };
  };
  return (
    <ColumnForm suggestedName={label} build={build}>
      {targets.isError ? (
        <Alert variant="error" onRetry={() => void targets.refetch()}>
          {explainError(targets.error, `Your ${what}s could not be loaded.`)}
        </Alert>
      ) : targets.data && !targets.data.length ? (
        <Alert variant="warning">You have no {what}s yet. Create one first.</Alert>
      ) : (
        <label className="block space-y-1">
          <span className="font-medium">{sequence ? "Sequence" : "List"}</span>
          <Select value={target} onChange={(e) => setTarget(e.target.value)} disabled={!targets.data}>
            <option value="">{targets.data ? `Choose a ${what}…` : "Loading…"}</option>
            {targets.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </label>
      )}
      {sequence ? (
        <ColumnSelect label="Email column" value={sendTo} onChange={setEmail} />
      ) : (
        <fieldset className="space-y-2">
          <legend className="font-medium">Who each row is</legend>
          <p className="text-muted-foreground">An email or a LinkedIn URL is needed. An email column filled by a run counts too.</p>
          {WHO.map(({ role, label: name }) => (
            <ColumnSelect key={role} label={name} value={who[role]} onChange={(ref) => setWho((w) => ({ ...w, [role]: ref }))} empty="Not used" />
          ))}
        </fieldset>
      )}
    </ColumnForm>
  );
}

function CrmForm({ label }: { label: string }) {
  const { workbookId } = useColumnForm();
  const api = useColumnToolsApi();
  const { canRun } = useWorkbookPermissions();
  const [provider, setProvider] = useState<PushCrm>("hubspot");
  const [object, setObject] = useState<"contact" | "company">("contact");
  const [mapping, setMapping] = useState<Array<{ crmField: string; ref?: ColumnRef }>>([{ crmField: "" }]);
  const crm = PUSH_CRMS.find((c) => c.provider === provider)!;
  const target = useQuery({ ...authQueryOptions, queryKey: ["workbooks-v2", workbookId, "crm-target", provider, object], queryFn: () => api.crmTarget(workbookId, provider, object), enabled: canRun, staleTime: 0 });
  const needed = Array.from(new Set((target.data?.requiredFields ?? []).flat()));
  const build = (): Built => {
    const filled = mapping.filter((m) => m.crmField || m.ref);
    if (!filled.length || filled.some((m) => !m.crmField || !m.ref)) return { problem: "Map each CRM field to a column." };
    if (new Set(filled.map((m) => m.crmField.toLowerCase())).size !== filled.length) return { problem: "Fill each CRM field once." };
    return { type: "action", operation: "push_to_crm", config: { provider, object, mapping: filled.map((m) => ({ crmField: m.crmField, ...m.ref! })) } };
  };
  const set = (i: number, patch: Partial<{ crmField: string; ref: ColumnRef | undefined }>) => setMapping((l) => l.map((m, at) => (at === i ? { ...m, ...patch } : m)));
  return (
    <ColumnForm suggestedName={label} build={build}>
      {canRun ? null : <Alert variant="warning">Setting up a CRM push is for workspace owners and admins. Ask one of them to add this column.</Alert>}
      <label className="block space-y-1">
        <span className="font-medium">CRM</span>
        <Select
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value as PushCrm);
            setMapping([{ crmField: "" }]);
          }}
        >
          {PUSH_CRMS.map((c) => (
            <option key={c.provider} value={c.provider}>
              {c.label}
            </option>
          ))}
        </Select>
      </label>
      <p className="text-xs text-muted-foreground">Salesforce isn’t available yet.</p>
      <label className="block space-y-1">
        <span className="font-medium">Records</span>
        <Select
          value={object}
          onChange={(e) => {
            setObject(e.target.value as "contact" | "company");
            setMapping([{ crmField: "" }]);
          }}
        >
          <option value="contact">{crm.object.contact}</option>
          <option value="company">{crm.object.company}</option>
        </Select>
      </label>
      {target.isError ? (
        <Alert variant="error" onRetry={() => void target.refetch()}>
          {explainError(target.error, `${crm.label}’s fields could not be loaded.`)}
        </Alert>
      ) : null}
      {target.isFetching ? <p role="status">Loading {crm.label}’s fields…</p> : null}
      {needed.length ? <p className="text-muted-foreground">{crm.label} needs: {needed.map((n) => target.data?.fields.find((f) => f.name === n)?.label ?? n).join(", ")}.</p> : null}
      {mapping.map((m, i) => (
        <div key={i} className="flex items-end gap-2">
          <label className="min-w-0 flex-1 space-y-1">
            <span className="font-medium">CRM field {i + 1}</span>
            <Select value={m.crmField} disabled={!target.data} onChange={(e) => set(i, { crmField: e.target.value })}>
              <option value="">Choose a field…</option>
              {target.data?.fields.map((f) => (
                <option key={f.name} value={f.name}>
                  {f.label}
                </option>
              ))}
            </Select>
          </label>
          <div className="min-w-0 flex-1">
            <ColumnSelect label={`Filled from ${i + 1}`} value={m.ref} onChange={(ref) => set(i, { ref })} />
          </div>
          <Button type="button" size="sm" variant="ghost" aria-label={`Remove field ${i + 1}`} disabled={mapping.length === 1} onClick={() => setMapping((l) => l.filter((_, at) => at !== i))}>
            <X aria-hidden />
          </Button>
        </div>
      ))}
      {mapping.length < 100 ? (
        <Button type="button" size="sm" variant="outline" onClick={() => setMapping((l) => [...l, { crmField: "" }])}>
          <Plus aria-hidden />
          Add a field
        </Button>
      ) : null}
    </ColumnForm>
  );
}

function WebhookForm({ label }: { label: string }) {
  const [url, setUrl] = useState("");
  const [columns, setColumns] = useState<ColumnRef[]>([]);
  const build = (): Built => {
    if (!/^https:\/\/[^\s]+$/i.test(url.trim())) return { problem: "Enter a public web address starting with https://." };
    if (!columns.length) return { problem: "Choose at least one column to send." };
    return { type: "action", operation: "send_to_webhook", config: { url: url.trim(), columns } };
  };
  return (
    <ColumnForm suggestedName={label} build={build}>
      <label className="block space-y-1">
        <span className="font-medium">Web address</span>
        <Input type="url" inputMode="url" autoComplete="off" placeholder="https://" maxLength={2000} value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <ColumnChecklist legend="Values to send" value={columns} onChange={setColumns} />
    </ColumnForm>
  );
}
