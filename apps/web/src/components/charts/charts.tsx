// Chart primitives. They receive already-computed, validated values and never calculate LCA results (agents.md §7.3).
import type { ReactNode } from "react";
import { linear, niceDomain } from "../../lib/scale";
import s from "./charts.module.css";

export type Tone = "IP" | "IA" | "GP" | "SYN" | "neutral" | "muted" | "neg" | "pos" | "none";
const toneClass = (t: Tone | undefined) => s[`t${t ?? "neutral"}`];

const pct = (v: number, lo: number, hi: number) => (hi === lo ? 0 : ((v - lo) / (hi - lo)) * 100);

/** Axis row aligned with BarList/RangePlot/Waterfall tracks. */
function Axis({ domain, ticks, title, format }: { domain: [number, number]; ticks: number[]; title?: string; format: (v: number) => string }) {
  return (
    <div className={s.axis} aria-hidden="true">
      <div />
      <div className={s.axisTrack}>
        {ticks.map((t) => <span key={t} className={s.axisTick} style={{ left: `${pct(t, domain[0], domain[1])}%` }}>{format(t)}</span>)}
      </div>
      <div className={s.axisTitle}>{title}</div>
    </div>
  );
}

export interface BarItem {
  key: string;
  label: ReactNode;
  sublabel?: ReactNode;
  value: number;
  valueLabel: ReactNode;
  valueSub?: ReactNode;
  tone?: Tone;
  ariaLabel: string;
}

/** Horizontal bars on a shared zero-based scale (negative values extend left of zero). */
export function BarList({ items, onSelect, selectedKey, axisTitle, format = (v) => String(v), showAxis = true, testId }: {
  items: BarItem[];
  onSelect?: (key: string) => void;
  selectedKey?: string | null;
  axisTitle?: string;
  format?: (v: number) => string;
  showAxis?: boolean;
  testId?: string;
}) {
  const lo = Math.min(0, ...items.map((i) => i.value));
  const hi = Math.max(0, ...items.map((i) => i.value));
  const domain = niceDomain(lo, hi, 5);
  const sc = linear(domain, [0, 100]);
  const zero = sc(0);
  return (
    <div data-testid={testId}>
      <ul className={s.barList}>
        {items.map((it) => {
          const a = sc(Math.min(0, it.value));
          const b = sc(Math.max(0, it.value));
          const Row = onSelect ? "button" : "div";
          return (
            <li key={it.key}>
              <Row className={`${s.barRow} ${selectedKey === it.key ? s.barRowSelected : ""}`} type={onSelect ? "button" : undefined}
                onClick={onSelect ? () => onSelect(it.key) : undefined} aria-label={it.ariaLabel} data-key={it.key}>
                <span className={s.barLabel}>{it.label}{it.sublabel && <small>{it.sublabel}</small>}</span>
                <span className={s.barTrack} aria-hidden="true">
                  {lo < 0 && <span className={s.barZero} style={{ left: `${zero}%` }} />}
                  <span className={`${s.barFill} ${toneClass(it.tone)}`} style={{ left: `${a}%`, width: `${Math.max(b - a, 0.4)}%` }} />
                </span>
                <span className={s.barValue}>{it.valueLabel}{it.valueSub && <small>{it.valueSub}</small>}</span>
              </Row>
            </li>
          );
        })}
      </ul>
      {showAxis && items.length > 0 && <Axis domain={domain} ticks={sc.ticks(5)} title={axisTitle} format={format} />}
    </div>
  );
}

export interface ShareSegment { key: string; label: string; code?: string; share: number; tone: Tone; valueLabel?: string; ariaLabel: string }

