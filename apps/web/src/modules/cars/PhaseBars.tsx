// Lifetime g CO2e/km for every car, stacked by life-cycle phase, with the Monte Carlo 5th–95th percentile as a
// whisker. Rows are grouped by powertrain family and sorted lowest first within each group.
import { useRef, useState } from "react";
import type { FocusEvent, MouseEvent } from "react";
import { ChartFrame } from "../../components";
import type { Column } from "../../components";
import { fmtNum } from "../../lib/format";
import { linear, niceDomain } from "../../lib/scale";
import type { VehicleComparison } from "../../services/types";
import { PHASES, groupRows, kmText } from "./carsData";
import s from "./cars.module.css";

type Row = VehicleComparison["vehicles"][number];

export function PhaseBars({ cmp, selected, onSelect }: { cmp: VehicleComparison; selected?: string; onSelect: (id: string) => void }) {
  const rows = cmp.vehicles;
  const [hover, setHover] = useState<{ id: string; top: number } | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const max = Math.max(...rows.map((r) => Math.max(r.per_km.total, r.uncertainty.p95)));
  const [, hi] = niceDomain(0, max, 5);
  const x = linear([0, hi], [0, 100]);
  const ticks = x.ticks(5);
  const groups = groupRows(rows);
  const pct = (v: number) => `${x(v)}%`;
  const show = (id: string, el: HTMLElement) => setHover({ id, top: el.offsetTop + el.offsetHeight });
  const hovered = hover ? rows.find((r) => r.id === hover.id) : undefined;

  const cols: Column<Row>[] = [
    { key: "name", header: "Car", value: (r) => `${r.name} ${r.variant}` },
    { key: "powertrain_label", header: "Powertrain" },
    ...PHASES.map((p) => ({ key: p.key, header: p.short, unit: "g/km", align: "right" as const, value: (r: Row) => r.per_km[p.key], render: (r: Row) => fmtNum(r.per_km[p.key], 1) })),
    { key: "total", header: "Total", unit: "g/km", align: "right", value: (r) => r.per_km.total, render: (r) => fmtNum(r.per_km.total, 1) },
    { key: "p5", header: "5th percentile", unit: "g/km", align: "right", value: (r) => r.uncertainty.p5, render: (r) => fmtNum(r.uncertainty.p5, 0) },
    { key: "p95", header: "95th percentile", unit: "g/km", align: "right", value: (r) => r.uncertainty.p95, render: (r) => fmtNum(r.uncertainty.p95, 0) },
    { key: "lifetime", header: "Lifetime total", unit: "t CO₂e", align: "right", value: (r) => r.lifetime_kg.total / 1000, render: (r) => fmtNum(r.lifetime_kg.total / 1000, 1) },
  ];

  return (
    <ChartFrame testId="car-phase-bars" title="Lifetime emissions per kilometre"
      description={`Stacked bars of lifetime grams of CO2e per kilometre for ${rows.length} cars over ${kmText(cmp.settings.lifetime_km)} on ${cmp.grid.label.toLowerCase()}, split into battery production, the rest of the car's production, driving and maintenance, with the 5th to 95th percentile of ${cmp.monte_carlo.runs.toLocaleString("en-IN")} Monte Carlo runs.`}
      context={{ unit: "g CO₂e per km", scenario: `${cmp.grid.label}, ${kmText(cmp.settings.lifetime_km)}`, boundary: "Cradle to grave, without end-of-life credit", method: "IPCC AR6 GWP100" }}
      table={{ columns: cols, rows: [...rows].sort((a, b) => a.per_km.total - b.per_km.total), rowKey: (r) => r.id, onRowClick: (r) => onSelect(r.id), exportName: `cars_per_km_${cmp.grid.id}_${cmp.settings.lifetime_km}` }}>
      <ul className={s.legend} aria-label="Legend">
        {PHASES.map((p) => <li key={p.key}><span className={s.swatch} style={{ background: p.token }} />{p.label}</li>)}
        <li><span className={s.whiskerKey} aria-hidden="true" />90% of Monte Carlo runs fall inside</li>
      </ul>
      <div className={s.bars} ref={box} onMouseLeave={() => setHover(null)}>
        {groups.map(({ group, rows: list }) => (
          <div key={group.key} role="group" aria-label={group.label}>
            <div className={s.groupHead}>{group.label}</div>
            {list.map((r) => {
              const total = r.per_km.total;
              return (
                <button key={r.id} type="button" className={s.barRow} aria-pressed={r.id === selected} data-car={r.id}
                  onClick={() => onSelect(r.id)} onMouseEnter={(e: MouseEvent<HTMLButtonElement>) => show(r.id, e.currentTarget)} onFocus={(e: FocusEvent<HTMLButtonElement>) => show(r.id, e.currentTarget)} onBlur={() => setHover(null)}
                  aria-label={`${r.name}: ${fmtNum(total, 0)} grams per km; battery ${fmtNum(r.per_km.battery, 0)}, rest of production ${fmtNum(r.per_km.vehicle, 0)}, driving ${fmtNum(r.per_km.use, 0)}, maintenance ${fmtNum(r.per_km.maintenance, 0)}; 90% of runs between ${fmtNum(r.uncertainty.p5, 0)} and ${fmtNum(r.uncertainty.p95, 0)}`}>
                  <span className={s.barLabel}><span>{r.name}</span><small>{r.variant}</small></span>
                  <span className={s.track} aria-hidden="true">
                    {ticks.map((t) => <span key={t} className={s.grid} style={{ left: pct(t) }} />)}
                    <span className={s.stackBar} style={{ left: 0, width: pct(total) }}>
                      {PHASES.map((p) => (r.per_km[p.key] > 0 ? <span key={p.key} className={s.seg} style={{ flexGrow: r.per_km[p.key], flexBasis: 0, background: p.token }} /> : null))}
                    </span>
                    <span className={s.whisker} style={{ left: pct(r.uncertainty.p5), width: `calc(${pct(r.uncertainty.p95)} - ${pct(r.uncertainty.p5)})` }} />
                  </span>
                  <span className={s.barValue}><b>{fmtNum(total, 0)}</b><small>{fmtNum(r.uncertainty.p5, 0)}–{fmtNum(r.uncertainty.p95, 0)}</small></span>
                </button>
              );
            })}
          </div>
        ))}
        <div className={s.axisRow} aria-hidden="true">
          <span />
          <span className={s.axis}>{ticks.map((t) => <span key={t} style={{ left: pct(t) }}>{fmtNum(t, 0)}</span>)}</span>
          <span />
          <span className={s.axisTitle}>g CO₂e per km</span>
        </div>
        {hovered && hover && (
          <div className={s.tip} style={{ top: hover.top + 4, left: "min(220px, 30%)" }} role="presentation">
            <b>{hovered.name} {hovered.variant}</b>
            <dl>
              {PHASES.map((p) => (
                <FragmentRow key={p.key} label={p.label} swatch={p.token} value={`${fmtNum(hovered.per_km[p.key], 1)} g/km`} />
              ))}
              <FragmentRow label="Total" value={`${fmtNum(hovered.per_km.total, 1)} g/km`} />
              <FragmentRow label="Lifetime" value={`${fmtNum(hovered.lifetime_kg.total / 1000, 1)} t CO₂e`} />
              <FragmentRow label="90% of runs" value={`${fmtNum(hovered.uncertainty.p5, 0)}–${fmtNum(hovered.uncertainty.p95, 0)} g/km`} />
            </dl>
          </div>
        )}
      </div>
    </ChartFrame>
  );
}

function FragmentRow({ label, value, swatch }: { label: string; value: string; swatch?: string }) {
  return (
    <>
      <dt>{swatch && <span className={s.swatch} style={{ background: swatch, width: 10, height: 10 }} />}{label}</dt>
      <dd>{value}</dd>
    </>
  );
}
