"use client";

import { SignalIcon } from "@/components/signals/signal-icon";
import dynamic from "next/dynamic";
import { ChartLoading } from "@/components/ui/chart-loading";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ListPlus, Minus, Plus, Send, TrendingDown, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { RecordSignalDialog } from "@/components/signals/record-signal-dialog";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination, useClientPage } from "@/components/ui/pagination";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import {
  ACCOUNT_SIGNALS_QUERY_KEY,
  isRiskSignal,
  signalLabel,
  signalReasonText,
  timeAgoShort,
  useSignalsApi,
} from "@/lib/signals";
import { cn } from "@/lib/utils";
import type { AccountSignalSummary, Signal, SignalStackBand } from "@/types/api";

// Recharts is heavy; load it after the page itself is usable.
const SignalDensityChart = dynamic(() => import("@/components/signals/signal-density-chart").then((m) => m.SignalDensityChart), {
  ssr: false,
  loading: () => <ChartLoading className="h-[460px]" />,
});

const BAND_TONE: Record<SignalStackBand, BadgeProps["tone"]> = {
  hot: "danger",
  warm: "warning",
  cool: "info",
  none: "muted",
};

const BAND_LABEL: Record<SignalStackBand, string> = {
  hot: "Hot",
  warm: "Warm",
  cool: "Cool",
  none: "None",
};

const BAND_NOTE = {
  hot: "Several strong signals at once",
  warm: "Some signals, worth a look",
  cool: "Few or older signals",
};

function expiryNote(signal: Signal): { text: string; expired: boolean } | null {
  if (!signal.expiresAt) return null;
  const expiresAt = new Date(signal.expiresAt).getTime();
  const now = Date.now();
  if (expiresAt <= now) return { text: "Expired", expired: true };
  const daysLeft = Math.ceil((expiresAt - now) / (24 * 60 * 60 * 1000));
  return { text: daysLeft <= 1 ? "Expires today" : `Expires in ${daysLeft}d`, expired: false };
}

type Entry = { signal: Signal; account: AccountSignalSummary };

