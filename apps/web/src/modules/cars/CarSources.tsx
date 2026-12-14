// Sources and method: every input of the selected car with its provenance and source, the claimed-to-real-world
// consumption step, the material factors, the model's own checks, and the boundary of the comparison.
import { DataTable, Panel, ProvenanceBadge, SourceBadge, StatusLabel } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { fmtNum, fmtPct, fmtSig } from "../../lib/format";
import type { ReactNode } from "react";
import type { CarCheck, CarSpec, VehicleCatalog, VehicleComparison, VehicleDetail } from "../../services/types";
import { kmText } from "./carsData";
import s from "./cars.module.css";

type Factor = VehicleDetail["material_factors"][number];

export function CarSources({ catalog, cmp, detail }: { catalog: VehicleCatalog; cmp: VehicleComparison; detail?: VehicleDetail }) {
  const wb = useWorkbench();
  const open = (id: string) => wb.openDrill({ kind: "source", id });
  const sources = (ids: string[]) => <span className={s.chips}>{ids.map((id) => <SourceBadge key={id} id={id} onOpen={open} />)}</span>;
  const val = (v: number, unit: string | null) => `${fmtSig(v, 4)}${unit ? ` ${unit}` : ""}`;

  const specCols: Column<CarSpec>[] = [
    { key: "label", header: "Input" },
    { key: "value", header: "Value", align: "right", value: (r) => r.value, render: (r) => val(r.value, r.unit) },
    { key: "range", header: "Range", align: "right", value: (r) => (r.low === null ? null : r.low), render: (r) => (r.low === null || r.high === null ? "—" : `${fmtSig(r.low, 3)}–${fmtSig(r.high, 3)}`), nullHint: "No range: used as published" },
    { key: "provenance_class", header: "Provenance", value: (r) => r.provenance_class, render: (r) => <ProvenanceBadge value={r.provenance_class} compact /> },
    { key: "data_status", header: "Status", value: (r) => (r.data_status === "ASSUMPTION" ? "Assumption" : "Sourced") },
    { key: "source_ids", header: "Sources", value: (r) => r.source_ids.join(" "), render: (r) => sources(r.source_ids) },
    { key: "note", header: "How it was derived", value: (r) => [r.note, r.derivation].filter(Boolean).join(" "), render: (r) => <span>{r.note}{r.derivation && <><br /><span className={s.deriv}>{r.derivation}</span></>}</span> },
  ];
  const factorCols: Column<Factor>[] = [
    { key: "label", header: "Material" },
    { key: "value", header: "Production factor", unit: "kg CO₂e/kg", align: "right", value: (r) => r.value, render: (r) => fmtSig(r.value, 3) },
    { key: "recovery", header: "Recovered at end of life", align: "right", value: (r) => r.recovery, render: (r) => fmtPct(r.recovery, 0) },
    { key: "provenance_class", header: "Provenance", value: (r) => r.provenance_class, render: (r) => <ProvenanceBadge value={r.provenance_class} compact /> },
    { key: "source_ids", header: "Sources", value: (r) => [...r.source_ids, ...r.recovery_source_ids].join(" "), render: (r) => sources([...new Set([...r.source_ids, ...r.recovery_source_ids])]) },
    { key: "derivation", header: "Derivation", value: (r) => r.derivation, render: (r) => <span className={s.deriv}>{r.derivation}</span> },
  ];
  const cons = detail?.use_detail.consumption;

  return (
    <div className={s.stack}>
      <div className={s.two}>
        <Panel title="What this comparison is" testId="car-method">
          <ul className={s.list}>
            <li>{catalog.statement}</li>
            <li><b>Unit:</b> {catalog.functional_unit.description} ({catalog.functional_unit.unit}); also {catalog.functional_unit.also_reported}.</li>
            <li><b>Choice of cars:</b> {catalog.selection.rule} {catalog.selection.note}</li>
            <li><b>Real-world consumption:</b> {catalog.real_world_rule}</li>
            <li><b>Uncertainty:</b> {cmp.monte_carlo.runs.toLocaleString("en-IN")} runs, {cmp.monte_carlo.sampler}, seed {cmp.monte_carlo.seed}. Lifetime {kmText(cmp.settings.lifetime_km)} at {kmText(cmp.settings.annual_km)} a year.</li>
          </ul>
        </Panel>
        <Panel title="Boundary">
          <ul className={s.list}>
            {catalog.boundary.included.map((t) => <li key={t}><b>Included:</b> {t}</li>)}
            {catalog.boundary.separate.map((t) => <li key={t}><b>Separate:</b> {t}</li>)}
            {catalog.boundary.excluded.map((t) => <li key={t}><b>Excluded:</b> {t}</li>)}
          </ul>
        </Panel>
      </div>

      <Panel title="Electricity for charging" subtitle="The grid setting above switches between these">
        <ul className={s.list}>
          {catalog.grid_scenarios.map((g) => (
            <li key={g.id}><b>{g.label}:</b> {g.description} {sources(g.id === cmp.grid.id ? cmp.grid.source_ids : g.source_ids)}</li>
          ))}
          <li>Charging efficiency {fmtPct(cmp.grid.charging_efficiency, 0)}; batteries: HaritVahan's own pack results, {fmtNum(cmp.packs.LFP.value, 1)} kg CO₂e/kWh for LFP and {fmtNum(cmp.packs.NMC811.value, 1)} for NMC811.</li>
        </ul>
      </Panel>

      {detail && (
        <Panel title={`Inputs for the ${detail.name}`} subtitle={`${detail.variant}. Each value carries its provenance class and source; select a source to read it.`} flush testId="car-specs">
          <DataTable columns={specCols} rows={detail.specs} rowKey={(r) => r.label} caption={`Inputs for the ${detail.name}`} pageSize={0} dense exportName={`inputs_${detail.id}`} />
        </Panel>
      )}

      {cons && detail && (
        <Panel title="From the claimed figure to real-world use" subtitle={`${detail.name}, ${cons.unit}`}>
          <div className={s.two}>
            <div>
              <div className={s.bigFig}><b>{fmtNum(cons.real_world, 2)}</b><span>{cons.unit} in real use (range {fmtNum(cons.low, 1)}–{fmtNum(cons.high, 1)})</span></div>
              <p className={s.note} style={{ marginTop: 6 }}>Claimed {fmtNum(cons.claimed_raw, cons.claimed_raw >= 100 ? 0 : 1)} {cons.claimed_unit} on the {cons.cycle} cycle, which is {fmtNum(cons.claimed, 2)} {cons.unit}; real use is {fmtNum(cons.claimed_to_real, 2)} times the claimed rate.</p>
            </div>
            <ul className={s.list}>
              {cons.inputs.map((i) => (
                <li key={`${i.label}-${i.key ?? ""}`}>{i.label}: {fmtSig(i.raw ?? i.value, 4)} {i.raw_unit ?? cons.unit}{i.locator ? ` (${i.locator})` : ""} {i.source_id && <SourceBadge id={i.source_id} onOpen={open} />}</li>
              ))}
              {cons.method && <li className={s.deriv}>{cons.method}</li>}
            </ul>
          </div>
        </Panel>
      )}

      {detail && (
        <Panel title="Material factors" subtitle="Production emissions per kg of material and the share recovered at end of life" flush>
          <DataTable columns={factorCols} rows={detail.material_factors} rowKey={(r) => r.material} caption="Material factors" pageSize={0} dense exportName="car_material_factors" />
        </Panel>
      )}

      <Panel title="Checks" subtitle="The model tests itself against independent data every time it runs" testId="car-checks">
        {cmp.checks.map((c) => <CheckRow key={c.id} c={c} sources={sources} />)}
      </Panel>
    </div>
  );
}

function CheckRow({ c, sources }: { c: CarCheck; sources: (ids: string[]) => ReactNode }) {
  return (
    <div className={s.checkRow}>
      <StatusLabel status={c.status} />
      <div>
        <b>{c.label}</b> <span className={s.muted}>{c.id}</span>
        {c.note && <p className={s.note} style={{ margin: "2px 0 0" }}>{c.note}</p>}
        {c.id === "CAR-COMPOSITION" && (
          <p className={s.note} style={{ margin: "2px 0 0" }}>
            {c.rows.map((r) => `${String(r.material)} ${fmtNum(Number(r.model_pct), 1)}% (ICCT ${fmtNum(Number(r.icct_pct), 1)}%)`).join("; ")}
          </p>
        )}
        {c.source_ids.length > 0 && <div style={{ marginTop: 4 }}>{sources(c.source_ids)}</div>}
      </div>
    </div>
  );
}
