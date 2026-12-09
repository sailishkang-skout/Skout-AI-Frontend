"use client";

/** R12.1/R12.3 — TAM (total addressable market) list + create. A TAM is a named, re-computable
 * account universe derived from the workspace ICP (or a custom filter), with a coverage funnel. */

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Plus, Target } from "lucide-react";
import { GuideLink } from "@/components/guides/guide-link";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { ICP_INDUSTRIES, useIcpApi } from "@/lib/icp";
import { useTamApi } from "@/lib/tam";
import { cn } from "@/lib/utils";
import type { TamFilterConfig } from "@/types/api";
import { MarketIntelligenceSuggestions } from "@/components/tam/market-intelligence-suggestions";

export default function TamListPage() {
  const authReady = useAuthReady();
  const tamApi = useTamApi();
  const [createOpen, setCreateOpen] = useState(false);

  const tams = useQuery({
    queryKey: ["tams"],
    queryFn: tamApi.list,
    enabled: authReady,
  });

  return (
    <PageShell data-testid="page-tam">
      <PageHeader
        title="TAM Builder"
        description="Define your market from ICP or custom filters, estimate coverage and drill into segments with transparent scoring."
        actions={
          <>
            <GuideLink slug="tam" label="TAM guide" compact />
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New TAM
            </Button>
          </>
        }
      />

      {tams.isError && (
        <Alert variant="error">{formatQueryError(tams.error, "Could not load TAMs.")}</Alert>
      )}

      {tams.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1].map((i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader>
                <div className="h-5 w-1/2 rounded bg-muted" />
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="h-7 w-1/3 rounded bg-muted" />
                <div className="h-4 w-2/3 rounded bg-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (tams.data?.data.length ?? 0) === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border py-16 text-center">
          <Target className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium">No TAMs yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Create one to size your market from the current ICP and track coverage over time.
          </p>
          <Button variant="outline" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New TAM
          </Button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {tams.data!.data.map((tam) => (
            <Link key={tam.id} href={`/tam/${tam.id}`} className="block">
              <Card className="h-full transition-colors hover:border-primary/40">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">{tam.name}</CardTitle>
                    <Badge tone={tam.filterConfig ? "info" : "muted"}>
                      {tam.filterConfig ? "Custom filter" : "From ICP"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  <p className="text-2xl font-semibold">{tam.totalCount.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground">
                    accounts · {tam.coverage.activated.toLocaleString()} activated ·{" "}
                    {tam.coverage.deal.toLocaleString()} in deals
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {tam.lastComputedAt
                      ? `Updated ${new Date(tam.lastComputedAt).toLocaleDateString()}`
                      : "Not computed yet"}
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {/* Global Regional Intelligence & TAM Suggestions */}
      <MarketIntelligenceSuggestions
        title="Global Market Intelligence & Expansion Strategy"
        description="Explore addressable revenue TAM, verified enterprise counts, outreach playbooks, and compliance guardrails across 250 markets."
      />

      <CreateTamDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </PageShell>
  );
}

/** Countries a TAM can be sized for, as ISO-2 codes (the backend matches every stored spelling). */
const TAM_COUNTRIES: { code: string; label: string }[] = [
  { code: "US", label: "United States" },
  { code: "CA", label: "Canada" },
  { code: "GB", label: "United Kingdom" },
  { code: "IE", label: "Ireland" },
  { code: "DE", label: "Germany" },
  { code: "FR", label: "France" },
  { code: "NL", label: "Netherlands" },
  { code: "ES", label: "Spain" },
  { code: "IT", label: "Italy" },
  { code: "SE", label: "Sweden" },
  { code: "AU", label: "Australia" },
  { code: "IN", label: "India" },
  { code: "SG", label: "Singapore" },
  { code: "AE", label: "United Arab Emirates" },
];

const TAM_INDUSTRIES = ["Software", "SaaS", "IT", ...ICP_INDUSTRIES.filter((i) => i !== "Software" && i !== "SaaS"), "Marketing", "Education"];

function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function ChipToggle({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        pressed ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-accent"
      )}
    >
      {label}
    </button>
  );
}

function parseCount(raw: string): number | undefined {
  if (!raw.trim()) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
}

/**
 * A TAM sized from the workspace ICP, or for a territory: chosen countries, with industry and
 * company size carried over from the ICP so each rep sizes their own region of the same market.
 */
function CreateTamDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const tamApi = useTamApi();
  const icpApi = useIcpApi();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"icp" | "territory">("icp");
  const [countries, setCountries] = useState<string[]>([]);
  const [industries, setIndustries] = useState<string[]>([]);
  const [minEmployees, setMinEmployees] = useState("");
  const [maxEmployees, setMaxEmployees] = useState("");
  const [prefilled, setPrefilled] = useState(false);

  const icp = useQuery({ queryKey: ["icp"], queryFn: icpApi.get, enabled: open });

  useEffect(() => {
    if (mode !== "territory" || prefilled || !icp.isSuccess) return;
    const cfg = icp.data?.config;
    setIndustries(cfg?.industries ?? []);
    setMinEmployees(cfg?.minEmployees != null ? String(cfg.minEmployees) : "");
    setMaxEmployees(cfg?.maxEmployees != null ? String(cfg.maxEmployees) : "");
    setPrefilled(true);
  }, [mode, prefilled, icp.isSuccess, icp.data]);

  const min = parseCount(minEmployees);
  const max = parseCount(maxEmployees);
  const rangeInvalid = min != null && max != null && max < min;
  const territoryIncomplete = mode === "territory" && (countries.length === 0 || rangeInvalid);
  const industryChoices = Array.from(new Set([...TAM_INDUSTRIES, ...industries]));

  const reset = () => {
    setName("");
    setMode("icp");
    setCountries([]);
    setIndustries([]);
    setMinEmployees("");
    setMaxEmployees("");
    setPrefilled(false);
  };

  const create = useMutation({
    mutationFn: () => {
      if (mode === "icp") return tamApi.create({ name: name.trim() });
      const filterConfig: TamFilterConfig = {
        countries: TAM_COUNTRIES.filter((c) => countries.includes(c.code)).map((c) => c.code),
        ...(industries.length ? { industries } : {}),
        ...(min != null ? { minEmployees: min } : {}),
        ...(max != null ? { maxEmployees: max } : {}),
      };
      return tamApi.create({ name: name.trim(), filterConfig });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tams"] });
      reset();
      onClose();
    },
  });

  return (
    <Dialog open={open} onClose={onClose} title="New TAM">
      <div className="space-y-4">
        {create.isError && (
          <Alert variant="error">{formatQueryError(create.error, "Could not create TAM.")}</Alert>
        )}
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">TAM name</span>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Mid-market SaaS, North America"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant={mode === "icp" ? "default" : "outline"} onClick={() => setMode("icp")}>
            Use my ICP
          </Button>
          <Button type="button" variant={mode === "territory" ? "default" : "outline"} onClick={() => setMode("territory")}>
            Choose countries
          </Button>
        </div>

        {mode === "icp" ? (
          <p className="text-xs text-muted-foreground">
            Sizes the market from your current ICP settings. You can recompute it any time as the
            corpus and your activations grow.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Countries</p>
              <div className="flex flex-wrap gap-1.5">
                {TAM_COUNTRIES.map((c) => (
                  <ChipToggle
                    key={c.code}
                    label={c.label}
                    pressed={countries.includes(c.code)}
                    onClick={() => setCountries((list) => toggleValue(list, c.code))}
                  />
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">
                Industries <span className="text-xs font-normal text-muted-foreground">(none = every industry)</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {industryChoices.map((i) => (
                  <ChipToggle
                    key={i}
                    label={i}
                    pressed={industries.includes(i)}
                    onClick={() => setIndustries((list) => toggleValue(list, i))}
                  />
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="text-sm font-medium">Min employees</span>
                <Input
                  aria-label="Min employees"
                  type="number"
                  min={0}
                  value={minEmployees}
                  onChange={(e) => setMinEmployees(e.target.value)}
                  placeholder="Any"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-sm font-medium">Max employees</span>
                <Input
                  aria-label="Max employees"
                  type="number"
                  min={0}
                  value={maxEmployees}
                  onChange={(e) => setMaxEmployees(e.target.value)}
                  placeholder="Any"
                />
              </label>
            </div>
            {rangeInvalid && (
              <p className="text-xs text-destructive">Max employees can&apos;t be smaller than min employees.</p>
            )}
            <p className="text-xs text-muted-foreground">
              Industry and size start from your ICP. Pick the countries for this territory.
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => create.mutate()} disabled={!name.trim() || territoryIncomplete || create.isPending}>
            Create TAM
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
