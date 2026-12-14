// The cars as selectable cards (the team's ten, then any added in the workbench, marked Added), grouped by powertrain: lifetime g CO2e/km, its Monte Carlo range, the phase split
// as a thin bar and the recyclability index.
import { Icon } from "../../components";
import type { VehicleComparison } from "../../services/types";
import { GROUPS, PHASES, POWERTRAIN_ICON, gkm } from "./carsData";
import s from "./cars.module.css";

type Row = VehicleComparison["vehicles"][number];

export function CarStrip({ rows, selected, onSelect }: { rows: Row[]; selected?: string; onSelect: (id: string) => void }) {
  return (
    <div className={s.strip} data-testid="car-strip">
      {GROUPS.map((g) => {
        const list = rows.filter((r) => r.group === g.key).sort((a, b) => a.per_km.total - b.per_km.total);
        if (!list.length) return null;
        return (
          <div key={g.key} className={s.stripGroup} role="group" aria-label={g.label} style={{ "--span": Math.min(5, list.length) }}>
            <div className={s.stripLabel}>{g.label}</div>
            <div className={s.stripCards}>
              {list.map((r) => (
                <button key={r.id} type="button" className={s.card} aria-pressed={r.id === selected} onClick={() => onSelect(r.id)} data-car={r.id}
                  aria-label={`${r.origin === "USER" ? "Added car: " : ""}${r.name} ${r.variant}: ${gkm(r.per_km.total)} over its lifetime, ${Math.round(r.uncertainty.p5)} to ${Math.round(r.uncertainty.p95)} in 90% of runs; recyclability ${r.end_of_life.index.toFixed(1)} out of 10`}>
                  <span className={s.cardTop}><Icon name={POWERTRAIN_ICON[r.powertrain]} size={13} />{r.powertrain_label}{r.battery_kwh ? `, ${r.battery_kwh} kWh` : ""}
                    {r.origin === "USER" && <span className={s.addedTag} aria-hidden="true">Added</span>}</span>
                  <span className={s.cardName}><small>{r.brand}</small><span>{r.model}</span></span>
                  <span className={s.cardFig}><b>{Math.round(r.per_km.total)}</b><span>g/km</span></span>
                  <span className={s.cardRange}>{Math.round(r.uncertainty.p5)}–{Math.round(r.uncertainty.p95)} in 90% of runs</span>
                  <span className={s.mini} aria-hidden="true">
                    {PHASES.map((p) => <span key={p.key} style={{ flexGrow: r.per_km[p.key], background: p.token }} />)}
                  </span>
                  <span className={s.hri}>Recyclability <b>{r.end_of_life.index.toFixed(1)}</b>/10</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
