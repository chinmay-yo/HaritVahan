// End of life: the recyclability index of every car (mass recovered as material over kerb mass, out of 10), what is
// recovered and lost in the selected car, material by material and component by component, and the avoided-burden
// credit, which is reported beside the totals and never subtracted from them.
import { ChartFrame, Panel, SourceBadge } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { fmtNum, fmtPct } from "../../lib/format";
import type { CarEolMaterial, VehicleComparison, VehicleDetail } from "../../services/types";
import { groupRows } from "./carsData";
import s from "./cars.module.css";

type Row = VehicleComparison["vehicles"][number];

export function EndOfLife({ cmp, car, detail, onSelect }: { cmp: VehicleComparison; car: Row; detail?: VehicleDetail; onSelect: (id: string) => void }) {
  const wb = useWorkbench();
  const eol = detail?.end_of_life ?? car.end_of_life;
  const mats = [...eol.by_material].sort((a, b) => b.mass_kg - a.mass_kg);
  const maxMass = Math.max(1, ...mats.map((m) => m.mass_kg));
  const comps = [...(eol.by_component ?? [])].sort((a, b) => b.mass_kg - a.mass_kg);
  const matCols: Column<CarEolMaterial>[] = [
    { key: "label", header: "Material" },
    { key: "mass_kg", header: "In the car", unit: "kg", align: "right", value: (m) => m.mass_kg, render: (m) => fmtNum(m.mass_kg, 1) },
    { key: "recovery_rate", header: "Recovery rate", align: "right", value: (m) => m.recovery_rate, render: (m) => fmtPct(m.recovery_rate, 0) },
    { key: "recovered_kg", header: "Recovered", unit: "kg", align: "right", value: (m) => m.recovered_kg, render: (m) => fmtNum(m.recovered_kg, 1) },
    { key: "lost_kg", header: "Lost", unit: "kg", align: "right", value: (m) => m.lost_kg, render: (m) => fmtNum(m.lost_kg, 1) },
  ];

  return (
    <div className={s.stack}>
      <ChartFrame testId="car-hri" title="Recyclability index at end of life"
        description={`Recyclability index out of 10 for ${cmp.vehicles.length} cars: the share of kerb mass recovered as material when the car is scrapped in India today.`}
        context={{ unit: "index out of 10", boundary: "Material recovery at end of life", method: "Mass recovered ÷ kerb mass × 10" }}
        table={{ columns: [
          { key: "name", header: "Car", value: (r: Row) => r.name },
          { key: "index", header: "Index", unit: "/10", align: "right", value: (r: Row) => r.end_of_life.index, render: (r: Row) => fmtNum(r.end_of_life.index, 2) },
          { key: "recovered", header: "Recovered", unit: "kg", align: "right", value: (r: Row) => r.end_of_life.recovered_kg, render: (r: Row) => fmtNum(r.end_of_life.recovered_kg, 0) },
          { key: "kerb", header: "Kerb weight", unit: "kg", align: "right", value: (r: Row) => r.end_of_life.kerb_kg, render: (r: Row) => fmtNum(r.end_of_life.kerb_kg, 0) },
          { key: "credit", header: "Avoided-burden credit (separate)", unit: "kg CO₂e", align: "right", value: (r: Row) => -r.end_of_life.credit_kg, render: (r: Row) => fmtNum(-r.end_of_life.credit_kg, 0) },
        ], rows: [...cmp.vehicles].sort((a, b) => b.end_of_life.index - a.end_of_life.index), rowKey: (r: Row) => r.id, onRowClick: (r: Row) => onSelect(r.id), exportName: "cars_recyclability" }}>
        <div className={s.ringStrip} style={{ "--rings": Math.min(12, Math.max(10, cmp.vehicles.length)) }}>
          {groupRows(cmp.vehicles).map(({ group, rows }) => (
            <div key={group.key} role="group" aria-label={group.label} className={s.stripGroup} style={{ "--span": rows.length }}>
              <div className={s.stripLabel}>{group.label}</div>
              <div className={s.stripCards}>
                {[...rows].sort((a, b) => b.end_of_life.index - a.end_of_life.index).map((r) => <Ring key={r.id} r={r} active={r.id === car.id} onSelect={onSelect} />)}
              </div>
            </div>
          ))}
        </div>
        <p className={s.note}>{eol.method ?? "Mass recovered as material at end of life divided by kerb mass, × 10."}</p>
      </ChartFrame>

      <div className={s.two}>
        <ChartFrame testId="car-eol-materials" title={`What is recovered from the ${car.name}`}
          description={`Recovered and lost mass by material for the ${car.name}: ${fmtNum(eol.recovered_kg, 0)} of ${fmtNum(eol.kerb_kg, 0)} kg is recovered.`}
          context={{ unit: "kg per car", boundary: "End of life in India today" }}
          table={{ columns: matCols, rows: mats, rowKey: (m) => m.material, exportName: `eol_${car.id}` }}>
          <div className={s.recKey} aria-hidden="true"><span><i className={s.recIn} />Recovered as material</span><span><i className={s.recOut} />Lost (landfill, energy recovery, dissipated)</span></div>
          {mats.map((m) => (
            <div key={m.material} className={s.recRow} aria-label={`${m.label}: ${fmtNum(m.recovered_kg, 0)} of ${fmtNum(m.mass_kg, 0)} kg recovered (${fmtPct(m.recovery_rate, 0)})`} role="img">
              <span>{m.label}</span>
              <span className={s.recBar} style={{ width: `${(m.mass_kg / maxMass) * 100}%` }}>
                <span className={s.recIn} style={{ width: `${m.recovery_rate * 100}%` }} />
                <span className={s.recOut} style={{ flex: 1 }} />
              </span>
              <span className={s.num} style={{ textAlign: "right" }}>{fmtNum(m.mass_kg, m.mass_kg < 10 ? 1 : 0)} kg, {fmtPct(m.recovery_rate, 0)}</span>
            </div>
          ))}
        </ChartFrame>

        <div className={s.stack}>
          <Panel title="By component" subtitle="Share of each component recovered as material, out of 10">
            {comps.length === 0 ? <p className={s.note}>Loading components…</p> : (
              <ul className={s.matList} data-testid="car-eol-components">
                {comps.map((c) => (
                  <li key={c.component} className={s.matRow} style={{ gridTemplateColumns: "150px 1fr 64px" }}>
                    <span>{c.label}</span>
                    <span className={s.matBar} role="img" aria-label={`${c.label}: ${fmtNum(c.index, 1)} out of 10`}><span style={{ width: `${c.index * 10}%` }} /></span>
                    <span className={s.matVal}><b>{fmtNum(c.index, 1)}</b>/10</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Avoided-burden credit" subtitle="Shown beside the totals, never subtracted from them" testId="car-eol-credit">
            <div className={s.credit}>
              <div className={s.bigFig}><b>−{fmtNum(eol.credit_kg / 1000, 2)}</b><span>t CO₂e (−{fmtNum(eol.credit_g_per_km, 1)} g/km) if recovered metal displaces primary metal</span></div>
              {(eol.credit ?? []).map((c) => (
                <div key={c.material} className={s.note} style={{ color: "var(--ink-2)" }}>
                  {c.label}: {fmtNum(c.net_scrap_kg, 0)} kg net scrap × ({fmtNum(c.primary, 2)} − {fmtNum(c.secondary, 2)}) kg CO₂e/kg = {fmtNum(c.credit_kg, 0)} kg CO₂e{" "}
                  {c.source_ids.map((id) => <SourceBadge key={id} id={id} onOpen={(sid) => wb.openDrill({ kind: "source", id: sid })} />)}
                </div>
              ))}
              {(eol.not_credited ?? []).map((t) => <p key={t} className={s.note}>{t}</p>)}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Ring({ r, active, onSelect }: { r: Row; active: boolean; onSelect: (id: string) => void }) {
  const R = 30;
  const C = 2 * Math.PI * R;
  const v = r.end_of_life.index;
  return (
    <button type="button" className={s.ring} aria-pressed={active} onClick={() => onSelect(r.id)} data-car={r.id}
      aria-label={`${r.name}: recyclability ${fmtNum(v, 1)} out of 10, ${fmtNum(r.end_of_life.recovered_kg, 0)} of ${fmtNum(r.end_of_life.kerb_kg, 0)} kg recovered`}>
      <svg className={s.ringSvg} width={76} height={76} viewBox="0 0 76 76" aria-hidden="true">
        <circle className={s.ringTrack} cx={38} cy={38} r={R} />
        <circle className={s.ringArc} cx={38} cy={38} r={R} strokeDasharray={C} strokeDashoffset={C * (1 - v / 10)} transform="rotate(-90 38 38)" />
        <text className={s.ringValue} x={38} y={42} textAnchor="middle">{fmtNum(v, 1)}</text>
        <text className={s.ringUnit} x={38} y={55} textAnchor="middle">out of 10</text>
      </svg>
      <span className={s.ringName}>{r.model}<small>{fmtNum(r.end_of_life.recovered_kg, 0)} of {fmtNum(r.end_of_life.kerb_kg, 0)} kg</small></span>
    </button>
  );
}
