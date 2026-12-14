// How much the electricity behind the plug matters: each electric car's lifetime g CO2e/km on today's grid, on a
// decarbonising grid and on rooftop solar, against the band the hybrid and combustion cars occupy (they do not change
// with the grid). Marker shape carries the grid, so the chart reads without colour.
import { ChartFrame } from "../../components";
import type { Column } from "../../components";
import { fmtNum } from "../../lib/format";
import { linear, niceDomain } from "../../lib/scale";
import { api } from "../../services/api";
import { useQuery } from "../../services/query";
import type { GridScenario, VehicleComparison } from "../../services/types";
import { useWidth } from "../network/SupplyChainWeb";
import { kmText } from "./carsData";
import s from "./cars.module.css";

const GRIDS: { id: GridScenario; label: string }[] = [
  { id: "today", label: "Today's grid" },
  { id: "decarbonising", label: "Decarbonising grid" },
  { id: "solar", label: "Rooftop solar" },
];

function Marker({ grid, x, y, active }: { grid: GridScenario; x: number; y: number; active: boolean }) {
  const r = active ? 6 : 5;
  const sw = active ? 2 : 1.5;
  if (grid === "today") return <circle cx={x} cy={y} r={r} fill="var(--ink)" stroke="var(--sheet)" strokeWidth={1.5} />;
  if (grid === "decarbonising") return <circle cx={x} cy={y} r={r} fill="var(--sheet)" stroke="var(--ink)" strokeWidth={sw} />;
  return <rect x={x - r} y={y - r} width={r * 2} height={r * 2} transform={`rotate(45 ${x} ${y})`} fill="var(--sheet)" stroke="var(--ink)" strokeWidth={sw} />;
}

