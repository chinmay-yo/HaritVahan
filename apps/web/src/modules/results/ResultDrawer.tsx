// Drill-down bodies for result-level targets: headline total, stage, provenance class, material, group, electricity, MC, driver.
import { Button, DataTable, DrawerSection, KeyValue, Notice, ProvenanceBadge, StatusLabel } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import type { DrillTarget } from "../../app/workbench";
import { fmtNum, fmtPct, fmtSig, humanise, shortHash, stageLabel, fmtDate } from "../../lib/format";
import { PROVENANCE } from "../../lib/provenance";
import type { DeterministicResult, ExchangeContribution } from "../../services/types";
import { SourceList } from "../common/domain";
import s from "./results.module.css";

function exchangeTable(rows: ExchangeContribution[], total: number, onOpen: (id: string) => void) {
  const cols: Column<ExchangeContribution>[] = [
    { key: "exchange_id", header: "ID" },
    { key: "flow_name", header: "Exchange" },
    { key: "provenance_class", header: "Prov.", render: (x) => <ProvenanceBadge value={x.provenance_class} compact /> },
    { key: "value", header: "kg CO₂e", align: "right", value: (x) => x.value, render: (x) => fmtNum(x.value, 3) },
    { key: "share", header: "Share", align: "right", value: (x) => x.value / total, render: (x) => fmtPct(x.value / total, 1) },
  ];
  return <DataTable columns={cols} rows={rows} rowKey={(x) => x.exchange_id} caption="Contributing exchanges" pageSize={0} dense onRowClick={(x) => onOpen(x.exchange_id)} initialSort={{ key: "value", dir: "desc" }} />;
}

export function resultDrawerTitle(t: DrillTarget, r: DeterministicResult | undefined): { kind: string; title: string } {
  switch (t.kind) {
    case "total": return { kind: "Headline result", title: r ? `${fmtNum(r.total.value, 2)} kg CO₂e per ${r.functional_unit.description}` : "Headline result" };
    case "stage": return { kind: "Life-cycle stage", title: stageLabel(t.id) };
    case "prov": return { kind: "Provenance class", title: PROVENANCE[t.id as "GLOBAL_PROXY"]?.label ?? t.id };
    case "material": return { kind: "Material", title: humanise(t.id) };
    case "group": return { kind: "Component group", title: humanise(t.id) };
    case "electricity": return { kind: "Electricity factor", title: r?.electricity?.[t.id]?.label ?? t.id };
    case "uncertainty": return { kind: "Monte Carlo", title: "Uncertainty settings and statistics" };
    case "driver": return { kind: "Sensitivity driver", title: t.id };
    default: return { kind: humanise(t.kind), title: t.id };
  }
}

