"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import { columnsKey, useWorkbooksV2Api } from "@/lib/workbooks-v2";
import { ENRICHMENTS, ROLE_LABEL, inputsProblem, isOffered, refKind, refOptions, useColumnToolsApi, type ColumnRef, type EnrichmentOperation, type InputRole } from "@/lib/workbooks-v2-columns";
import { refusalReasons, type WorkbookColumn } from "@/lib/workbooks-v2-import";
import { conditionDraft, describeCondition, toCondition, useDataSourcesApi, waterfallRows, waterfallSteps, type Condition, type Step } from "@/lib/workbooks-v2-settings";
import { ColumnFormContext } from "../add-column/column-form";
import { ColumnSelect } from "../add-column/column-picker";
import { ConditionBuilder } from "./condition-builder";
import { WaterfallEditor } from "./waterfall-editor";
import { explainError } from "@/lib/workbooks-v2-errors";
import { useEditHint } from "@/lib/workbook-access";

interface EnrichmentConfig {
  inputs?: Partial<Record<InputRole, ColumnRef>>;
  waterfall?: { steps: Step[] };
  quality?: { mustBeValid?: boolean; acceptCatchAll?: boolean; phoneTypes?: Array<"mobile" | "direct"> };
  maxCreditsPerRow?: number;
  condition?: Condition;
}

/** The kinds of column whose settings open here: all of them can have an "Only run if" condition (PRD WF-7, D8). */
export const hasSettings = (column: Pick<WorkbookColumn, "type">) => column.type === "enrichment" || column.type === "ai" || column.type === "action";

/**
 * A column's settings (WB2-075), saved through the columns API, which checks every one of them. An enrichment column has
 * its inputs, sources and limits as well as its condition; an AI or action column has its condition.
 */
export function ColumnSettingsPanel({ workbookId, column, columns, canEdit, onClose }: { workbookId: string; column: WorkbookColumn; columns: WorkbookColumn[]; canEdit: boolean; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={`Settings: ${column.name}`}>
      {column.type === "ai" || column.type === "action" ? (
        <ConditionForm key={column.id} workbookId={workbookId} column={column} columns={columns} canEdit={canEdit} onClose={onClose} />
      ) : (
        <SettingsForm key={column.id} workbookId={workbookId} column={column} columns={columns} canEdit={canEdit} onClose={onClose} />
      )}
    </Sheet>
  );
}