export function GridShift({ lifetime, current, onSelect, selected }: { lifetime: number; current: GridScenario; selected?: string; onSelect: (id: string) => void }) {
  const qs = {
    today: useQuery(`cars:compare:today:${lifetime}`, (sig) => api.vehiclesCompare("today", lifetime, sig)),
    decarbonising: useQuery(`cars:compare:decarbonising:${lifetime}`, (sig) => api.vehiclesCompare("decarbonising", lifetime, sig)),
    solar: useQuery(`cars:compare:solar:${lifetime}`, (sig) => api.vehiclesCompare("solar", lifetime, sig)),
  };
  const [ref, width] = useWidth<HTMLDivElement>();
  const all = GRIDS.map((g) => qs[g.id].data);
  if (all.some((d) => !d)) return <div ref={ref} className={s.note}>Loading the three grid settings…</div>;
  const [today, decarb, solar] = all as VehicleComparison[];
  const val = (d: VehicleComparison, id: string) => d.vehicles.find((v) => v.id === id)?.per_km.total ?? 0;
  const evs = today.vehicles.filter((v) => v.group === "electric").sort((a, b) => a.per_km.total - b.per_km.total);
  const others = today.vehicles.filter((v) => v.group !== "electric");
  const lo = Math.min(...others.map((o) => o.per_km.total));
  const hi = Math.max(...others.map((o) => o.per_km.total));
  const best = others.find((o) => o.per_km.total === lo)!;
  const data: Record<GridScenario, VehicleComparison> = { today, decarbonising: decarb, solar };

  const w = Math.max(width, 300);
  const rowH = 34;
  const M = { top: 34, right: 12, bottom: 30, left: 96 };
  const h = M.top + evs.length * rowH + M.bottom;
  const x = linear(niceDomain(0, Math.max(hi, ...evs.map((e) => val(today, e.id))), 5), [M.left, w - M.right]);
  const rowsForTable = evs.map((e) => ({ id: e.id, name: e.name, today: val(today, e.id), decarbonising: val(decarb, e.id), solar: val(solar, e.id) }));
  const cols: Column<(typeof rowsForTable)[number]>[] = [
    { key: "name", header: "Electric car" },
    ...GRIDS.map((g) => ({ key: g.id, header: g.label, unit: "g/km", align: "right" as const, value: (r: (typeof rowsForTable)[number]) => r[g.id], render: (r: (typeof rowsForTable)[number]) => fmtNum(r[g.id], 0) })),
  ];

  return (
    <ChartFrame testId="car-grid-shift" title="What cleaner electricity does"
      description={`Lifetime g CO2e per km of each electric car on today's grid, a decarbonising grid and rooftop solar over ${kmText(lifetime)}, against the hybrid and combustion cars, which range from ${fmtNum(lo, 0)} to ${fmtNum(hi, 0)} g/km.`}
      context={{ unit: "g CO₂e per km", scenario: kmText(lifetime) }}
      table={{ columns: cols, rows: rowsForTable, rowKey: (r) => r.id, onRowClick: (r) => onSelect(r.id), exportName: `cars_grid_shift_${lifetime}` }}>
      <ul className={s.legend} aria-label="Legend">
        {GRIDS.map((g) => (
          <li key={g.id}>
            <svg className={s.legendMark} width={14} height={14} aria-hidden="true"><Marker grid={g.id} x={7} y={7} active={false} /></svg>
            {g.label}
          </li>
        ))}
        <li><span className={s.swatch} style={{ background: "var(--sheet-sunk)", border: "1px solid var(--rule-strong)" }} />Hybrid and combustion cars</li>
      </ul>
      <div ref={ref}>
        <svg width={w} height={h} role="img" aria-label="Electric cars' lifetime emissions under three electricity settings" style={{ display: "block", overflow: "visible" }}>
          <rect x={x(lo)} y={M.top - 10} width={Math.max(1, x(hi) - x(lo))} height={evs.length * rowH + 10} fill="var(--sheet-sunk)" stroke="var(--rule-strong)" strokeDasharray="3 3" />
          <line x1={x(lo)} x2={x(lo)} y1={M.top - 10} y2={M.top + evs.length * rowH} stroke="var(--ink-2)" strokeWidth={1.5} />
          <text className={s.raceAxis} x={x(lo) + 4} y={M.top - 16}>{best.model} {fmtNum(lo, 0)}</text>
          <text className={s.raceAxis} x={x(hi)} y={M.top - 16} textAnchor="end">{fmtNum(hi, 0)}</text>
          {x.ticks(5).map((t) => (
            <g key={t}>
              <line className={s.raceGrid} x1={x(t)} x2={x(t)} y1={M.top + evs.length * rowH} y2={M.top + evs.length * rowH + 4} />
              <text className={s.raceAxis} x={x(t)} y={h - 12} textAnchor="middle">{fmtNum(t, 0)}</text>
            </g>
          ))}
          {evs.map((e, i) => {
            const cy = M.top + i * rowH + rowH / 2;
            const xs = GRIDS.map((g) => x(val(data[g.id], e.id)));
            return (
              <g key={e.id} onClick={() => onSelect(e.id)} style={{ cursor: "pointer" }}>
                <text x={M.left - 10} y={cy + 4} textAnchor="end" fontSize={12} fontWeight={e.id === selected ? 600 : 400} fill={e.id === selected ? "var(--harit)" : "var(--ink)"}>{e.model}</text>
                <line x1={Math.min(...xs)} x2={Math.max(...xs)} y1={cy} y2={cy} stroke="var(--ink-2)" strokeWidth={1.5} />
                {GRIDS.map((g, j) => <Marker key={g.id} grid={g.id} x={xs[j]} y={cy} active={g.id === current} />)}
              </g>
            );
          })}
        </svg>
      </div>
      <p className={s.note} style={{ marginTop: 6 }} data-testid="grid-shift-note">{summary(evs.map((e) => e.id), lo, best.name, (id, g) => val(data[g], id))}</p>
    </ChartFrame>
  );
}

/** Computed sentence: how many electric cars fall below the lowest hybrid or combustion car under each grid setting. */
function summary(ids: string[], lo: number, bestName: string, at: (id: string, g: GridScenario) => number): string {
  const n = ids.length;
  const count = (g: GridScenario) => ids.filter((id) => at(id, g) < lo).length;
  const say = (k: number) => (k === 0 ? "none" : k === n ? `all ${n}` : `${k} of ${n}`);
  return `Electric cars below the lowest hybrid or combustion car (the ${bestName}, ${fmtNum(lo, 0)} g/km): ${say(count("today"))} on today's grid, ${say(count("decarbonising"))} on a decarbonising grid and ${say(count("solar"))} on rooftop solar.`;
}
