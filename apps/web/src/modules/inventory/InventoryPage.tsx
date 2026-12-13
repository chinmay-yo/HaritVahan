// Inventory: the supply-chain network and the exchange table, with shared filters, units, evidence links and drill-down
// (features.md §7.2; ADR-0013). Imports and manual entry open as dialogs.
import { useState } from "react";
import { Button, DataTable, Dialog, ErrorState, FilterBar, Icon, PageHeader, Panel, ProvenanceBadge, StatusLabel, Tabs } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { setQuery } from "../../app/router";
import { api } from "../../services/api";
import { useQuery } from "../../services/query";
import { fmtNum, fmtPct, fmtSig, humanise, stageLabel } from "../../lib/format";
import type { InventoryRow } from "../../services/types";
import { PROV_OPTIONS, SCOPE_OPTIONS, SourceList, STAGE_OPTIONS, STATUS_OPTIONS } from "../common/domain";
import { ImportDialog, ManualEntryPanel } from "./ImportPanels";
import { SupplyChainWeb } from "../network/SupplyChainWeb";
import s from "./inventory.module.css";

const STAGE_SHORT: Record<string, string> = {
  RAW_MATERIAL_EXTRACTION: "Extraction", MATERIAL_PROCESSING: "Materials", CELL_COMPONENT_MANUFACTURE: "Cell mfg.",
  PACK_POWERTRAIN_ASSEMBLY: "Assembly", INBOUND_LOGISTICS: "Logistics",
};
const stageShort = (k: string) => STAGE_SHORT[k] ?? stageLabel(k);
const UNC_SHORT: Record<string, string> = { LOGNORMAL_PEDIGREE: "Pedigree", LOGNORMAL: "Lognormal", TRIANGULAR: "Triangular", UNIFORM: "Uniform", NORMAL: "Normal", FIXED: "Fixed", NOT_QUANTIFIED: "Not quantified" };