export function ResultDrawerBody({ target, r }: { target: DrillTarget; r: DeterministicResult }) {
  const wb = useWorkbench();
  const env = wb.calc.data;
  const open = (id: string) => wb.openDrill({ kind: "exchange", id });
  const ex = r.contributions.by_exchange;
  const total = r.total.value;

  if (target.kind === "total") {
    return (
      <>
        <DrawerSection title="Calculation">
          <div className={s.formula}>GHG(s) = Σᵢ Aᵢ,ₛ × EFᵢ,ₛ{"\n"}A: exchange quantity per functional unit in scenario s{"\n"}EF: characterised factor, {r.method.label}</div>
        </DrawerSection>
        <DrawerSection title="By stage">
          <DataTable columns={[
            { key: "key", header: "Stage", value: (b: { key: string }) => stageLabel(b.key) },
            { key: "value", header: "kg CO₂e", align: "right", value: (b: { value: number }) => b.value, render: (b: { value: number }) => fmtNum(b.value, 3) },
            { key: "share", header: "Share", align: "right", value: (b: { share: number }) => b.share, render: (b: { share: number }) => fmtPct(b.share, 1) },
          ]} rows={r.contributions.by_stage} rowKey={(b) => b.key} caption="Total by stage" pageSize={0} dense onRowClick={(b) => wb.openDrill({ kind: "stage", id: b.key })} />
        </DrawerSection>
        <DrawerSection title="Reconciliation">
          <KeyValue compact items={[
            ["Sum of contributions", fmtSig(r.reconciliation.sum_of_contributions, 10)],
            ["Reported total", fmtSig(r.reconciliation.total, 10)],
            ["Absolute difference", r.reconciliation.abs_diff.toExponential(2)],
            ["Tolerance", r.reconciliation.tolerance.toExponential(0)],
            ["Status", <StatusLabel key="st" status={r.reconciliation.ok ? "PASS" : "FAIL"} label={r.reconciliation.ok ? "Reconciles" : "Does not reconcile"} />],
          ]} />
        </DrawerSection>
        <DrawerSection title="Snapshot identity">
          <KeyValue compact items={[
            ["Run", env?.run_id], ["Study", r.study ? `${r.study.study_title} (${r.study.study_id})` : null], ["Version", r.study ? `v${r.study.version_no}, ${r.study.version_id}` : null],
            ["Content hash", r.study ? <code key="c">{shortHash(r.study.content_hash, 16)}</code> : null], ["Scenario", `${r.scenario.name} (${r.scenario.id})`],
            ["Input hash", <code key="i" title={r.input_hash}>{shortHash(r.input_hash, 16)}</code>], ["Engine", `${r.engine.name} ${r.engine.version} (${r.engine.adapter})`],
            ["Method", r.method.label], ["Factor library", r.factor_library_version], ["Electricity model", r.electricity_model_version], ["Calculated", fmtDate(r.calculated_at)],
          ]} />
        </DrawerSection>
        {r.unresolved.length > 0 && <Notice tone="warn"><strong>Excluded, not zero:</strong> {r.unresolved.map((u) => `${u.flow_name} (${u.reason})`).join("; ")}</Notice>}
      </>
    );
  }
  if (target.kind === "stage") {
    const b = r.contributions.by_stage.find((x) => x.key === target.id);
    const rows = ex.filter((e) => e.stage === target.id);
    return (
      <>
        <KeyValue items={[["Contribution", b ? `${fmtNum(b.value, 3)} kg CO₂e (${fmtPct(b.share, 1)})` : "Not in the core boundary"], ["Exchanges", String(rows.length)]]} />
        {b?.note && <Notice tone="info">{b.note}</Notice>}
        {rows.length > 0 && <DrawerSection title="Exchanges in this stage">{exchangeTable(rows, total, open)}</DrawerSection>}
        <Button variant="secondary" size="sm" onClick={() => wb.setFilters({ stage: target.id })}>Filter the workbench to this stage</Button>
      </>
    );
  }
  if (target.kind === "prov") {
    const m = PROVENANCE[target.id as "GLOBAL_PROXY"];
    const b = r.contributions.by_provenance.find((x) => x.key === target.id);
    const comps = ex.flatMap((e) => e.components.filter((c) => c.provenance_class === target.id).map((c) => ({ ...c, exchange_id: e.exchange_id, flow_name: e.flow_name })));
    return (
      <>
        <div><ProvenanceBadge value={target.id} /></div>
        <p style={{ margin: 0 }}>{m?.definition}</p>
        <KeyValue items={[["Share of result", b ? `${fmtPct(b.share, 2)} (${fmtNum(b.value, 3)} kg CO₂e)` : "0%"], ["Weighting", r.provenance_share_method]]} />
        <DrawerSection title={`Factor components in this class (${comps.length})`}>
          {comps.length === 0 ? <p className="muted">No contribution comes from this class in the current scenario.</p> : (
            <DataTable columns={[
              { key: "exchange_id", header: "Exchange" },
              { key: "label", header: "Component" },
              { key: "gas", header: "Gas" },
              { key: "value", header: "kg CO₂e", align: "right", value: (c: { value: number }) => c.value, render: (c: { value: number }) => fmtNum(c.value, 4) },
            ]} rows={comps} rowKey={(c) => `${c.exchange_id}:${c.component_id}`} caption="Components" pageSize={0} dense onRowClick={(c) => open(c.exchange_id)} initialSort={{ key: "value", dir: "desc" }} />
          )}
        </DrawerSection>
        <Button variant="secondary" size="sm" onClick={() => wb.setFilters({ prov: target.id })}>Filter the inventory to this class</Button>
      </>
    );
  }
  if (target.kind === "material" || target.kind === "group") {
    const rows = ex.filter((e) => (target.kind === "material" ? e.material_key === target.id : e.component_group === target.id));
    const b = (target.kind === "material" ? r.contributions.by_material : r.contributions.by_group).find((x) => x.key === target.id);
    return (
      <>
        <KeyValue items={[["Contribution", b ? `${fmtNum(b.value, 3)} kg CO₂e (${fmtPct(b.share, 1)})` : "—"]]} />
        <DrawerSection title="Exchanges">{exchangeTable(rows, total, open)}</DrawerSection>
      </>
    );
  }
  if (target.kind === "electricity") {
    const e = r.electricity?.[target.id];
    if (!e) return <p className="muted">This scenario does not use {target.id} grid electricity.</p>;
    return (
      <>
        <KeyValue items={[
          ["Factor", e.label], ["Edition", e.edition_label], ["Financial year", e.fy],
          ["Original value", `${e.original_value} ${e.original_unit}`],
          ["Converted value", e.converted_value !== undefined ? `${e.converted_value} ${e.converted_unit} (1 tCO₂/MWh = 1 kgCO₂/kWh)` : null],
          ["Basis", e.basis],
          ["T&D losses", typeof e.td_loss_fraction === "number" ? `${fmtPct(e.td_loss_fraction, 1)} (${e.td_option})` : e.td_applied === false ? "Not applied" : null],
          ["Loss formula", e.td_formula], ["Grid CH₄ and N₂O", e.non_co2], ["Upstream fuel chain", e.upstream],
          ["Flags", e.flags?.length ? e.flags.join("; ") : null], ["Note", e.note], ["Sources", <SourceList key="s" ids={e.source_ids} />],
        ]} />
        <Notice tone="info">Generation-side CEA factors are converted to delivered electricity; CH₄/N₂O and upstream uplift come from traceable inputs, and the upstream uplift excludes stack CH₄/N₂O to avoid double counting.</Notice>
      </>
    );
  }
  if (target.kind === "uncertainty" || target.kind === "driver") {
    const mc = wb.mc.run?.result;
    if (!mc) return <p className="muted">No Monte Carlo run is available for this scenario.</p>;
    if (target.kind === "driver") {
      const d = mc.sensitivity.find((x) => x.input_id === target.id);
      if (!d) return <p className="muted">This driver is not in the current run.</p>;
      return (
        <>
          <p style={{ margin: 0 }}><b>{d.label}</b></p>
          <KeyValue items={[
            ["Input type", humanise(d.input_type)], ["Distribution", humanise(d.distribution)], ["Base value", fmtSig(d.base_value, 5)],
            ["Spearman ρ", d.spearman_rho.toFixed(3)], ["Share of ρ²", fmtPct(d.rho_squared_share, 1)], ["Direction", `Higher input ${d.direction} the total`],
            ["Exchange", d.exchange_id ? <button key="x" type="button" className="hv-link" onClick={() => open(d.exchange_id!)}>{d.exchange_id}</button> : null],
            ["Factor component", d.factor_id ? `${d.factor_id} / ${d.component_id}` : null], ["Parameter", d.param_id],
            ["Sources", <SourceList key="s" ids={d.source_ids} />],
          ]} />
        </>
      );
    }
    return <KeyValue items={[["Runs", String(mc.settings.runs)], ["Seed", String(mc.settings.seed)], ["Median", fmtNum(mc.statistics.median, 2)], ["P5–P95", `${fmtNum(mc.statistics.p5, 2)} – ${fmtNum(mc.statistics.p95, 2)}`]]} />;
  }
  return <p className="muted">No details for this item.</p>;
}
