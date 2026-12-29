import type { ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtDate } from '../lib/stats';

const tickDate = (t: number) => fmtDate(t);

/** Screen reader summary: charts are drawn as SVG and have no text of their own. */
function Described({ label, children }: { label: string; children: ReactNode }) {
  return <div role="img" aria-label={label}>{children}</div>;
}
const span = (d: { t: number }[]) => `${fmtDate(d[0].t, { day: 'numeric', month: 'short' })} to ${fmtDate(d[d.length - 1].t, { day: 'numeric', month: 'short' })}`;

function Tip({ active, payload, fmt }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="tip">
      <div className="muted xs">{fmtDate(p.t, { day: 'numeric', month: 'short', year: 'numeric' })}</div>
      {payload.filter((x: any) => x.value != null).map((x: any) => (
        <div key={x.dataKey}>{x.name}: <b>{fmt ? fmt(x.value) : x.value}</b></div>
      ))}
    </div>
  );
}

/** Raw entries as faint dots with a trend line over them. */
export function TrendChart({ data, height = 180, fmt, dots = true, name = 'Value', trendName = 'Trend' }: {
  data: { t: number; v: number | null; avg?: number | null }[]; height?: number; fmt?: (n: number) => string; dots?: boolean; name?: string; trendName?: string;
}) {
  if (data.length === 0) return <div className="muted small" style={{ padding: '24px 0' }}>No data yet.</div>;
  const hasAvg = data.some((d) => d.avg != null);
  const vals = data.map((d) => (hasAvg ? d.avg : d.v)).filter((x): x is number => x != null);
  const f = (n: number) => (fmt ? fmt(n) : String(Math.round(n * 10) / 10));
  const label = vals.length ? `${name} chart, ${span(data)}: ${hasAvg ? trendName + ' ' : ''}from ${f(vals[0])} to ${f(vals[vals.length - 1])}, ${data.length} entries` : `${name} chart`;
  return (
    <Described label={label}>
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="0" />
        <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={tickDate} tickLine={false} axisLine={false} minTickGap={36} />
        <YAxis domain={['auto', 'auto']} tickLine={false} axisLine={false} width={44} tickFormatter={(v) => (fmt ? fmt(v) : String(Math.round(v * 10) / 10))} />
        <Tooltip content={<Tip fmt={fmt} />} cursor={{ stroke: 'var(--l3)' }} />
        {dots && <Scatter dataKey="v" name={name} fill={hasAvg ? 'var(--faint)' : 'var(--ember)'} r={hasAvg ? 2.5 : 3.5} isAnimationActive={false} />}
        {hasAvg && <Line dataKey="avg" name={trendName} stroke="var(--ember)" strokeWidth={2.2} dot={false} type="monotone" isAnimationActive={false} />}
        {!hasAvg && <Line dataKey="v" name={name} stroke="var(--ember)" strokeWidth={2} dot={false} type="monotone" isAnimationActive={false} />}
      </ComposedChart>
    </ResponsiveContainer>
    </Described>
  );
}

export function WeekBars({ data, height = 160, fmt, max }: { data: { t: number; v: number }[]; height?: number; fmt?: (n: number) => string; max?: number }) {
  if (data.length === 0) return <div className="muted small" style={{ padding: '24px 0' }}>No data yet.</div>;
  const f = (n: number) => (fmt ? fmt(n) : String(n));
  const label = `Weekly bars, ${span(data)}: latest ${f(data[data.length - 1].v)}, best ${f(Math.max(...data.map((d) => d.v)))}`;
  return (
    <Described label={label}>
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="t" tickFormatter={tickDate} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis tickLine={false} axisLine={false} width={44} domain={[0, max ?? 'auto']} tickFormatter={(v) => (fmt ? fmt(v) : String(v))} />
        <Tooltip content={<Tip fmt={fmt} />} cursor={{ fill: 'var(--l2)' }} />
        <Bar dataKey="v" name="Week" fill="var(--ember)" radius={[5, 5, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
    </Described>
  );
}

/** Main progress chart: % change with a soft blue fill and a zero line. */
export function PercentArea({ data: rawData, height = 190 }: { data: { t: number; v: number }[]; height?: number }) {
  const data = rawData.filter((d) => Number.isFinite(d.t) && Number.isFinite(d.v));
  const realPoints = data.filter((d, i) => !(i === 0 && d.v === 0 && data.length === 2 && data[1]?.v === 0));
  if (data.length < 2 || realPoints.length < 2) {
    return (
      <div className="card quiet muted small" style={{ padding: '24px 16px', textAlign: 'center', marginBottom: 12 }}>
        Log the same exercises in at least 2 sessions to plot your strength trend.
      </div>
    );
  }
  const min = Math.min(0, ...data.map((d) => d.v));
  const max = Math.max(0, ...data.map((d) => d.v));
  const pad = Math.max(1, (max - min) * 0.15);
  const sg = (n: number) => `${n > 0 ? '+' : ''}${n}%`;
  const label = `Strength change chart, ${span(data)}: from ${sg(data[0].v)} to ${sg(data[data.length - 1].v)}`;
  return (
    <Described label={label}>
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="emberFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--ember)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--ember)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={tickDate} tickLine={false} axisLine={false} minTickGap={36} />
        <YAxis domain={[Math.floor(min - pad), Math.ceil(max + pad)]} tickLine={false} axisLine={false} width={44} tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`} />
        <ReferenceLine y={0} stroke="var(--hair-strong)" strokeDasharray="3 5" />
        <Tooltip content={<Tip fmt={(n: number) => `${n > 0 ? '+' : ''}${n}%`} />} cursor={{ stroke: 'var(--l3)' }} />
        <Area dataKey="v" name="Strength" type="monotone" stroke="var(--ember)" strokeWidth={2.6} fill="url(#emberFill)" dot={false} activeDot={{ r: 4, fill: 'var(--ember)', stroke: 'var(--bg)', strokeWidth: 2 }} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
    </Described>
  );
}
