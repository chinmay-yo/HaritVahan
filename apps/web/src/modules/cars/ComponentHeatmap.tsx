// Production emissions of every car, component by component. Each row adds up to the car's production footprint; the
// shade steps up about 2.5 times per step (150 kg, 400 kg, 1 t, 2.5 t), and every cell carries its number.
import { ChartFrame } from "../../components";
import type { Column } from "../../components";
import { fmtNum } from "../../lib/format";
import type { VehicleComparison } from "../../services/types";
import { COMPONENT_COLUMNS, HEAT_EDGES_KG, binOf, componentCells, groupRows } from "./carsData";
import s from "./cars.module.css";

type Row = VehicleComparison["vehicles"][number];
const LVL = ["s1", "s2", "s3", "s4", "s5"] as const;

export function ComponentHeatmap({ cmp, selected, onSelect }: { cmp: VehicleComparison; selected?: string; onSelect: (id: string) => void }) {
  const groups = groupRows(cmp.vehicles);
  const cells = Object.fromEntries(cmp.vehicles.map((r) => [r.id, componentCells(r)]));
  const edges = HEAT_EDGES_KG;
  const fmtCell = (v: number) => (v >= 1000 ? `${fmtNum(v / 1000, 1)} t` : `${fmtNum(v, 0)} kg`);
  const ranges = [`under ${fmtCell(edges[0])}`, ...edges.slice(0, -1).map((lo, i) => `${fmtCell(lo)} to ${fmtCell(edges[i + 1])}`), `over ${fmtCell(edges[edges.length - 1])}`];

  const cols: Column<Row>[] = [
    { key: "name", header: "Car", value: (r) => r.name },
    ...COMPONENT_COLUMNS.map((c) => ({ key: c.key, header: c.label, unit: "kg CO₂e", align: "right" as const, value: (r: Row) => cells[r.id][c.key], render: (r: Row) => fmtNum(cells[r.id][c.key], 0), nullHint: "Not part of this car" })),
    { key: "production", header: "Production total", unit: "kg CO₂e", align: "right", value: (r) => r.lifetime_kg.production, render: (r) => fmtNum(r.lifetime_kg.production, 0) },
  ];

  return (
    <ChartFrame testId="car-heatmap" title="Where each car's production footprint comes from"
      description={`Heat map of production emissions in kg CO2e by component for ${cmp.vehicles.length} cars. Rows add up to each car's production footprint; each darker shade is about 2.5 times the one before.`}
      context={{ unit: "kg CO₂e per car", boundary: "Materials, parts and assembly; driving excluded", method: "IPCC AR6 GWP100" }}
      table={{ columns: cols, rows: groups.flatMap((g) => g.rows), rowKey: (r) => r.id, onRowClick: (r) => onSelect(r.id), exportName: "cars_components" }}>
      <div className={s.scroll}>
        <table className={s.heat} data-testid="car-heatmap-table">
          <caption className="sr-only">Production emissions by component. Empty cells mean the car does not have that component.</caption>
          <thead>
            <tr>
              <td />
              {COMPONENT_COLUMNS.map((c) => <th key={c.key} scope="col" style={{ minWidth: 74 }}>{c.label}</th>)}
              <th scope="col">Production total</th>
            </tr>
          </thead>
          {groups.map(({ group, rows }) => (
            <tbody key={group.key}>
              <tr><th scope="rowgroup" colSpan={COMPONENT_COLUMNS.length + 2} style={{ textAlign: "left", color: "var(--muted)", fontWeight: 500, paddingTop: 10 }}>{group.label}</th></tr>
              {rows.map((r) => (
                <tr key={r.id} className={r.id === selected ? s.heatSel : undefined}>
                  <th scope="row">
                    <button type="button" onClick={() => onSelect(r.id)} aria-label={`Select ${r.name}`} aria-pressed={r.id === selected}>{r.name}</button>
                  </th>
                  {COMPONENT_COLUMNS.map((c) => {
                    const v = cells[r.id][c.key];
                    return v === null
                      ? <td key={c.key} className={s.na} aria-label="Not part of this car">·</td>
                      : <td key={c.key} className={s[LVL[binOf(v, edges) - 1]]}>{fmtCell(v)}</td>;
                  })}
                  <td style={{ fontWeight: 600, textAlign: "right", paddingLeft: 8 }}>{fmtNum(r.lifetime_kg.production / 1000, 1)} t</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <div className={s.heatKey} aria-hidden="true" style={{ flexWrap: "wrap" }}>
        {LVL.map((l, i) => <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 4, marginRight: 10 }}><i className={s[l]} />{ranges[i]}</span>)}
      </div>
    </ChartFrame>
  );
}