export function InventoryPage() {
  const wb = useWorkbench();
  const f = wb.filters;
  const panel = wb.route.query.panel ?? "";
  const key = `inventory:${wb.studyId}:${wb.versionId}:${wb.scenarioId}:${f.q}|${f.stage}|${f.prov}|${f.status}|${f.scope}`;
  const inv = useQuery(wb.studyId && wb.versionId ? key : null, (sig) => api.inventory(wb.studyId!, {
    version_id: wb.versionId, scenario_id: wb.scenarioId, q: f.q, stage: f.stage, provenance: f.prov, status: f.status, scope: f.scope, sort: "value", order: "desc", page_size: 500,
  }, sig));
  const [selected, setSelected] = useState<string | null>(null);
  const massCheck = wb.validation.data?.checks.find((c) => c.check_id === "MASS_BALANCE");
  const drillId = wb.drill?.kind === "exchange" ? wb.drill.id : selected;

  const cols: Column<InventoryRow>[] = [
    { key: "exchange_id", header: "ID", width: "52px" },
    { key: "flow_name", header: "Flow", value: (x) => x.flow_name, render: (x) => (
      <span className={s.flow}><span className={s.flowName}>{x.flow_name}</span><span className={s.flowProc}>{x.process_name}</span></span>
    ) },
    { key: "stage", header: "Stage", value: (x) => stageShort(x.stage), render: (x) => <span title={stageLabel(x.stage)}>{stageShort(x.stage)}</span> },
    { key: "quantity", header: "Quantity", unit: "per FU", align: "right", value: (x) => x.quantity, render: (x) => (
      <span className={s.qty} title={x.original_value !== null ? `Source value: ${x.original_value} ${x.original_unit}` : undefined}>
        {x.quantity === null ? <span className="muted" title="Not resolved in this scenario">—</span> : fmtSig(x.quantity, 4)} {x.unit}
        {x.original_value !== null && x.original_unit !== x.unit && <span className={s.orig}>source {x.original_value} {x.original_unit}</span>}
      </span>
    ) },
    { key: "value", header: "Contribution", unit: "kg CO₂e per FU", align: "right", value: (x) => x.value, render: (x) => (x.value === null ? null : <b style={{ fontWeight: 600 }}>{fmtNum(x.value, 3)}</b>),
      nullHint: "No contribution: excluded, unresolved or inactive in this scenario (never counted as zero)" },
    { key: "share", header: "Share", align: "right", value: (x) => x.share, render: (x) => (x.share === null ? null : fmtPct(x.share, 1)), nullHint: "No contribution in this scenario" },
    { key: "provenance_class", header: "Provenance", value: (x) => x.provenance_class ?? "UNRESOLVED", render: (x) => <ProvenanceBadge value={x.provenance_class} compact /> },
    { key: "data_status", header: "Data", value: (x) => x.data_status, render: (x) => <StatusLabel status={x.data_status} /> },
    { key: "status", header: "Status", value: (x) => x.status, render: (x) => <span title={x.status_reason ?? undefined}><StatusLabel status={x.status} /></span> },
    { key: "uncertainty_kind", header: "Uncertainty", value: (x) => UNC_SHORT[x.uncertainty_kind] ?? humanise(x.uncertainty_kind) },
    { key: "geography", header: "Geo." },
    { key: "reference_year", header: "Year", align: "right", nullHint: "Reference year not recorded" },
    { key: "source_ids", header: "Sources", sortable: false, value: (x) => x.source_ids.join("; "), render: (x) => (
      <span className={s.chips}>
        {x.source_ids.length ? <SourceList ids={x.source_ids.slice(0, 1)} /> : <span className="muted">None</span>}
        {x.source_ids.length > 1 && <button type="button" className="hv-link small" onClick={(e: { stopPropagation(): void }) => { e.stopPropagation(); wb.openDrill({ kind: "exchange", id: x.exchange_id }); }} title={x.source_ids.slice(1).join(", ")}>+{x.source_ids.length - 1}</button>}
      </span>
    ) },
  ];

  const togglePanel = (p: string) => setQuery({ panel: panel === p ? null : p });
  const view = wb.route.query.view === "table" || wb.route.query.view === "network" ? wb.route.query.view : "network";
  const match = inv.data?.filtered ? new Set(inv.data.rows.map((r) => r.exchange_id)) : null;

  return (
    <>
      <PageHeader title="Inventory"
        description={inv.data ? <>{inv.data.total_rows} exchanges for {inv.data.functional_unit.description}. Quantities are per functional unit; original source values and units are kept beside converted ones.</> : "Bill of materials, process energy and freight as structured exchanges."}
        actions={<>
          <Button variant="secondary" onClick={() => togglePanel("add")} ariaExpanded={panel === "add"} testId="toggle-add"><Icon name="plus" size={15} />Add exchange</Button>
          <Button variant="secondary" onClick={() => togglePanel("import")} ariaExpanded={panel === "import"} testId="toggle-import"><Icon name="upload" size={15} />Import file</Button>
        </>} />
      <div className={s.stack}>
        <FilterBar
          search={{ value: f.q, placeholder: "Flow, ID, material or source", label: "Search exchanges" }}
          filters={[
            { key: "stage", label: "Stage", value: f.stage, options: STAGE_OPTIONS },
            { key: "prov", label: "Provenance", value: f.prov, options: PROV_OPTIONS },
            { key: "status", label: "Status", value: f.status, options: STATUS_OPTIONS },
            { key: "scope", label: "Scope", value: f.scope, options: SCOPE_OPTIONS },
          ]}
          onChange={(k, v) => wb.setFilters({ [k]: v })} onClear={wb.clearFilters}
          note={<span>Shared with Results and Provenance</span>} />
        <div className={s.viewBar}>
          <Tabs label="Inventory view" idPrefix="inv" active={view} onChange={(v) => setQuery({ view: v === "network" ? null : v })}
            tabs={[{ key: "network", label: "Supply-chain network" }, { key: "table", label: "Exchange table", count: inv.data?.total_rows }]} />
          {match && <span className={s.filterNote}>{match.size} exchange{match.size === 1 ? "" : "s"} match the filters{view === "network" ? "; the others are dimmed" : ""}.</span>}
        </div>
        {view === "network" ? (
          <Panel testId="inventory-network">
            <SupplyChainWeb match={match} testId="inventory-supply-chain" />
          </Panel>
        ) : (
        <Panel flush testId="inventory-panel"
          title="Exchanges"
          subtitle={inv.data ? (inv.data.filtered ? `Filtered: ${inv.data.total_rows} rows, subtotal ${fmtNum(inv.data.filtered_total, 2)} of ${fmtNum(inv.data.core_total, 2)} kg CO₂e (${fmtPct(inv.data.filtered_share)})` : `Core total ${fmtNum(inv.data.core_total, 2)} kg CO₂e per FU`) : undefined}
          footer={inv.data && (
            <div className={s.massLine}>
              <span>Declared cell mass <b>{inv.data.declared_masses.cell_mass_kg_per_fu ?? "—"}</b> kg</span>
              <span>Declared pack mass <b>{inv.data.declared_masses.pack_mass_kg_per_fu ?? "—"}</b> kg</span>
              {inv.data.declared_masses.product_mass_kg !== null && <span>Product mass <b>{inv.data.declared_masses.product_mass_kg}</b> kg</span>}
              <span>Tolerance {inv.data.declared_masses.mass_balance_tolerance_pct}%</span>
              {massCheck && <span><StatusLabel status={massCheck.status} label={`Mass balance: ${massCheck.summary}`} /></span>}
            </div>
          )}>
          {inv.error ? <div style={{ padding: 16 }}><ErrorState error={inv.error} onRetry={inv.refetch} /></div> : (
            <DataTable columns={cols} rows={inv.data?.rows} loading={inv.loading} rowKey={(x) => x.exchange_id} caption="Inventory exchanges" search searchPlaceholder="Search within these rows"
              pageSize={50} selectedKey={drillId} exportName={`inventory_${wb.studyId}_${wb.scenarioId}`} dense testId="inventory-table"
              rowLabel={(x) => `${x.exchange_id} ${x.flow_name}, open evidence`}
              onRowClick={(x) => { setSelected(x.exchange_id); wb.openDrill({ kind: "exchange", id: x.exchange_id }); }}
              empty={<span>No exchange matches the filters. <button type="button" className="hv-link" onClick={wb.clearFilters}>Clear filters</button></span>} />
          )}
        </Panel>
        )}
      </div>
      {panel === "import" && <ImportDialog onClose={() => setQuery({ panel: null })} />}
      <Dialog open={panel === "add"} onClose={() => setQuery({ panel: null })} title="Add an exchange" testId="manual-entry-dialog"
        description="Validated by the same rules as file imports; saving creates a new study version.">
        {panel === "add" && <ManualEntryPanel onDone={() => setQuery({ panel: null })} />}
      </Dialog>
    </>
  );
}
