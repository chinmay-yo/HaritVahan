// Contribution analysis: stages, exchanges (shared filters applied server-side), materials, electricity/freight, gases.
import { BarList, ChartFrame, ErrorState, Panel, ProvenanceBadge, Skeleton } from "../../components";
import type { BarItem, Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { api } from "../../services/api";
import { useQuery } from "../../services/query";
import { fmtNum, fmtPct, humanise, stageLabel } from "../../lib/format";
import type { Bucket, DeterministicResult, InventoryRow } from "../../services/types";
import { basisText, chartContext, provTone, stageZeroLabel } from "../common/domain";
import s from "./results.module.css";

const bucketCols = (label: string): Column<Bucket>[] => [
  { key: "label", header: label, value: (b) => b.label, render: (b) => humanise(b.label) },
  { key: "value", header: "Contribution", unit: "kg CO₂e per FU", align: "right", value: (b) => b.value, render: (b) => fmtNum(b.value, 3) },
  { key: "share", header: "Share", align: "right", value: (b) => b.share, render: (b) => fmtPct(b.share, 2) },
];

function bucketBars(rows: Bucket[], label: (b: Bucket) => string): BarItem[] {
  return rows.map((b) => ({
    key: b.key, label: label(b), value: b.value, valueLabel: fmtNum(b.value, 2), valueSub: fmtPct(b.share), tone: "neutral" as const,
    sublabel: b.value === 0 ? stageZeroLabel(b.note) ?? undefined : undefined,
    ariaLabel: `${label(b)}: ${fmtNum(b.value, 2)} kg CO2e, ${fmtPct(b.share)} of the total`,
  }));
}

export function Contributions({ r }: { r: DeterministicResult }) {
  const wb = useWorkbench();
  const f = wb.filters;
  const ctx = chartContext(r);
  const key = `inventory:${wb.studyId}:${wb.versionId}:${wb.scenarioId}:${f.q}|${f.stage}|${f.prov}|${f.status}|${f.scope}`;
  const inv = useQuery(wb.studyId ? key : null, (sig) => api.inventory(wb.studyId!, {
    version_id: wb.versionId, scenario_id: wb.scenarioId, q: f.q, stage: f.stage, provenance: f.prov, status: f.status, scope: f.scope, sort: "value", order: "desc", page_size: 500,
  }, sig));

  const included = (inv.data?.rows ?? []).filter((x) => x.value !== null);
  const exchangeBars: BarItem[] = included.map((x) => ({
    key: x.exchange_id, label: x.flow_name, sublabel: `${x.exchange_id}, ${stageLabel(x.stage)}`, value: x.value as number,
    valueLabel: fmtNum(x.value, 2), valueSub: fmtPct(x.share), tone: provTone(x.provenance_class, r.product_system.synthetic),
    ariaLabel: `${x.flow_name}: ${fmtNum(x.value, 2)} kg CO2e, ${fmtPct(x.share)}, ${x.provenance_class ?? "unclassified"}`,
  }));
  const exCols: Column<InventoryRow>[] = [
    { key: "exchange_id", header: "ID" },
    { key: "flow_name", header: "Exchange" },
    { key: "stage", header: "Stage", value: (x) => stageLabel(x.stage) },
    { key: "provenance_class", header: "Provenance", render: (x) => <ProvenanceBadge value={x.provenance_class} compact /> },
    { key: "value", header: "Contribution", unit: "kg CO₂e per FU", align: "right", value: (x) => x.value, render: (x) => fmtNum(x.value, 4) },
    { key: "share", header: "Share", align: "right", value: (x) => x.share, render: (x) => fmtPct(x.share, 2) },
  ];

  return (
    <div className={s.stack}>
      <div className={s.two}>
        <Panel title="By life-cycle stage" testId="chart-stage">
          <ChartFrame title="Cradle-to-gate stages" context={ctx} basis={basisText(r)} description={`Contribution by stage for ${r.scenario.name}`}
            table={{ columns: bucketCols("Stage"), rows: r.contributions.by_stage, rowKey: (b) => b.key, onRowClick: (b) => wb.openDrill({ kind: "stage", id: b.key }), exportName: "contribution_by_stage" }}>
            <BarList items={bucketBars(r.contributions.by_stage, (b) => stageLabel(b.key))} onSelect={(k) => wb.openDrill({ kind: "stage", id: k })} format={(v) => fmtNum(v, 0)} axisTitle="kg CO₂e" />
          </ChartFrame>
        </Panel>
        <Panel title="Electricity, freight and materials" testId="chart-category">
          <ChartFrame title="By flow category" context={ctx} description="Contribution by flow category (materials, electricity, transport, components)"
            table={{ columns: bucketCols("Flow category"), rows: r.contributions.by_flow_category, rowKey: (b) => b.key, exportName: "contribution_by_flow_category" }}>
            <BarList items={bucketBars(r.contributions.by_flow_category, (b) => humanise(b.label))} format={(v) => fmtNum(v, 0)} axisTitle="kg CO₂e" />
          </ChartFrame>
        </Panel>
      </div>

      <Panel title="By exchange" subtitle="Shared filters from the Inventory page apply here" testId="chart-exchange">
        {inv.error ? <ErrorState error={inv.error} onRetry={inv.refetch} /> : !inv.data ? <Skeleton lines={8} /> : (
          <div className={s.stack}>
            {inv.data.filtered && (
              <div className={s.filterNote} data-testid="filtered-note">
                <span><b>Filtered view.</b> {included.length} contributing exchange{included.length === 1 ? "" : "s"} match the shared filters.</span>
                <span>Filtered subtotal <b>{fmtNum(inv.data.filtered_total, 2)}</b> of the study total <b>{fmtNum(inv.data.core_total, 2)}</b> kg CO₂e ({fmtPct(inv.data.filtered_share)}).</span>
                <button type="button" className="hv-link" onClick={wb.clearFilters}>Clear filters</button>
              </div>
            )}
            <ChartFrame title="Exchanges ranked by contribution" context={ctx} basis={basisText(r)} description={`Contribution by exchange, ${included.length} exchanges`}
              table={{ columns: exCols, rows: included, rowKey: (x) => x.exchange_id, onRowClick: (x) => wb.openDrill({ kind: "exchange", id: x.exchange_id }), exportName: "contribution_by_exchange" }}>
              {exchangeBars.length ? (
                <BarList items={exchangeBars} onSelect={(k) => wb.openDrill({ kind: "exchange", id: k })} format={(v) => fmtNum(v, 0)} axisTitle="kg CO₂e" />
              ) : <p className="muted">No contributing exchange matches the shared filters. Excluded, unresolved and inactive exchanges have no contribution.</p>}
            </ChartFrame>
          </div>
        )}
      </Panel>

      <div className={s.two}>
        <Panel title="By material" testId="chart-material">
          <ChartFrame title="Material and energy carriers" context={ctx} description="Contribution by material key"
            table={{ columns: bucketCols("Material"), rows: r.contributions.by_material, rowKey: (b) => b.key, onRowClick: (b) => wb.openDrill({ kind: "material", id: b.key }), exportName: "contribution_by_material" }}>
            <BarList items={bucketBars(r.contributions.by_material.slice(0, 10), (b) => humanise(b.label))} onSelect={(k) => wb.openDrill({ kind: "material", id: k })} format={(v) => fmtNum(v, 0)} axisTitle="kg CO₂e" />
          </ChartFrame>
        </Panel>
        <Panel title="By component group and gas" testId="chart-group">
          <div className={s.stack}>
            <ChartFrame title="Component groups" context={ctx} description="Contribution by component group"
              table={{ columns: bucketCols("Group"), rows: r.contributions.by_group, rowKey: (b) => b.key, exportName: "contribution_by_group" }}>
              <BarList items={bucketBars(r.contributions.by_group, (b) => humanise(b.label))} onSelect={(k) => wb.openDrill({ kind: "group", id: k })} format={(v) => fmtNum(v, 0)} axisTitle="kg CO₂e" />
            </ChartFrame>
            <ChartFrame title="Greenhouse gases (characterised)" context={{ ...ctx, method: r.method.label.split(" (")[0] }}
              description="Contribution by gas after GWP100 characterisation"
              basis="CO2E rows are literature factors reported already characterised (their gas split is not published)."
              table={{ columns: bucketCols("Gas"), rows: r.contributions.by_gas.map((g) => ({ ...g, label: g.label ?? g.key })), rowKey: (b) => b.key, exportName: "contribution_by_gas" }}>
              <BarList items={bucketBars(r.contributions.by_gas.map((g) => ({ ...g, label: g.label ?? g.key })), (b) => b.key === "CO2E" ? "Reported as CO₂e" : b.key.replace("_", " "))} format={(v) => fmtNum(v, 0)} axisTitle="kg CO₂e" />
            </ChartFrame>
          </div>
        </Panel>
      </div>
    </div>
  );
}