function SignalCard({ signal, account }: Entry) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const signalsApi = useSignalsApi();
  const { stackScore } = account;
  const expiry = expiryNote(signal);
  const confidencePct = signal.confidence != null ? Math.round(signal.confidence * 100) : null;
  const risk = isRiskSignal(signal.signalType);

  const alreadyActivated = account.signals.some(
    (s) => s.source === "signal_center" && s.activationPaths?.includes("activate")
  );

  const activateMutation = useMutation({
    mutationFn: () =>
      signalsApi.recordSignal({
        entityId: account.companyId,
        entityType: "company",
        signalType: "manual_outbound_activation",
        reason: "Activated for outbound push from Signal Center",
        source: "signal_center",
        activationPaths: ["activate"],
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ACCOUNT_SIGNALS_QUERY_KEY });
    },
  });

  return (
    <Card className="flex h-full flex-col">
      <CardContent className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
              risk ? "bg-warning/15 text-warning" : "bg-primary/10 text-primary"
            )}
          >
            <SignalIcon type={signal.signalType} className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="break-words text-sm font-semibold">{signalLabel(signal.signalType)}</h3>
            <Link
              href={`/crm/360?mode=account&id=${encodeURIComponent(account.companyId)}`}
              className="block truncate text-sm text-muted-foreground hover:text-foreground hover:underline"
            >
              {account.companyName ?? "Unknown company"}
            </Link>
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">
            <time dateTime={signal.detectedAt} title={new Date(signal.detectedAt).toLocaleString()}>
              {timeAgoShort(signal.detectedAt)}
            </time>
          </span>
        </div>

        <p className="line-clamp-3 flex-1 break-words text-sm">
          {/* Without a reason of its own this is the name again, which is already above. */}
          {signalReasonText(signal) !== signalLabel(signal.signalType) && signalReasonText(signal)}
        </p>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={BAND_TONE[stackScore.band]}>
            {BAND_LABEL[stackScore.band]} · {stackScore.score}/100
          </Badge>
          {confidencePct != null && <Badge tone="muted">{confidencePct}% confidence</Badge>}
          {expiry && <Badge tone={expiry.expired ? "muted" : "warning"}>{expiry.text}</Badge>}
          {stackScore.reachableDecisionMaker && <Badge tone="success">Reachable decision-maker</Badge>}
        </div>
        {signal.source && <p className="truncate text-xs text-muted-foreground">Source: {signal.source}</p>}

        {activateMutation.error && (
          <p role="alert" className="text-xs text-destructive">
            {formatQueryError(activateMutation.error, "Could not activate.")}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <Button
            size="sm"
            variant={alreadyActivated ? "outline" : "default"}
            className="h-8 basis-full gap-1.5 px-2.5 text-xs"
            disabled={alreadyActivated || activateMutation.isPending}
            onClick={() => activateMutation.mutate()}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {alreadyActivated ? "Activated" : activateMutation.isPending ? "Activating…" : "Activate outbound"}
          </Button>
          <Button size="sm" variant="outline" className="h-8 flex-1 gap-1.5 px-2.5 text-xs" onClick={() => router.push("/lists")}>
            <ListPlus className="h-3.5 w-3.5" />
            Add to List
          </Button>
          <Button size="sm" variant="outline" className="h-8 flex-1 gap-1.5 px-2.5 text-xs" onClick={() => router.push("/sequences")}>
            <Send className="h-3.5 w-3.5" />
            Enroll Sequence
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function SignalCenterPage() {
  const authReady = useAuthReady();
  const signalsApi = useSignalsApi();
  const [recordOpen, setRecordOpen] = useState(false);
  const [selectedBand, setSelectedBand] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<string>("all");

  const accountsQuery = useQuery({
    queryKey: ACCOUNT_SIGNALS_QUERY_KEY,
    queryFn: () => signalsApi.listAccounts({ limit: 100 }),
    enabled: authReady,
  });

  const densityQuery = useQuery({
    queryKey: ["signals", "density"],
    queryFn: () => signalsApi.getDensity(),
    enabled: authReady,
  });

  const availableSignalTypes = useMemo(() => {
    if (!accountsQuery.data) return [];
    const types = new Set<string>();
    for (const acc of accountsQuery.data.data) {
      for (const sig of acc.signals) {
        types.add(sig.signalType);
      }
    }
    return Array.from(types);
  }, [accountsQuery.data]);

  const bandCounts = useMemo(() => {
    const counts = { hot: 0, warm: 0, cool: 0 };
    for (const { stackScore } of accountsQuery.data?.data ?? []) {
      if (stackScore.band !== "none") counts[stackScore.band] += 1;
    }
    return counts;
  }, [accountsQuery.data]);

  const entries = useMemo<Entry[]>(
    () =>
      (accountsQuery.data?.data ?? [])
        .filter((account) => selectedBand === "all" || account.stackScore.band === selectedBand)
        .flatMap((account) =>
          account.signals
            .filter((signal) => selectedType === "all" || signal.signalType === selectedType)
            .map((signal) => ({ signal, account }))
        )
        .sort((a, b) => Date.parse(b.signal.detectedAt) - Date.parse(a.signal.detectedAt)),
    [accountsQuery.data, selectedBand, selectedType]
  );

  const paged = useClientPage(entries, 12, `${selectedBand}|${selectedType}`);

  return (
    <PageShell width="wide">
      <PageHeader
        title="Signal Center"
        description="Fresh, sourced signals, most recent first. Activate hot accounts into lists or sequences."
        actions={
          <Button onClick={() => setRecordOpen(true)} className="gap-1.5">
            <Plus className="h-4 w-4" />
            Record Signal
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-5 mb-6">
        <div className="lg:col-span-2">
          <SignalDensityChart
            data={densityQuery.data?.byType}
            isLoading={densityQuery.isLoading}
            isError={densityQuery.isError}
            onRetry={() => densityQuery.refetch()}
          />
        </div>
        <div className="lg:col-span-3 flex flex-col gap-3">
          {(() => {
            const changePct = densityQuery.data?.changePct ?? null;
            const total = densityQuery.data?.totalThisPeriod ?? 0;

            if (densityQuery.isLoading) {
              return (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
                  Loading signal trend…
                </div>
              );
            }
            if (densityQuery.isError) {
              return (
                <Alert variant="error" onRetry={() => densityQuery.refetch()}>
                  {formatQueryError(densityQuery.error, "Couldn't load the signal trend.")}
                </Alert>
              );
            }
            if (total === 0) {
              return (
                <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
                  <Minus className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">No signals detected in the last 7 days.</p>
                </div>
              );
            }
            if (changePct === null) {
              return (
                <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                  <p className="text-sm">
                    <span className="font-medium">{total}</span> signal{total === 1 ? "" : "s"} detected this
                    week. Focus on Hot accounts below.
                  </p>
                </div>
              );
            }
            const isUp = changePct > 0;
            const isFlat = changePct === 0;
            return (
              <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
                {isFlat ? (
                  <Minus className="h-4 w-4 shrink-0 text-muted-foreground" />
                ) : isUp ? (
                  <TrendingUp className="h-4 w-4 shrink-0 text-emerald-500" />
                ) : (
                  <TrendingDown className="h-4 w-4 shrink-0 text-amber-500" />
                )}
                <p className="text-sm">
                  Signal volume is{" "}
                  <span className="font-medium">
                    {isFlat ? "flat" : `${isUp ? "up" : "down"} ${Math.abs(Math.round(changePct))}%`}
                  </span>{" "}
                  this week.
                </p>
              </div>
            );
          })()}

          <div className="grid flex-1 gap-3">
            {(["hot", "warm", "cool"] as const).map((band) => (
              <button
                key={band}
                type="button"
                aria-pressed={selectedBand === band}
                onClick={() => setSelectedBand(selectedBand === band ? "all" : band)}
                className={cn(
                  "flex items-center justify-between gap-4 rounded-lg border bg-card px-5 py-4 text-left transition-colors hover:border-border-strong",
                  selectedBand === band && "border-primary"
                )}
              >
                <span className="space-y-1.5">
                  <Badge tone={BAND_TONE[band]}>{BAND_LABEL[band]}</Badge>
                  <span className="block text-sm text-muted-foreground">{BAND_NOTE[band]}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-serif text-4xl font-normal leading-none tabular-nums">
                    {accountsQuery.data ? bandCounts[band].toLocaleString() : "—"}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">accounts</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Band:</span>
          {(["all", "hot", "warm", "cool"] as const).map((band) => (
            <Button
              key={band}
              variant={selectedBand === band ? "default" : "outline"}
              size="sm"
              className="h-7 text-xs capitalize"
              onClick={() => setSelectedBand(band)}
            >
              {band === "all" ? "All Bands" : BAND_LABEL[band]}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Signal Type:</span>
          <Select
            aria-label="Signal type"
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="h-8 text-xs w-48"
          >
            <option value="all">All Types ({availableSignalTypes.length})</option>
            {availableSignalTypes.map((type) => (
              <option key={type} value={type}>
                {signalLabel(type)}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {accountsQuery.isLoading && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="signals-loading">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-56 w-full rounded-lg" />
          ))}
        </div>
      )}

      {accountsQuery.error && (
        <Alert variant="error" title="Something went wrong" dismissible onRetry={() => accountsQuery.refetch()}>
          {formatQueryError(accountsQuery.error, "We couldn't load the signals.")}
        </Alert>
      )}

      {accountsQuery.data && entries.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
          {accountsQuery.data.data.length === 0 ? "No accounts have a live signal right now." : "No signals match these filters."}
          {accountsQuery.data.data.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedBand("all");
                setSelectedType("all");
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      )}

      {entries.length > 0 && (
        <section aria-label="Signals, most recent first" className="space-y-4">
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {paged.pageRows.map(({ signal, account }) => (
              <li key={signal.id} className="min-w-0">
                <SignalCard signal={signal} account={account} />
              </li>
            ))}
          </ul>
          <Pagination page={paged.page} pageSize={paged.pageSize} total={paged.total} onPageChange={paged.setPage} label="signals" />
        </section>
      )}

      <RecordSignalDialog open={recordOpen} onClose={() => setRecordOpen(false)} />
    </PageShell>
  );
}
