// Cumulative lifetime emissions against distance driven. A car starts at its production footprint and climbs at its
// per-km driving rate; where an electric car's line crosses another car's, it has paid back its larger production
// footprint. The selected car is the solid line, the comparison car is dashed and the other cars stay faint for context.
import { useMemo, useState } from "react";
import type { MouseEvent } from "react";
import { ChartFrame, Select } from "../../components";
import type { Column } from "../../components";
import { fmtNum } from "../../lib/format";
import { linear, niceDomain } from "../../lib/scale";
import type { VehicleComparison } from "../../services/types";
import { useWidth } from "../network/SupplyChainWeb";
import { GROUPS, breakevenSentence, kmText, pairFor } from "./carsData";
import s from "./cars.module.css";

type Row = VehicleComparison["vehicles"][number];
const M = { top: 30, right: 132, bottom: 40, left: 52 };

export function LifetimeRace({ cmp, car, other, onOther }: { cmp: VehicleComparison; car: Row; other: Row | undefined; onOther: (id: string) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hoverI, setHoverI] = useState<number | null>(null);
  const km = cmp.curves.km;
  const series = cmp.curves.series;
  const w = Math.max(width, 360);
  const h = 340;
  const yMax = useMemo(() => Math.max(...Object.values(series).flatMap((pts) => pts.map((p) => p[1]))), [series]);
  const x = linear([0, km[km.length - 1]], [M.left, w - M.right]);
  const y = linear(niceDomain(0, yMax, 5), [h - M.bottom, M.top]);
  const path = (id: string) => (series[id] ?? []).map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
  const at = (id: string, i: number) => series[id]?.[i]?.[1] ?? 0;
  const last = km.length - 1;

  // EV-first pair, whichever of the two was selected.
  const pair = other ? pairFor(cmp.pairs, car.id, other.id) : undefined;
  const ev = pair ? (pair.flipped ? other! : car) : car;
  const nonEv = pair ? (pair.flipped ? car : other!) : other;
  const be = pair?.breakeven_km ?? null;
  const beVisible = be !== null && be > 0 && be <= km[last];
  const beY = beVisible ? y(interp(series[ev.id] ?? [], be!)) : 0;

  // End labels, pushed apart when they would overlap.
  let ya = y(at(car.id, last));
  let yb = other ? y(at(other.id, last)) : 0;
  if (other && Math.abs(ya - yb) < 30) {
    const mid = (ya + yb) / 2;
    if (ya <= yb) { ya = mid - 15; yb = mid + 15; } else { ya = mid + 15; yb = mid - 15; }
  }

  const onMove = (e: MouseEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = M.left + ((e.clientX - box.left) / box.width) * (w - M.left - M.right);
    const v = (px - M.left) / (w - M.left - M.right) * km[last];
    setHoverI(Math.max(0, Math.min(last, Math.round(v / (km[1] - km[0])))));
  };

  const options = GROUPS.flatMap((g) => cmp.vehicles.filter((r) => r.group === g.key && r.id !== car.id).map((r) => ({ value: r.id, label: `${r.name} (${r.powertrain_label.toLowerCase()})` })));
  const tableRows = km.map((k, i) => ({ k, i })).filter((r) => r.k % 25000 === 0);
  const cols: Column<{ k: number; i: number }>[] = [
    { key: "k", header: "Distance", unit: "km", align: "right", value: (r) => r.k, render: (r) => r.k.toLocaleString("en-IN") },
    ...cmp.vehicles.map((v) => ({ key: v.id, header: v.name, unit: "t CO₂e", align: "right" as const, value: (r: { i: number }) => at(v.id, r.i), render: (r: { i: number }) => fmtNum(at(v.id, r.i), 1) })),
  ];

  return (
    <ChartFrame testId="car-race" title="When does an electric car pay back its battery?"
      description={`Cumulative tonnes of CO2e against kilometres driven, from 0 to ${kmText(km[last])}, for ${cmp.vehicles.length} cars on ${cmp.grid.label.toLowerCase()}. ${breakevenSentence(pair, ev, nonEv ?? ev)}`}
      context={{ unit: "t CO₂e, cumulative", scenario: cmp.grid.label, boundary: "Production at 0 km, then driving and maintenance" }}
      table={{ columns: cols, rows: tableRows, rowKey: (r) => String(r.k), exportName: `cars_cumulative_${cmp.grid.id}` }}>
      <div className={s.raceControls}>
        <span className={s.raceKey}><span className={s.raceKeyA} />{car.name}</span>
        <span className={s.raceKey}><span className={s.raceKeyB} />compared with</span>
        <span style={{ flex: "0 1 300px", minWidth: 200 }}>
          <Select value={other?.id ?? ""} onChange={onOther} options={options} ariaLabel="Car to compare with" testId="race-other" />
        </span>
        <span className={s.raceKey}><span className={s.raceKeyO} />other cars</span>
      </div>
      <div ref={ref} className={s.race}>
        <svg className={s.raceSvg} width={w} height={h} role="img" aria-label={`Cumulative emissions of ${car.name}${other ? ` and ${other.name}` : ""} by distance`}>
          {y.ticks(5).map((t) => (
            <g key={t}>
              <line className={s.raceGrid} x1={M.left} x2={w - M.right} y1={y(t)} y2={y(t)} />
              <text className={s.raceAxis} x={M.left - 8} y={y(t) + 4} textAnchor="end">{fmtNum(t, 0)}</text>
            </g>
          ))}
          {x.ticks(6).map((t) => (
            <text key={t} className={s.raceAxis} x={x(t)} y={h - M.bottom + 18} textAnchor="middle">{(t / 1000).toLocaleString("en-IN")}</text>
          ))}
          <text className={s.raceAxis} x={w - M.right} y={h - 6} textAnchor="end">thousand km driven</text>
          <text className={s.raceAxis} x={M.left - 8} y={12} textAnchor="end">t CO₂e</text>
          <line className={s.raceLife} x1={x(cmp.settings.lifetime_km)} x2={x(cmp.settings.lifetime_km)} y1={M.top} y2={h - M.bottom} />
          <text className={s.raceAxis} x={x(cmp.settings.lifetime_km) + 4} y={M.top - 6}>lifetime used for g/km</text>
          {cmp.vehicles.filter((v) => v.id !== car.id && v.id !== other?.id).map((v) => <path key={v.id} className={s.raceOther} d={path(v.id)} />)}
          {other && <path className={s.raceB} d={path(other.id)} data-testid="race-line-other" />}
          <path className={s.raceA} d={path(car.id)} data-testid="race-line-car" />
          <text className={s.raceLabel} x={w - M.right + 8} y={ya + 4}>{car.model}</text>
          <text className={s.raceAxis} x={w - M.right + 8} y={ya + 18}>{fmtNum(at(car.id, last), 0)} t</text>
          {other && <>
            <text className={s.raceLabelB} x={w - M.right + 8} y={yb + 4}>{other.model}</text>
            <text className={s.raceAxis} x={w - M.right + 8} y={yb + 18}>{fmtNum(at(other.id, last), 0)} t</text>
          </>}
          {beVisible && (
            <g data-testid="race-breakeven">
              <line className={s.raceHover} x1={x(be!)} x2={x(be!)} y1={beY} y2={h - M.bottom} strokeDasharray="3 3" />
              <circle className={s.raceBreak} cx={x(be!)} cy={beY} r={6} />
              <text className={s.raceBreakText} x={x(be!) + (x(be!) > w - M.right - 150 ? -10 : 10)} y={beY - 12} textAnchor={x(be!) > w - M.right - 150 ? "end" : "start"}>
                Break-even ≈ {kmText(be!)}
              </text>
            </g>
          )}
          {hoverI !== null && (
            <g pointerEvents="none">
              <line className={s.raceHover} x1={x(km[hoverI])} x2={x(km[hoverI])} y1={M.top} y2={h - M.bottom} />
              <circle className={s.raceBreak} cx={x(km[hoverI])} cy={y(at(car.id, hoverI))} r={4} />
              {other && <circle className={s.raceBreak} cx={x(km[hoverI])} cy={y(at(other.id, hoverI))} r={4} />}
            </g>
          )}
          <rect x={M.left} y={M.top} width={Math.max(0, w - M.left - M.right)} height={h - M.top - M.bottom} fill="transparent"
            onPointerMove={onMove} onPointerLeave={() => setHoverI(null)} />
        </svg>
        {hoverI !== null && (
          <div className={s.tip} style={{ top: 8, left: Math.min(x(km[hoverI]) + 12, w - 250) }} role="presentation">
            <b>After {kmText(km[hoverI])}</b>
            <dl>
              <dt>{car.name}</dt><dd>{fmtNum(at(car.id, hoverI), 1)} t</dd>
              {other && <><dt>{other.name}</dt><dd>{fmtNum(at(other.id, hoverI), 1)} t</dd>
                <dt>Difference</dt><dd>{fmtNum(at(car.id, hoverI) - at(other.id, hoverI), 1)} t</dd></>}
            </dl>
          </div>
        )}
      </div>
      {other && <p className={s.sentence} data-testid="race-sentence">{pair
        ? `${breakevenSentence(pair, ev, nonEv ?? ev)} In ${Math.round(pair.p_ev_lower * 100)}% of Monte Carlo runs the ${ev.name} is lower over ${kmText(cmp.settings.lifetime_km)}.`
        : car.group === "electric"
          ? `Both are electric cars. Pick a hybrid, petrol, diesel or CNG car to see when the ${car.name} pays back its battery.`
          : `Neither is an electric car. Pick an electric car to see the payback against the ${car.name}.`}</p>}
    </ChartFrame>
  );
}

/** Linear interpolation on a [km, t] series. */
function interp(pts: [number, number][], k: number): number {
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][0] >= k) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + ((k - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return pts[pts.length - 1]?.[1] ?? 0;
}
