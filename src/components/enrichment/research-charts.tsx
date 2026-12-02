"use client";

/** Recharts pieces of the LinkedIn overview. Loaded on demand by research-insights.tsx. */

import {
  Area,
  ComposedChart,
  CartesianGrid,
  Cell,
  Layer,
  Line,
  Pie,
  PieChart,
  Rectangle,
  ResponsiveContainer,
  Sankey,
  Tooltip,
  Treemap,
  XAxis,
  YAxis,
} from "recharts";

const ink = "hsl(var(--foreground))";
const dim = "hsl(var(--muted-foreground))";
const tick = { fontSize: 12, fill: dim };

function Tip({ title, rows }: { title?: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      {title && <p className="mb-0.5 text-xs text-muted-foreground">{title}</p>}
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 tabular-nums">
          {r.color && <span className="h-2.5 w-2.5 rounded-sm" style={{ background: r.color }} aria-hidden />}
          <span className="font-semibold">{r.value}</span>
          <span className="text-muted-foreground">{r.label}</span>
        </p>
      ))}
    </div>
  );
}

export interface DonutPart {
  label: string;
  value: number;
  color: string;
}

/** A part-to-whole ring, the headline share written in the middle. */
export function Donut({ parts, centre, centreNote }: { parts: DonutPart[]; centre: string; centreNote: string }) {
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div className="relative h-40 w-40 shrink-0">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={shown}
            dataKey="value"
            nameKey="label"
            innerRadius="68%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            paddingAngle={shown.length > 1 ? 2 : 0}
            minAngle={4}
            stroke="hsl(var(--card))"
            strokeWidth={2}
            isAnimationActive={false}
          >
            {shown.map((p) => (
              <Cell key={p.label} fill={p.color} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) =>
              active && payload?.[0] ? (
                <Tip rows={[{ label: String(payload[0].name), value: Number(payload[0].value).toLocaleString(), color: (payload[0].payload as DonutPart).color }]} />
              ) : null
            }
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-serif text-3xl leading-none tabular-nums">{centre}</span>
        <span className="mt-1 max-w-[6rem] text-xs leading-tight text-muted-foreground">{centreNote}</span>
      </div>
    </div>
  );
}

export interface CompanyTile {
  name: string;
  people: number;
  verified: number;
}

/** Each company is a tile sized by the people captured there; the deeper the copper, the more are verified. */
export function CompanyTreemap({ companies }: { companies: CompanyTile[] }) {
  // Shading is relative to the best-verified company here, so differences show even when every share is small.
  const top = Math.max(0.01, ...companies.map((c) => (c.people ? c.verified / c.people : 0)));
  const data = companies.map((c) => ({ ...c, size: c.people, share: c.people ? c.verified / c.people / top : 0 }));
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <Treemap
          data={data}
          dataKey="size"
          nameKey="name"
          aspectRatio={4 / 3}
          isAnimationActive={false}
          content={(props) => {
            const { x, y, width, height, name, people, verified, share } = props as unknown as CompanyTile & { x: number; y: number; width: number; height: number; share: number };
            if (!name) return <g />;
            const roomy = width > 84 && height > 44;
            const fit = (t: string, px: number) => (t.length * px > width - 18 ? `${t.slice(0, Math.max(3, Math.floor((width - 26) / px)))}…` : t);
            return (
              <g>
                <rect
                  x={x + 1}
                  y={y + 1}
                  width={Math.max(0, width - 2)}
                  height={Math.max(0, height - 2)}
                  rx={6}
                  fill={`hsl(var(--chart-1) / ${(0.16 + 0.52 * share).toFixed(2)})`}
                  stroke="hsl(var(--card))"
                  strokeWidth={2}
                />
                {roomy && (
                  <>
                    <text x={x + 10} y={y + 22} fill={ink} fontSize={13} fontWeight={600}>
                      {fit(name, 7.2)}
                    </text>
                    <text x={x + 10} y={y + 40} fill={dim} fontSize={12}>
                      {fit(width > 150 ? `${people} people · ${verified} verified` : `${people} · ${verified} verified`, 6.4)}
                    </text>
                  </>
                )}
              </g>
            );
          }}
        >
          <Tooltip
            content={({ active, payload }) => {
              const c = payload?.[0]?.payload as CompanyTile | undefined;
              return active && c ? (
                <Tip
                  title={c.name}
                  rows={[
                    { label: "people", value: c.people.toLocaleString() },
                    { label: "verified", value: c.verified.toLocaleString() },
                  ]}
                />
              ) : null;
            }}
          />
        </Treemap>
      </ResponsiveContainer>
    </div>
  );
}

export interface Move {
  from: string;
  to: string;
  people: number;
}

