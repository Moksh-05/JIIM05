import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtDate } from '../lib/stats';

const tickDate = (t: number) => fmtDate(t);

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
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="0" />
        <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={tickDate} tickLine={false} axisLine={false} minTickGap={36} />
        <YAxis domain={['auto', 'auto']} tickLine={false} axisLine={false} width={44} tickFormatter={(v) => (fmt ? fmt(v) : String(Math.round(v * 10) / 10))} />
        <Tooltip content={<Tip fmt={fmt} />} cursor={{ stroke: 'var(--s3)' }} />
        {dots && <Scatter dataKey="v" name={name} fill={hasAvg ? 'var(--faint)' : 'var(--accent)'} r={hasAvg ? 2.5 : 3.5} isAnimationActive={false} />}
        {hasAvg && <Line dataKey="avg" name={trendName} stroke="var(--accent)" strokeWidth={2.2} dot={false} type="monotone" isAnimationActive={false} />}
        {!hasAvg && <Line dataKey="v" name={name} stroke="var(--accent)" strokeWidth={2} dot={false} type="monotone" isAnimationActive={false} />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function WeekBars({ data, height = 160, fmt, max }: { data: { t: number; v: number }[]; height?: number; fmt?: (n: number) => string; max?: number }) {
  if (data.length === 0) return <div className="muted small" style={{ padding: '24px 0' }}>No data yet.</div>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="t" tickFormatter={tickDate} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis tickLine={false} axisLine={false} width={44} domain={[0, max ?? 'auto']} tickFormatter={(v) => (fmt ? fmt(v) : String(v))} />
        <Tooltip content={<Tip fmt={fmt} />} cursor={{ fill: 'var(--s2)' }} />
        <Bar dataKey="v" name="Week" fill="var(--accent)" radius={[5, 5, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
