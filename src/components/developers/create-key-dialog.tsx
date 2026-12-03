"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  API_KEY_SCOPES,
  MAX_KEY_LIFETIME_DAYS,
  type ApiKeyScope,
  type CreateApiKeyInput,
  type LiveKeyBlock,
} from "@/lib/developer-api";

const LIVE_BLOCK_REASON: Record<LiveKeyBlock, string> = {
  addon_disabled: "Enable the API add-on first.",
  workspace_suspended: "This workspace is suspended, so live keys can't be created.",
  live_access_not_enabled: "Live keys become available once the workspace buys credits. Test keys work now.",
  user_not_active: "Verify your email address to create live keys.",
};

/** "1.2.3.4, 10.0.0.0/8" or one per line → a clean list. */
function parseIpList(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** An empty field means no cap. */
function parseCap(text: string): number | null | "invalid" {
  const t = text.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 ? n : "invalid";
}

/**
 * PAPI-081 (UI-2): create a key with name, type, scopes, IP allowlist, expiry (up to 90 days) and
 * credit caps. Submits through `onSubmit`; the parent shows the full key once.
 */
export function CreateKeyDialog({
  open,
  onClose,
  onSubmit,
  submitting,
  error,
  canCreateLiveKeys,
  liveKeyBlock,
  suggestedIp = null,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: CreateApiKeyInput) => void;
  submitting: boolean;
  error: string | null;
  canCreateLiveKeys: boolean;
  liveKeyBlock: LiveKeyBlock | null;
  /** The creator's current address, filled into the allowlist when the dialog opens. */
  suggestedIp?: string | null;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<"test" | "live">("test");
  const [scopes, setScopes] = useState<ApiKeyScope[]>(["search:read"]);
  const [ips, setIps] = useState("");
  const [days, setDays] = useState(String(MAX_KEY_LIFETIME_DAYS));
  const [dailyCap, setDailyCap] = useState("");
  const [monthlyCap, setMonthlyCap] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Every key needs an allowlist (F-6); start from the address the creator is on.
  useEffect(() => {
    if (open && suggestedIp) setIps((cur) => (cur.trim() ? cur : suggestedIp));
  }, [open, suggestedIp]);

  const toggleScope = (scope: ApiKeyScope) =>
    setScopes((cur) => (cur.includes(scope) ? cur.filter((s) => s !== scope) : [...cur, scope]));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const expires = Number(days);
    const daily = parseCap(dailyCap);
    const monthly = parseCap(monthlyCap);
    if (!name.trim()) return setFormError("Give the key a name.");
    if (scopes.length === 0) return setFormError("Pick at least one scope.");
    if (parseIpList(ips).length === 0) return setFormError("Add at least one IP address the key will be used from.");
    if (!Number.isInteger(expires) || expires < 1 || expires > MAX_KEY_LIFETIME_DAYS) {
      return setFormError(`Expiry must be between 1 and ${MAX_KEY_LIFETIME_DAYS} days.`);
    }
    if (daily === "invalid" || monthly === "invalid") return setFormError("Caps must be whole numbers of credits, or empty for no cap.");
    setFormError(null);
    onSubmit({
      name: name.trim(),
      type,
      scopes,
      ip_allowlist: parseIpList(ips),
      expires_in_days: expires,
      daily_credit_cap: daily,
      monthly_credit_cap: monthly,
    });
  };

  return (
    <Dialog open={open} onClose={onClose} title="Create API key" className="max-w-lg">
      {/* noValidate: our own checks below give the messages, instead of the browser's number-field bubbles. */}
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="e.g. CRM sync (production)" />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="font-medium">Type</span>
          <Select value={type} onChange={(e) => setType(e.target.value as "test" | "live")}>
            <option value="test">Test (sample data, never uses credits)</option>
            <option value="live" disabled={!canCreateLiveKeys}>
              Live (real data, uses Data Credits)
            </option>
          </Select>
          {!canCreateLiveKeys && liveKeyBlock ? <span className="block text-xs text-muted-foreground">{LIVE_BLOCK_REASON[liveKeyBlock]}</span> : null}
        </label>

        <fieldset className="space-y-1 text-sm">
          <legend className="font-medium">Scopes</legend>
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {API_KEY_SCOPES.map(({ scope, label }) => (
              <label key={scope} className="flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4" checked={scopes.includes(scope)} onChange={() => toggleScope(scope)} />
                <span>
                  {label} <code className="text-xs text-muted-foreground">{scope}</code>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="block space-y-1 text-sm">
          <span className="font-medium">IP allowlist</span>
          <textarea
            className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs"
            rows={2}
            value={ips}
            onChange={(e) => setIps(e.target.value)}
            placeholder="203.0.113.10, 198.51.100.0/24"
          />
          <span className="block text-xs text-muted-foreground">
            Required. The key works only from these addresses or blocks (/8 or narrower). Your current address is filled in; add your
            servers&apos; addresses. Separate entries with commas or new lines.
          </span>
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Expires in (days)</span>
            <Input type="number" min={1} max={MAX_KEY_LIFETIME_DAYS} value={days} onChange={(e) => setDays(e.target.value)} />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Daily credit cap</span>
            <Input type="number" min={0} value={dailyCap} onChange={(e) => setDailyCap(e.target.value)} placeholder="No cap" />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Monthly credit cap</span>
            <Input type="number" min={0} value={monthlyCap} onChange={(e) => setMonthlyCap(e.target.value)} placeholder="No cap" />
          </label>
        </div>

        {formError || error ? <Alert variant="error">{formError ?? error}</Alert> : null}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Creating…" : "Create key"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