const short = (name: string, max = 18) => (name.length > max ? `${name.slice(0, max - 1)}…` : name);

/** Left: the company people left. Right: where they went. Band width is the number of people. */
export function MovesSankey({ moves }: { moves: Move[] }) {
  // Narrow screens get shorter names and margins, so the bands keep room.
  const narrow = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 640px)").matches;
  const side = narrow ? 100 : 128;
  // Each company gets one node per side, so a company people both left and joined does not loop.
  const left = Array.from(new Set(moves.map((m) => m.from)));
  const right = Array.from(new Set(moves.map((m) => m.to)));
  const nodes = [...left.map((name) => ({ name, side: "from" })), ...right.map((name) => ({ name, side: "to" }))];
  const links = moves.map((m) => ({ source: left.indexOf(m.from), target: left.length + right.indexOf(m.to), value: m.people }));
  const rows = Math.max(left.length, right.length);
  return (
    <div className="w-full" style={{ height: Math.max(200, rows * 46) }}>
      <ResponsiveContainer width="100%" height="100%">
        <Sankey
          data={{ nodes, links }}
          nodeWidth={10}
          nodePadding={18}
          iterations={64}
          margin={{ top: 8, bottom: 8, left: side, right: side }}
          link={(props) => {
            const { sourceX, targetX, sourceY, targetY, sourceControlX, targetControlX, linkWidth } = props as unknown as Record<string, number>;
            return (
              <path
                d={`M${sourceX},${sourceY} C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
                fill="none"
                stroke="hsl(var(--chart-1) / 0.38)"
                strokeWidth={Math.max(2, linkWidth)}
              />
            );
          }}
          node={(props) => {
            const { x, y, width, height, payload } = props as unknown as { x: number; y: number; width: number; height: number; payload: { name: string; side: string; value: number } };
            const isFrom = payload.side === "from";
            return (
              <Layer>
                <Rectangle x={x} y={y} width={width} height={height} fill={isFrom ? dim : "hsl(var(--chart-1))"} radius={2} />
                <text
                  x={isFrom ? x - 8 : x + width + 8}
                  y={y + height / 2}
                  textAnchor={isFrom ? "end" : "start"}
                  dominantBaseline="middle"
                  fill={ink}
                  fontSize={12}
                >
                  {short(payload.name, narrow ? 10 : 18)}
                  <tspan fill={dim}> {payload.value}</tspan>
                </text>
              </Layer>
            );
          }}
        >
          <Tooltip
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as { source?: { name: string }; target?: { name: string }; value?: number; name?: string } | undefined;
              if (!active || !p) return null;
              return p.source && p.target ? (
                <Tip title={`${p.source.name} to ${p.target.name}`} rows={[{ label: p.value === 1 ? "person" : "people", value: String(p.value) }]} />
              ) : (
                <Tip title={p.name} rows={[{ label: "people", value: String(p.value ?? "") }]} />
              );
            }}
          />
        </Sankey>
      </ResponsiveContainer>
    </div>
  );
}

export interface WeekPoint {
  label: string;
  captured: number;
  rejected: number;
}

/** Leads kept each week as a filled area, the rejected ones as a line beneath it. */
export function CapturesArea({ weeks }: { weeks: WeekPoint[] }) {
  const last = weeks.length - 1;
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={weeks} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="captures-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.34} />
              <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} tick={tick} />
          <YAxis axisLine={false} tickLine={false} allowDecimals={false} width={40} tick={tick} />
          <Tooltip
            cursor={{ stroke: dim, strokeDasharray: "3 3" }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <Tip
                  title={`Week of ${label}`}
                  rows={[
                    { label: "captured", value: Number((payload[0]!.payload as WeekPoint).captured).toLocaleString(), color: "hsl(var(--chart-1))" },
                    { label: "rejected", value: Number((payload[0]!.payload as WeekPoint).rejected).toLocaleString(), color: "hsl(var(--chart-2))" },
                  ]}
                />
              ) : null
            }
          />
          <Area
            type="monotone"
            dataKey="captured"
            stroke="hsl(var(--chart-1))"
            strokeWidth={2}
            fill="url(#captures-fill)"
            isAnimationActive={false}
            dot={(p: { cx?: number; cy?: number; index?: number }) =>
              p.index === last ? <circle key="end" cx={p.cx} cy={p.cy} r={4.5} fill="hsl(var(--chart-1))" stroke="hsl(var(--card))" strokeWidth={2} /> : <g key={p.index} />
            }
            activeDot={{ r: 5, stroke: "hsl(var(--card))", strokeWidth: 2 }}
          />
          <Line type="monotone" dataKey="rejected" stroke="hsl(var(--chart-2))" strokeWidth={2} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