/** 100% bar of shares (e.g. provenance contribution). Zero shares are kept in the legend so absence is explicit. */
export function ShareBar({ segments, onSelect, tall, animate, legend = true, testId }: {
  segments: ShareSegment[];
  onSelect?: (key: string) => void;
  tall?: boolean;
  animate?: boolean;
  legend?: boolean;
  testId?: string;
}) {
  const visible = segments.filter((g) => g.share > 0);
  return (
    <div className={`${s.share} ${tall ? s.shareTall : ""}`} data-testid={testId}>
      <div className={`${s.shareTrack} ${animate ? s.soak : ""}`} role="list" aria-label="Share breakdown">
        {visible.map((g) => {
          const El = onSelect ? "button" : "span";
          return (
            <El key={g.key} role="listitem" type={onSelect ? "button" : undefined} className={`${s.shareSeg} ${toneClass(g.tone)}`}
              style={{ flexGrow: g.share, flexBasis: 0 }} onClick={onSelect ? () => onSelect(g.key) : undefined} aria-label={g.ariaLabel} title={g.ariaLabel} data-key={g.key} />
          );
        })}
      </div>
      {legend && (
        <ul className={s.legend}>
          {segments.map((g) => (
            <li key={g.key}>
              <span className={`${s.legendSwatch} ${toneClass(g.tone)}`} aria-hidden="true" />
              {g.code && <span className={s.legendCode}>{g.code}</span>}
              <span>{g.label}</span>
              <span className={s.legendPct}>{(g.share * 100).toFixed(1)}%</span>
              {g.valueLabel && <span className="muted">{g.valueLabel}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface DivergingItem { key: string; label: ReactNode; sublabel?: ReactNode; value: number; valueLabel: ReactNode; ariaLabel: string }

/** Diverging bars around zero on a fixed symmetric domain (tornado of rank correlations). */
export function Diverging({ items, domain = 1, onSelect, leftLabel, rightLabel, testId }: {
  items: DivergingItem[]; domain?: number; onSelect?: (key: string) => void; leftLabel: string; rightLabel: string; testId?: string;
}) {
  const oneSided = items.every((i) => i.value >= 0);
  if (oneSided) {
    const max = Math.max(0.1, ...items.map((i) => i.value));
    const dom = Math.min(1, Math.ceil(max * 10) / 10);
    return (
      <div data-testid={testId}>
        <ul className={s.div}>
          {items.map((it) => {
            const Row = onSelect ? "button" : "div";
            return (
              <li key={it.key}>
                <Row className={s.divRow} type={onSelect ? "button" : undefined} onClick={onSelect ? () => onSelect(it.key) : undefined} aria-label={it.ariaLabel} data-key={it.key}>
                  <span className={s.barLabel}>{it.label}{it.sublabel && <small>{it.sublabel}</small>}</span>
                  <span className={s.divTrack} aria-hidden="true">
                    <span className={s.divAxis} style={{ left: 0 }} />
                    <span className={`${s.divFill} ${s.divInc}`} style={{ left: 0, width: `${(it.value / dom) * 100}%` }} />
                  </span>
                  <span className={s.divValue}>{it.valueLabel}</span>
                </Row>
              </li>
            );
          })}
        </ul>
        <div className={s.divScale} aria-hidden="true">
          <span />
          <div><span>0 (no relation)</span><span>+{dom} {rightLabel}</span></div>
          <span />
        </div>
        <p className={s.divNote}>Every driver raises the total when it rises; none lowers it ({leftLabel} side omitted).</p>
      </div>
    );
  }
  return (
    <div data-testid={testId}>
      <ul className={s.div}>
        {items.map((it) => {
          const w = Math.min(Math.abs(it.value) / domain, 1) * 50;
          const Row = onSelect ? "button" : "div";
          return (
            <li key={it.key}>
              <Row className={s.divRow} type={onSelect ? "button" : undefined} onClick={onSelect ? () => onSelect(it.key) : undefined} aria-label={it.ariaLabel} data-key={it.key}>
                <span className={s.barLabel}>{it.label}{it.sublabel && <small>{it.sublabel}</small>}</span>
                <span className={s.divTrack} aria-hidden="true">
                  <span className={s.divAxis} />
                  <span className={`${s.divFill} ${it.value >= 0 ? s.divInc : s.divDec}`} style={it.value >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />
                </span>
                <span className={s.divValue}>{it.valueLabel}</span>
              </Row>
            </li>
          );
        })}
      </ul>
      <div className={s.divScale} aria-hidden="true">
        <span />
        <div><span>−{domain} {leftLabel}</span><span>0</span><span>+{domain} {rightLabel}</span></div>
        <span />
      </div>
    </div>
  );
}

export interface RangeRow { key: string; label: ReactNode; sublabel?: ReactNode; value: number | null; low?: number | null; high?: number | null; marker?: "dot" | "hollow" | "diamond"; valueLabel: ReactNode; ariaLabel: string }

/** Dots with optional whiskers on a shared scale; an optional shaded band marks a reference corridor. */
export function RangePlot({ rows, band, onSelect, selectedKey, axisTitle, format = (v) => String(v), includeZero = false, testId }: {
  rows: RangeRow[];
  band?: { low: number; high: number; label: string } | null;
  onSelect?: (key: string) => void;
  selectedKey?: string | null;
  axisTitle?: string;
  format?: (v: number) => string;
  includeZero?: boolean;
  testId?: string;
}) {
  const vals: number[] = [];
  rows.forEach((r) => [r.value, r.low, r.high].forEach((v) => { if (typeof v === "number") vals.push(v); }));
  if (band) vals.push(band.low, band.high);
  if (includeZero) vals.push(0);
  const domain = niceDomain(Math.min(...vals), Math.max(...vals), 5);
  const sc = linear(domain, [0, 100]);
  const ticks = sc.ticks(5);
  return (
    <div data-testid={testId}>
      <ul className={s.range}>
        {rows.map((r) => {
          const Row = onSelect ? "button" : "div";
          return (
            <li key={r.key}>
              <Row className={`${s.rangeRow} ${selectedKey === r.key ? s.rangeRowSelected : ""}`} type={onSelect ? "button" : undefined}
                onClick={onSelect ? () => onSelect(r.key) : undefined} aria-label={r.ariaLabel} data-key={r.key}>
                <span className={s.barLabel}>{r.label}{r.sublabel && <small>{r.sublabel}</small>}</span>
                <span className={s.rangeTrack} aria-hidden="true">
                  {ticks.map((t) => <span key={t} className={s.rangeGrid} style={{ left: `${sc(t)}%` }} />)}
                  {band && <span className={s.rangeBand} style={{ left: `${sc(band.low)}%`, width: `${sc(band.high) - sc(band.low)}%` }} />}
                  {typeof r.low === "number" && typeof r.high === "number" && (
                    <span className={s.rangeWhisker} style={{ left: `${sc(r.low)}%`, width: `${Math.max(sc(r.high) - sc(r.low), 0.5)}%` }} />
                  )}
                  {typeof r.value === "number" && (
                    <span className={r.marker === "diamond" ? s.rangeDiamond : `${s.rangeDot} ${r.marker === "hollow" ? s.rangeDotHollow : ""}`} style={{ left: `${sc(r.value)}%` }} />
                  )}
                </span>
                <span className={s.barValue}>{r.valueLabel}</span>
              </Row>
            </li>
          );
        })}
      </ul>
      <Axis domain={domain} ticks={ticks} title={axisTitle} format={format} />
    </div>
  );
}

export interface WaterfallStep { key: string; label: ReactNode; sublabel?: ReactNode; delta: number; valueLabel: ReactNode; ariaLabel: string }

/** Horizontal waterfall from a start total through signed steps to an end total. */
export function Waterfall({ start, steps, end, onSelect, axisTitle, format = (v) => String(v), testId }: {
  start: { label: ReactNode; value: number; valueLabel: ReactNode };
  steps: WaterfallStep[];
  end: { label: ReactNode; value: number; valueLabel: ReactNode };
  onSelect?: (key: string) => void;
  axisTitle?: string;
  format?: (v: number) => string;
  testId?: string;
}) {
  let run = start.value;
  const spans = steps.map((st) => {
    const from = run;
    run += st.delta;
    return { st, from, to: run };
  });
  const vals = [0, start.value, end.value, ...spans.flatMap((x) => [x.from, x.to])];
  const domain = niceDomain(Math.min(...vals), Math.max(...vals), 5);
  const sc = linear(domain, [0, 100]);
  const bar = (a: number, b: number, cls: string) => (
    <span className={`${s.wfBar} ${cls}`} style={{ left: `${sc(Math.min(a, b))}%`, width: `${Math.max(Math.abs(sc(b) - sc(a)), 0.4)}%` }} />
  );
  return (
    <div data-testid={testId}>
      <ul className={s.range}>
        <li>
          <div className={s.rangeRow}>
            <span className={s.barLabel}><b>{start.label}</b></span>
            <span className={s.rangeTrack} aria-hidden="true">{bar(0, start.value, s.wfTotal)}</span>
            <span className={s.barValue}><b>{start.valueLabel}</b></span>
          </div>
        </li>
        {spans.map(({ st, from, to }) => {
          const Row = onSelect ? "button" : "div";
          return (
            <li key={st.key}>
              <Row className={s.rangeRow} type={onSelect ? "button" : undefined} onClick={onSelect ? () => onSelect(st.key) : undefined} aria-label={st.ariaLabel} data-key={st.key}>
                <span className={s.barLabel}>{st.label}{st.sublabel && <small>{st.sublabel}</small>}</span>
                <span className={s.rangeTrack} aria-hidden="true">{bar(from, to, st.delta >= 0 ? s.tpos : s.tneg)}</span>
                <span className={s.barValue}>{st.valueLabel}</span>
              </Row>
            </li>
          );
        })}
        <li>
          <div className={s.rangeRow}>
            <span className={s.barLabel}><b>{end.label}</b></span>
            <span className={s.rangeTrack} aria-hidden="true">{bar(0, end.value, s.wfTotal)}</span>
            <span className={s.barValue}><b>{end.valueLabel}</b></span>
          </div>
        </li>
      </ul>
      <Axis domain={domain} ticks={sc.ticks(5)} title={axisTitle} format={format} />
    </div>
  );
}

export interface HistMarker { value: number; label: string; dashed?: boolean }

/** Histogram of sampled totals with labelled markers (median, P5, P95, deterministic). */
export function Histogram({ counts, edges, markers, highlight, format = (v) => v.toFixed(1), axisTitle, testId }: {
  counts: number[]; edges: number[]; markers: HistMarker[]; highlight?: [number, number]; format?: (v: number) => string; axisTitle: string; testId?: string;
}) {
  const W = 640, H = 220, L = 36, R = 12, T = 34, B = 36;
  const x = linear([edges[0], edges[edges.length - 1]], [L, W - R]);
  const maxC = Math.max(1, ...counts);
  const y = linear([0, maxC], [H - B, T]);
  const ticks = x.ticks(6);
  const yTicks = y.ticks(3);
  const placed: { x: number; row: number }[] = [];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true" data-testid={testId}>
      {yTicks.map((t) => <line key={`g${t}`} className={s.svgGrid} x1={L} x2={W - R} y1={y(t)} y2={y(t)} />)}
      {yTicks.map((t) => <text key={`y${t}`} className={s.svgText} x={L - 6} y={y(t) + 4} textAnchor="end">{t}</text>)}
      {counts.map((c, i) => {
        const x0 = x(edges[i]), x1 = x(edges[i + 1]);
        const mid = (edges[i] + edges[i + 1]) / 2;
        const inside = highlight ? mid >= highlight[0] && mid <= highlight[1] : false;
        return <rect key={i} className={inside ? s.svgBarIn : s.svgBar} x={x0 + 0.5} y={y(c)} width={Math.max(x1 - x0 - 1, 0.5)} height={H - B - y(c)} />;
      })}
      <line className={s.svgAxis} x1={L} x2={W - R} y1={H - B} y2={H - B} />
      {ticks.map((t) => <text key={`x${t}`} className={s.svgText} x={x(t)} y={H - B + 16} textAnchor="middle">{format(t)}</text>)}
      <text className={s.svgText} x={W - R} y={H - 4} textAnchor="end">{axisTitle}</text>
      {markers.map((m) => {
        const mx = x(m.value);
        const others = markers.filter((o) => o !== m).map((o) => x(o.value));
        const nearRight = others.some((ox) => ox > mx && ox - mx < 90);
        const nearLeft = others.some((ox) => ox < mx && mx - ox < 90);
        let anchor: "start" | "middle" | "end" = nearRight && !nearLeft ? "end" : nearLeft && !nearRight ? "start" : "middle";
        if (mx > W - 90) anchor = "end";
        if (mx < L + 60) anchor = "start";
        let row = 0;
        if (nearLeft && nearRight) row = 1;
        while (placed.some((p) => p.row === row && Math.abs(p.x - mx) < 40)) row++;
        placed.push({ x: mx, row });
        const ty = 12 + row * 13;
        const dx = anchor === "end" ? -4 : anchor === "start" ? 4 : 0;
        return (
          <g key={m.label}>
            <line className={m.dashed ? s.svgMarkerDash : s.svgMarker} x1={mx} x2={mx} y1={ty + 3} y2={H - B} />
            <text className={`${s.svgLabel} ${s.halo}`} x={mx + dx} y={ty} textAnchor={anchor}>{m.label} {format(m.value)}</text>
          </g>
        );
      })}
    </svg>
  );
}

export interface TrendPoint { x: string; y: number; highlight?: boolean; label?: string }

/** Line over ordered categories (e.g. financial years) with highlighted points. */
export function TrendLine({ points, format = (v) => v.toFixed(3), axisTitle, testId }: { points: TrendPoint[]; format?: (v: number) => string; axisTitle: string; testId?: string }) {
  const W = 640, H = 200, L = 44, R = 16, T = 22, B = 34;
  const ys = points.map((p) => p.y);
  const yd = niceDomain(Math.min(...ys), Math.max(...ys), 4);
  const y = linear(yd, [H - B, T]);
  const step = points.length > 1 ? (W - L - R) / (points.length - 1) : 0;
  const px = (i: number) => L + i * step;
  const d = points.map((p, i) => `${i ? "L" : "M"}${px(i)},${y(p.y)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true" data-testid={testId}>
      {y.ticks(4).map((t) => (
        <g key={t}>
          <line className={s.svgGrid} x1={L} x2={W - R} y1={y(t)} y2={y(t)} />
          <text className={s.svgText} x={L - 6} y={y(t) + 4} textAnchor="end">{format(t)}</text>
        </g>
      ))}
      <path className={s.svgLine} d={d} />
      {points.map((p, i) => (
        <g key={p.x}>
          <circle className={p.highlight ? s.svgPointHi : s.svgPoint} cx={px(i)} cy={y(p.y)} r={p.highlight ? 5 : 3.5} />
          <text className={s.svgText} x={px(i)} y={H - B + 16} textAnchor="middle">{p.x}</text>
          {p.label && <text className={s.svgLabel} x={px(i)} y={y(p.y) - 9} textAnchor={i === points.length - 1 ? "end" : "middle"}>{p.label}</text>}
        </g>
      ))}
      <text className={s.svgText} x={W - R} y={H - 2} textAnchor="end">{axisTitle}</text>
    </svg>
  );
}

/** Score matrix rendered as a real table (so it is its own exact-value equivalent). Scores 1 (best) to 5 (worst). */
export function Heatmap({ rows, cols, value, onSelectRow, caption, rowHeader, testId }: {
  rows: { key: string; label: ReactNode }[];
  cols: { key: string; label: string }[];
  value: (rowKey: string, colKey: string) => number | null;
  onSelectRow?: (key: string) => void;
  caption: string;
  rowHeader: string;
  testId?: string;
}) {
  return (
    <table className={s.heat} data-testid={testId}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" style={{ textAlign: "left" }}>{rowHeader}</th>
          {cols.map((c) => <th key={c.key} scope="col">{c.label}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className={onSelectRow ? s.heatRow : undefined} tabIndex={onSelectRow ? 0 : undefined}
            onClick={onSelectRow ? () => onSelectRow(r.key) : undefined}
            onKeyDown={onSelectRow ? (e: KeyboardEvent) => { if (e.key === "Enter") onSelectRow(r.key); } : undefined}>
            <th scope="row">{r.label}</th>
            {cols.map((c) => {
              const v = value(r.key, c.key);
              return <td key={c.key} className={v === null ? s.hnull : s[`h${Math.min(5, Math.max(1, Math.round(v)))}`]}>{v === null ? "n/a" : v}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export interface DumbbellRow {
  key: string;
  label: ReactNode;
  sublabel?: ReactNode;
  /** Reference value (hollow marker), for example the baseline or a published figure. */
  from: number;
  /** Compared value (filled marker). */
  to: number;
  valueLabel: ReactNode;
  ariaLabel: string;
  /** Draw this row's connector in the warning tone (for example a gap beyond tolerance). */
  flag?: boolean;
}

/** Two values per row on one scale, joined by a line: how far each item moves from its reference. */
export function Dumbbell({ rows, fromName, toName, reference, onSelect, selectedKey, axisTitle, format = (v) => String(v), includeZero = false, testId }: {
  rows: DumbbellRow[];
  fromName: string;
  toName: string;
  /** Optional vertical guide (for example the baseline total) drawn across every row. */
  reference?: { value: number; label: string } | null;
  onSelect?: (key: string) => void;
  selectedKey?: string | null;
  axisTitle?: string;
  format?: (v: number) => string;
  includeZero?: boolean;
  testId?: string;
}) {
  const vals: number[] = rows.flatMap((r) => [r.from, r.to]);
  if (reference) vals.push(reference.value);
  if (includeZero) vals.push(0);
  const domain = niceDomain(Math.min(...vals), Math.max(...vals), 5);
  const sc = linear(domain, [0, 100]);
  const ticks = sc.ticks(5);
  return (
    <div data-testid={testId} className={s.dumbbell}>
      <ul className={s.dumbLegend} aria-hidden="true">
        <li><span className={`${s.dumbDot} ${s.dumbFrom}`} />{fromName}</li>
        <li><span className={s.dumbDot} />{toName}</li>
        {reference && <li><span className={s.dumbRefKey} />{reference.label}</li>}
      </ul>
      <ul className={s.range}>
        {rows.map((r, i) => {
          const Row = onSelect ? "button" : "div";
          const a = sc(Math.min(r.from, r.to)), b = sc(Math.max(r.from, r.to));
          return (
            <li key={r.key} style={{ animationDelay: `${i * 40}ms` }} className={s.dumbItem}>
              <Row className={`${s.rangeRow} ${selectedKey === r.key ? s.rangeRowSelected : ""}`} type={onSelect ? "button" : undefined}
                onClick={onSelect ? () => onSelect(r.key) : undefined} aria-label={r.ariaLabel} data-key={r.key}>
                <span className={s.barLabel}>{r.label}{r.sublabel && <small>{r.sublabel}</small>}</span>
                <span className={s.rangeTrack} aria-hidden="true">
                  {ticks.map((t) => <span key={t} className={s.rangeGrid} style={{ left: `${sc(t)}%` }} />)}
                  {reference && <span className={s.dumbRef} style={{ left: `${sc(reference.value)}%` }} />}
                  <span className={`${s.dumbLine} ${r.flag ? s.dumbFlag : ""}`} style={{ left: `${a}%`, width: `${Math.max(b - a, 0.3)}%` }} />
                  <span className={`${s.dumbDot} ${s.dumbFrom} ${s.dumbAt}`} style={{ left: `${sc(r.from)}%` }} />
                  <span className={`${s.dumbDot} ${s.dumbAt} ${r.flag ? s.dumbDotFlag : ""}`} style={{ left: `${sc(r.to)}%` }} />
                </span>
                <span className={s.barValue}>{r.valueLabel}</span>
              </Row>
            </li>
          );
        })}
      </ul>
      <Axis domain={domain} ticks={ticks} title={axisTitle} format={format} />
    </div>
  );
}
