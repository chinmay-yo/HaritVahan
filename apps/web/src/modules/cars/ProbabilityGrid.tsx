// Every electric car against every hybrid and combustion car: the share of Monte Carlo runs in which the electric car
// has the lower lifetime footprint, with the break-even distance underneath. The grid is a table, so it reads the same
// to a screen reader as it looks.
import { ChartFrame } from "../../components";
import type { VehicleComparison } from "../../services/types";
import { kmText, seqLevel } from "./carsData";
import s from "./cars.module.css";

export function ProbabilityGrid({ cmp, selected, other, onPick }: { cmp: VehicleComparison; selected?: string; other?: string; onPick: (ev: string, other: string) => void }) {
  const evs = cmp.vehicles.filter((v) => v.group === "electric").sort((a, b) => a.per_km.total - b.per_km.total);
  const rest = cmp.vehicles.filter((v) => v.group !== "electric").sort((a, b) => a.per_km.total - b.per_km.total);
  const cell = (ev: string, o: string) => cmp.pairs.find((p) => p.ev === ev && p.other === o);
  const lvl = ["s1", "s2", "s3", "s4", "s5"] as const;
  return (
    <ChartFrame testId="car-probability" title="How often is the electric car lower?"
      description={`Share of ${cmp.monte_carlo.runs.toLocaleString("en-IN")} Monte Carlo runs in which each electric car has lower lifetime emissions than each hybrid or combustion car over ${kmText(cmp.settings.lifetime_km)}, with the break-even distance.`}
      context={{ unit: "% of runs; break-even km", scenario: `${cmp.grid.label}, ${kmText(cmp.settings.lifetime_km)}`, method: `${cmp.monte_carlo.runs.toLocaleString("en-IN")} shared triangular draws` }}>
      <div className={s.scroll}>
        <table className={s.heat}>
          <caption className="sr-only">Rows are electric cars, columns are hybrid and combustion cars. Each cell gives the share of runs in which the electric car is lower, and the break-even distance.</caption>
          <thead>
            <tr>
              <td />
              {rest.map((o) => <th key={o.id} scope="col" title={o.name}>{o.model}<br /><small className={s.muted}>{o.powertrain_label}</small></th>)}
            </tr>
          </thead>
          <tbody>
            {evs.map((ev) => (
              <tr key={ev.id} className={ev.id === selected ? s.heatSel : undefined}>
                <th scope="row" title={ev.name}>{ev.model}</th>
                {rest.map((o) => {
                  const p = cell(ev.id, o.id);
                  if (!p) return <td key={o.id} className={s.na}>—</td>;
                  const pct = Math.round(p.p_ev_lower * 100);
                  const be = p.breakeven_km === null ? "no payback" : p.breakeven_km === 0 ? "lower from the start" : `pays back at ${kmText(p.breakeven_km)}`;
                  const active = (selected === ev.id && other === o.id) || (selected === o.id && other === ev.id);
                  return (
                    <td key={o.id} className={s[lvl[seqLevel(p.p_ev_lower, 0, 1) - 1]]} style={active ? { outline: "2px solid var(--ink)", outlineOffset: -2 } : undefined}>
                      <button type="button" onClick={() => onPick(ev.id, o.id)} aria-label={`${ev.name} against ${o.name}: lower in ${pct}% of runs, ${be}. Show this pair.`}>
                        <b>{pct}%</b>
                        <small>{p.breakeven_km === null ? "no payback" : p.breakeven_km === 0 ? "from 0 km" : kmText(p.breakeven_km)}</small>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={s.heatKey} aria-hidden="true">
        <span>0%</span>{lvl.map((l) => <i key={l} className={s[l]} />)}<span>100% of runs with the electric car lower</span>
      </div>
      <p className={s.note} style={{ marginTop: 8 }}>Break-even is where the cumulative lines cross on the central estimate; “no payback” means they do not cross within {kmText(600_000)}.</p>
    </ChartFrame>
  );
}
