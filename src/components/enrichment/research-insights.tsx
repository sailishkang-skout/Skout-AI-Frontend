"use client";

import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { ChartLegend } from "@/components/ui/bar-list";
import { ChartLoading } from "@/components/ui/chart-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQueryError } from "@/lib/api-client";
import { useResearchApi, type ResearchOverview } from "@/lib/enrichment-research";

// Recharts is heavy; load it after the page itself is usable.
const charts = () => import("./research-charts");
const Donut = dynamic(() => charts().then((m) => m.Donut), { ssr: false, loading: () => <Skeleton className="h-40 w-40 shrink-0 rounded-full" /> });
const CompanyTreemap = dynamic(() => charts().then((m) => m.CompanyTreemap), { ssr: false, loading: () => <ChartLoading className="h-64 border-0 p-0" /> });
const MovesSankey = dynamic(() => charts().then((m) => m.MovesSankey), { ssr: false, loading: () => <ChartLoading className="h-56 border-0 p-0" /> });
const CapturesArea = dynamic(() => charts().then((m) => m.CapturesArea), { ssr: false, loading: () => <ChartLoading className="h-56 border-0 p-0" /> });

const C1 = { color: "bg-chart-1", css: "hsl(var(--chart-1))" };
const C2 = { color: "bg-chart-2", css: "hsl(var(--chart-2))" };
const REST = { color: "bg-muted-foreground/40", css: "hsl(var(--muted-foreground) / 0.4)" };

function Panel({ title, note, children, className }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={`relative min-w-0 rounded-lg border p-4 ${className ?? ""}`}>
      <h3 className="text-sm font-semibold">{title}</h3>
      {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>;
const pct = (part: number, total: number) => `${total ? Math.round((part / total) * 100) : 0}%`;

/** The values a chart shows, written out: for screen readers, and for anyone who wants the numbers. */
function Figures({ label, rows }: { label: string; rows: [string, string][] }) {
  return (
    <div className="sr-only">
    <table>
      <caption>{label}</caption>
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k}>
            <th scope="row">{k}</th>
            <td>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

function SplitDonut({ parts, total, centre, centreNote }: { parts: { label: string; value: number; color: string; css: string }[]; total: number; centre: string; centreNote: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <Donut parts={parts.map((p) => ({ label: p.label, value: p.value, color: p.css }))} centre={centre} centreNote={centreNote} />
      <dl className="min-w-[10rem] flex-1 space-y-2 text-sm">
        {parts.map((p) => (
          <div key={p.label} className="flex items-center justify-between gap-3">
            <dt className="flex min-w-0 items-center gap-2">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${p.color}`} aria-hidden />
              {p.label}
            </dt>
            <dd className="shrink-0 tabular-nums text-muted-foreground">
              {p.value.toLocaleString()} · {pct(p.value, total)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The charts on the LinkedIn overview. Everything is counted from what was captured. */
export function ResearchInsights({ people, enabled }: { people: ResearchOverview["people"]; enabled: boolean }) {
  const api = useResearchApi();
  const insights = useQuery({ queryKey: ["enrichment-research", "overview", "insights"], queryFn: api.insights, enabled });
  const data = insights.data;
  const noLink = Math.max(0, people.total - people.publicProfiles - people.salesNavigatorOnly);

  if (insights.isError) {
    return (
      <Alert variant="warning" onRetry={() => insights.refetch()}>
        {formatQueryError(insights.error, "Could not load the research charts.")}
      </Alert>
    );
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Employment" note="Verified means the person's own profile shows the job.">
        <SplitDonut
          total={people.total}
          centre={pct(people.verifiedEmployment, people.total)}
          centreNote="verified"
          parts={[
            { label: "Verified", value: people.verifiedEmployment, ...C1 },
            { label: "Not yet verified", value: people.discoveryCandidates, ...REST },
          ]}
        />
      </Panel>
      <Panel title="Profile link" note="How each person can be found on LinkedIn.">
        <SplitDonut
          total={people.total}
          centre={pct(people.publicProfiles + people.salesNavigatorOnly, people.total)}
          centreNote="findable"
          parts={[
            { label: "Public profile", value: people.publicProfiles, ...C1 },
            { label: "Sales Navigator only", value: people.salesNavigatorOnly, ...C2 },
            ...(noLink > 0 ? [{ label: "No link captured", value: noLink, ...REST }] : []),
          ]}
        />
      </Panel>
      {!data ? (
        <>
          <Skeleton className="h-80 w-full rounded-lg" />
          <Skeleton className="h-80 w-full rounded-lg" />
        </>
      ) : (
        <>
          <Panel title="Top companies" note="Tile size is the people captured there. Deeper copper means more of them are verified.">
            {data.topCompanies.length === 0 ? (
              <Empty>No companies captured yet.</Empty>
            ) : (
              <>
                <CompanyTreemap companies={data.topCompanies} />
                <Figures
                  label="People captured per company"
                  rows={data.topCompanies.map((c) => [c.name, `${c.people.toLocaleString()} ${c.people === 1 ? "person" : "people"}, ${c.verified.toLocaleString()} verified`])}
                />
              </>
            )}
          </Panel>
          <Panel title="Where people moved" note="Job changes found in the last 6 months: the company they left, and the one they joined.">
            {data.jobMoves.length === 0 ? (
              <Empty>No moves between companies found yet.</Empty>
            ) : (
              <>
                <div className="mb-1 flex justify-between text-xs font-medium text-muted-foreground">
                  <span>Left</span>
                  <span>Joined</span>
                </div>
                <MovesSankey moves={data.jobMoves} />
                <Figures label="Moves between companies" rows={data.jobMoves.map((m) => [`${m.from} to ${m.to}`, `${m.people} ${m.people === 1 ? "person" : "people"}`])} />
              </>
            )}
          </Panel>
          <Panel title="Leads captured per week" className="lg:col-span-2">
            {data.capturesByWeek.every((w) => w.captured === 0 && w.rejected === 0) ? (
              <Empty>Nothing captured in the last {data.capturesByWeek.length} weeks.</Empty>
            ) : (
              <>
                <ChartLegend
                  className="mb-2"
                  items={[
                    { label: "Captured", color: C1.color },
                    { label: "Rejected by the capture checks", color: C2.color },
                  ]}
                />
                <CapturesArea
                  weeks={data.capturesByWeek.map((w) => ({
                    label: new Date(`${w.week}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }),
                    captured: w.captured,
                    rejected: w.rejected,
                  }))}
                />
              </>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