function SettingsForm({ workbookId, column, columns, canEdit, onClose }: { workbookId: string; column: WorkbookColumn; columns: WorkbookColumn[]; canEdit: boolean; onClose: () => void }) {
  const operation = column.operation as EnrichmentOperation;
  const spec = ENRICHMENTS.find((e) => e.operation === operation);
  const config = column.config as EnrichmentConfig;
  const api = useWorkbooksV2Api();
  const editHint = useEditHint("Changing them needs permission to edit workbooks.");
  const tools = useColumnToolsApi();
  const sources = useDataSourcesApi();
  const client = useQueryClient();
  const authReady = useAuthReady();
  // A column can't read itself.
  const options = useMemo(() => refOptions(columns).filter((o) => o.columnId !== column.id), [columns, column.id]);

  const connected = useQuery({ ...authQueryOptions, queryKey: ["workbooks-v2", "data-sources"], queryFn: () => sources.ownKeys(), enabled: authReady, staleTime: 0 });
  const [inputs, setInputs] = useState<Partial<Record<InputRole, ColumnRef>>>(config.inputs ?? {});
  /** Null until changed, so that the list follows the connected providers as they load. */
  const [ordered, setOrdered] = useState<Step[] | null>(null);
  const [valid, setValid] = useState(config.quality?.mustBeValid ?? true);
  const [catchAll, setCatchAll] = useState(config.quality?.acceptCatchAll ?? false);
  const [phones, setPhones] = useState(() => config.quality?.phoneTypes ?? ["mobile", "direct"]);
  const [max, setMax] = useState(config.maxCreditsPerRow === undefined ? "" : String(config.maxCreditsPerRow));
  const [condition, setCondition] = useState(() => conditionDraft(config.condition));
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [suggested, setSuggested] = useState<string | null>(null);

  if (!spec) return <Alert variant="warning">This column’s settings can’t be changed here.</Alert>;

  const own = connected.data?.[operation] ?? [];
  const steps = ordered ?? waterfallRows(config.waterfall?.steps, own);
  const kindOf = (ref: ColumnRef) => refKind(columns.find((c) => c.id === ref.columnId), ref.field);
  const built = toCondition(condition, options, kindOf);
  const missing = inputsProblem(operation, inputs);

  const suggest = async () => {
    setSuggesting(true);
    setSuggested(null);
    try {
      const { inputs: found } = await tools.suggestions(workbookId, operation);
      // Only what is empty is filled: a person's own choices stay.
      const added = (Object.keys(found) as InputRole[]).filter((role) => !inputs[role] && found[role]!.columnId !== column.id);
      setInputs({ ...inputs, ...Object.fromEntries(added.map((role) => [role, found[role]!])) });
      setSuggested(added.length ? `Filled in: ${added.map((r) => ROLE_LABEL[r]).join(", ")}. Check them, then save.` : "No further columns could be suggested.");
    } catch (error) {
      setSuggested(explainError(error, "No columns could be suggested. Choose them yourself."));
    } finally {
      setSuggesting(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !canEdit) return;
    const wrong: string[] = [];
    if (missing) wrong.push(missing);
    if ("problem" in built) wrong.push(built.problem);
    if (!steps.some((s) => s.enabled)) wrong.push("Turn on at least one source.");
    const limit = max.trim() === "" ? undefined : Number(max);
    if (limit !== undefined && !(Number.isInteger(limit) && limit >= 0 && limit <= 1000)) wrong.push("Max credits per row is a whole number from 0 to 1,000, or empty for no maximum.");
    if (operation === "find_phone" && !phones.length) wrong.push("Choose at least one kind of phone number.");
    if (wrong.length) return setProblems(wrong);
    const { condition: _old, maxCreditsPerRow: _max, ...kept } = config;
    const next = {
      ...kept,
      inputs,
      waterfall: { steps: waterfallSteps(steps, config.waterfall?.steps) },
      ...(operation === "find_email" ? { quality: { mustBeValid: valid, acceptCatchAll: valid && catchAll } } : {}),
      ...(operation === "find_phone" ? { quality: { phoneTypes: phones } } : {}),
      ...(limit === undefined ? {} : { maxCreditsPerRow: limit }),
      ...("condition" in built && built.condition ? { condition: built.condition } : {}),
    };
    setBusy(true);
    setProblems([]);
    try {
      const answer = await api.updateColumn(workbookId, column.id, { config: next });
      client.setQueryData(columnsKey(workbookId), answer.columns);
      onClose();
    } catch (error) {
      setProblems(refusalReasons(error, "The settings could not be saved."));
      setBusy(false);
    }
  };

  return (
    <ColumnFormContext.Provider value={{ workbookId, columns, options, onDone: onClose, onBack: onClose }}>
      <form className="space-y-6 text-sm" onSubmit={save} noValidate aria-label="Column settings">
        {isOffered(operation) ? null : <Alert variant="warning">No data source can fill this kind of column yet, so no new ones can be added. This column’s settings and the values it holds are kept.</Alert>}
        {canEdit ? null : <Alert>You can look at these settings. {editHint}</Alert>}
        <fieldset disabled={!canEdit} className="space-y-6">
          <fieldset className="space-y-2">
            <legend className="font-medium">Which columns to read</legend>
            {spec.roles.map((role) => (
              <ColumnSelect
                key={role}
                label={ROLE_LABEL[role]}
                empty="Not used"
                value={inputs[role]}
                onChange={(ref) =>
                  setInputs((current) => {
                    const { [role]: _gone, ...rest } = current;
                    return ref ? { ...rest, [role]: ref } : rest;
                  })
                }
              />
            ))}
            {missing ? <p role="alert" className="text-destructive">{missing}</p> : null}
            <p className="text-muted-foreground">A row missing one of these values shows “Needs input” and is not run.</p>
            {canEdit ? (
              <Button type="button" size="sm" variant="outline" disabled={suggesting} onClick={() => void suggest()}>
                {suggesting ? "Looking…" : "Suggest from column names"}
              </Button>
            ) : null}
            {suggested ? <p role="status">{suggested}</p> : null}
          </fieldset>

          {connected.isError ? (
            <Alert variant="error" onRetry={() => void connected.refetch()}>
              {explainError(connected.error, "Your provider keys could not be loaded.")}
            </Alert>
          ) : connected.data ? (
            <WaterfallEditor steps={steps} connected={own} onChange={setOrdered} />
          ) : (
            <p role="status">Loading sources…</p>
          )}

          <fieldset className="space-y-1">
            <legend className="font-medium">When to stop</legend>
            {operation === "find_email" ? (
              <>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={valid} onChange={(e) => setValid(e.target.checked)} />
                  The email must verify as valid
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={valid && catchAll} disabled={!valid} onChange={(e) => setCatchAll(e.target.checked)} />
                  Also accept catch-all addresses
                </label>
              </>
            ) : operation === "find_phone" ? (
              (["mobile", "direct"] as const).map((kind) => (
                <label key={kind} className="flex items-center gap-2">
                  <input type="checkbox" checked={phones.includes(kind)} onChange={(e) => setPhones((list) => (e.target.checked ? (["mobile", "direct"] as const).filter((k) => k === kind || list.includes(k)) : list.filter((k) => k !== kind)))} />
                  Accept a {kind === "mobile" ? "mobile number" : "direct line"}
                </label>
              ))
            ) : (
              <p className="text-muted-foreground">The first source that returns a value wins. This kind of column has no other quality rule.</p>
            )}
          </fieldset>

          <label className="block space-y-1">
            <span className="font-medium">Max credits per row (optional)</span>
            <Input inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} placeholder="No maximum" />
            <span className="block text-muted-foreground">For each row, the search stops when the next source would cost more than this.</span>
          </label>

          <div className="space-y-2">
            <ConditionBuilder draft={condition} options={options} onChange={setCondition} />
            <p data-testid="condition-summary" className="rounded-md bg-muted px-3 py-2">
              {"problem" in built ? built.problem : describeCondition(built.condition, options)}
            </p>
          </div>
        </fieldset>
        {problems.length ? (
          <Alert variant="error">
            {problems.map((problem) => (
              <p key={problem}>{problem}</p>
            ))}
          </Alert>
        ) : null}
        <div className="flex gap-2">
          {canEdit ? (
            <Button type="submit" disabled={busy || !connected.data}>
              {busy ? "Saving…" : "Save settings"}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onClose}>
            {canEdit ? "Cancel" : "Close"}
          </Button>
        </div>
        {canEdit ? <p className="text-xs text-muted-foreground">Saving runs nothing.</p> : null}
      </form>
    </ColumnFormContext.Provider>
  );
}

/** "Only run if" for an AI or action column. Saving changes the condition and nothing else about the column. */
function ConditionForm({ workbookId, column, columns, canEdit, onClose }: { workbookId: string; column: WorkbookColumn; columns: WorkbookColumn[]; canEdit: boolean; onClose: () => void }) {
  const config = column.config as { condition?: Condition } & Record<string, unknown>;
  const api = useWorkbooksV2Api();
  const client = useQueryClient();
  // A column can't read itself.
  const options = useMemo(() => refOptions(columns).filter((o) => o.columnId !== column.id), [columns, column.id]);
  const [condition, setCondition] = useState(() => conditionDraft(config.condition));
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const built = toCondition(condition, options, (ref: ColumnRef) => refKind(columns.find((c) => c.id === ref.columnId), ref.field));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !canEdit) return;
    if ("problem" in built) return setProblems([built.problem]);
    const { condition: _old, ...kept } = config;
    setBusy(true);
    setProblems([]);
    try {
      const answer = await api.updateColumn(workbookId, column.id, { config: { ...kept, ...(built.condition ? { condition: built.condition } : {}) } });
      client.setQueryData(columnsKey(workbookId), answer.columns);
      onClose();
    } catch (error) {
      setProblems(refusalReasons(error, "The settings could not be saved."));
      setBusy(false);
    }
  };

  return (
    <form className="space-y-6 text-sm" onSubmit={save} noValidate aria-label="Column settings">
      {canEdit ? null : <Alert>You can look at these settings. Changing them needs permission to edit workbooks.</Alert>}
      <fieldset disabled={!canEdit} className="space-y-2">
        <ConditionBuilder draft={condition} options={options} onChange={setCondition} />
        <p data-testid="condition-summary" className="rounded-md bg-muted px-3 py-2">
          {"problem" in built ? built.problem : describeCondition(built.condition, options)}
        </p>
      </fieldset>
      {problems.length ? (
        <Alert variant="error">
          {problems.map((problem) => (
            <p key={problem}>{problem}</p>
          ))}
        </Alert>
      ) : null}
      <div className="flex gap-2">
        {canEdit ? (
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save settings"}
          </Button>
        ) : null}
        <Button type="button" variant="ghost" onClick={onClose}>
          {canEdit ? "Cancel" : "Close"}
        </Button>
      </div>
      {canEdit ? <p className="text-xs text-muted-foreground">Saving runs nothing.</p> : null}
    </form>
  );
}
