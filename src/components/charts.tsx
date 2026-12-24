/*
 * Small charts drawn on the server, same marks as the portal: thin bars, 4px rounded data end, hairline grid,
 * text in ink. Hover, tap or keyboard focus shows a tooltip through <ChartTips/>.
 */
export const BLUE = "#2a78d6", ORANGE = "#eb6834", GREEN = "#0f8a4f";

export const tip = (t: string, r: [string, string | number, string][]) => JSON.stringify({ t, r: r.map(([c, v, l]) => [c, String(v), l]) });
export const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
const compact = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 10000 ? `${+(n / 1000).toFixed(1)}K` : n0(n));

function axis(max: number): { top: number; step: number } {
  for (let p = 1; ; p *= 10) for (const f of [1, 2, 5]) {
    const step = f * p;
    if (Math.ceil(max / step) <= 4) return { top: Math.max(step, Math.ceil(max / step) * step), step };
  }
}

export interface Bin { key: string; label: string; short: string; a: number; b?: number }

/** Columns over time. With b, the two parts are stacked: a at the base, b on top. */
export function Columns({ bins, a, b, fmt = n0 }: { bins: Bin[]; a: { label: string; color: string }; b?: { label: string; color: string }; fmt?: (n: number) => string }) {
  const totals = bins.map((x) => x.a + (b ? x.b ?? 0 : 0));
  const { top, step } = axis(Math.max(1, ...totals));
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => top - i * step);
  const peak = totals.indexOf(Math.max(...totals));
  const every = Math.max(1, Math.ceil(bins.length / 7));
  return (
    <div className="cols lm-cols">
      <div className="cols-y" aria-hidden>{ticks.map((t) => <span key={t}>{compact(t)}</span>)}</div>
      <div className="cols-plot">
        <div className="cols-grid" aria-hidden>{ticks.map((t) => <i key={t} />)}</div>
        {bins.map((x, i) => {
          const rows: [string, string, string][] = [[a.color, fmt(x.a), a.label]];
          if (b) rows.push([b.color, fmt(x.b ?? 0), b.label]);
          return (
            <div className="col-slot" key={x.key} tabIndex={0} data-tip={tip(x.label, rows)} aria-label={`${x.label}: ${rows.map((r) => `${r[1]} ${r[2]}`).join(", ")}`}>
              {totals[i] > 0 && (
                <div className="col-stack" style={{ height: `${(totals[i] / top) * 100}%` }}>
                  {b && (x.b ?? 0) > 0 && <span style={{ flexGrow: x.b, background: b.color }} />}
                  {x.a > 0 && <span style={{ flexGrow: x.a, background: a.color }} />}
                  {i === peak && <b className="col-cap">{compact(totals[i])}</b>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="cols-x" aria-hidden>{bins.map((x, i) => <span key={x.key}>{i % every ? "" : x.short}</span>)}</div>
    </div>
  );
}

/** Lead journey: how many got to each step, and the share kept from the step before. */
export function Funnel({ steps }: { steps: { label: string; n: number }[] }) {
  const max = Math.max(1, steps[0]?.n ?? 0);
  return (
    <div className="lm-funnel">
      {steps.map((s, i) => {
        const prev = i ? steps[i - 1].n : 0;
        const kept = i && prev ? Math.round((s.n / prev) * 100) : null;
        const all = Math.round((s.n / max) * 100);
        return (
          <div key={s.label} className="lm-fn" tabIndex={0} data-tip={tip(s.label, [[BLUE, n0(s.n), "leads"], [BLUE, `${all}%`, "of all leads"], ...(kept != null ? [[BLUE, `${kept}%`, `of ${steps[i - 1].label.toLowerCase()}`] as [string, string, string]] : [])])}>
            <span className="lm-fn-l">{s.label}</span>
            <span className="lm-fn-t"><i style={{ width: `${(s.n / max) * 100}%`, background: BLUE }} /></span>
            <b>{n0(s.n)}</b>
            <em>{kept == null ? "" : `${kept}%`}</em>
          </div>
        );
      })}
    </div>
  );
}

export function HBars({ rows, unit, empty, color = BLUE }: { rows: { label: string; n: number; note?: string; href?: string }[]; unit: string; empty: string; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  const total = rows.reduce((a, r) => a + r.n, 0);
  if (!total) return <p className="muted">{empty}</p>;
  return (
    <div className="hbars">
      {rows.map((r) => {
        const Tag = r.href ? "a" : "div";
        return (
          <Tag className="hb" key={r.label} href={r.href} tabIndex={0} data-tip={tip(r.label, [[color, n0(r.n), `${unit}, ${Math.round((r.n / total) * 100)}%`], ...(r.note ? [["transparent", "", r.note] as [string, string, string]] : [])])}>
            <span className="hb-l">{r.label}</span>
            <span className="hb-t"><i style={{ width: `${(r.n / max) * 100}%`, background: color, minWidth: r.n ? 4 : 0 }} /></span>
            <b>{n0(r.n)}</b>
          </Tag>
        );
      })}
    </div>
  );
}

export function Meter({ value, max }: { value: number; max: number }) {
  return <span className="lm-meter" role="img" aria-label={`${value} of ${max}`}><i style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></span>;
}
