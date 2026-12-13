// Within-scenario uncertainty (Monte Carlo), sensitivity drivers, between-scenario spread, and the separate EOL extension.
import { useState } from "react";
import { BarList, Button, ChartFrame, DataTable, Diverging, EmptyState, ErrorState, Field, Histogram, KeyValue, Notice, Panel, RangePlot, Skeleton, StatusLabel, TextInput } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { api } from "../../services/api";
import { useQuery } from "../../services/query";
import { fmtNum, fmtPct, fmtSigned, humanise, shortHash } from "../../lib/format";
import type { DeterministicResult, MonteCarloResult, SensitivityRow, SpreadResponse } from "../../services/types";
import { chartContext, settingValue, SourceList } from "../common/domain";
import { useMonteCarloRunner } from "../common/useMonteCarlo";
import s from "./results.module.css";

export function UncertaintyPanel({ r }: { r: DeterministicResult }) {
  const wb = useWorkbench();
  const defaults = wb.meta.data?.defaults;
  const [runs, setRuns] = useState(String(defaults?.monte_carlo_runs ?? 10000));
  const [seed, setSeed] = useState(String(defaults?.monte_carlo_seed ?? 20261216));
  const runner = useMonteCarloRunner(wb.studyId);
  const mc = wb.mc.run?.result;
  const runsN = Number(runs), seedN = Number(seed);
  const runsErr = !Number.isInteger(runsN) || runsN < 100 || runsN > 200000 ? "Enter a whole number from 100 to 200,000" : null;
  const seedErr = !Number.isInteger(seedN) || seedN < 0 ? "Enter a non-negative whole number" : null;

  const statsRows: [string, number][] = mc ? [
    ["Deterministic total", mc.deterministic_total], ["Mean", mc.statistics.mean], ["Median", mc.statistics.median],
    ["5th percentile", mc.statistics.p5], ["95th percentile", mc.statistics.p95], ["2.5th percentile", mc.statistics.p2_5],
    ["97.5th percentile", mc.statistics.p97_5], ["Standard deviation", mc.statistics.std], ["Minimum", mc.statistics.min], ["Maximum", mc.statistics.max],
  ] : [];

  return (
    <div className={s.stack}>
      <Panel title="Uncertainty within this scenario" subtitle={mc?.label ?? "Monte Carlo propagation of input-data uncertainty"} testId="mc-panel"
        actions={mc && (wb.mc.stale ? <StatusLabel status="STALE" label="Stale: inputs changed" /> : <StatusLabel status="PASS" label="Matches current inputs" />)}>
        {wb.mc.loading && !mc ? <Skeleton lines={6} /> : wb.mc.error ? <ErrorState error={wb.mc.error} /> : !mc ? (
          <EmptyState title="No Monte Carlo run for this scenario and version" testId="mc-empty">
            Run the simulation below. Each run samples every input from its documented distribution; the seed makes reruns identical.
          </EmptyState>
        ) : (
          <div className={s.two}>
            <ChartFrame title="Distribution of the total" context={{ ...chartContext(r), unit: "kg CO₂e per FU" }}
              basis="Darker bars fall inside the 5th–95th percentile. Dashed line: deterministic total."
              description={`Histogram of ${mc.settings.runs} sampled totals; median ${fmtNum(mc.statistics.median, 1)}, P5 ${fmtNum(mc.statistics.p5, 1)}, P95 ${fmtNum(mc.statistics.p95, 1)}`}
              table={{ columns: [
                { key: "from", header: "Bin from", align: "right", value: (x: { from: number }) => x.from, render: (x: { from: number }) => fmtNum(x.from, 2) },
                { key: "to", header: "Bin to", align: "right", value: (x: { to: number }) => x.to, render: (x: { to: number }) => fmtNum(x.to, 2) },
                { key: "count", header: "Runs", align: "right" },
              ], rows: mc.histogram.counts.map((c, i) => ({ from: mc.histogram.bin_edges[i], to: mc.histogram.bin_edges[i + 1], count: c })), rowKey: (x: { from: number }) => String(x.from), exportName: "monte_carlo_histogram" }}>
              <Histogram counts={mc.histogram.counts} edges={mc.histogram.bin_edges} highlight={[mc.statistics.p5, mc.statistics.p95]} axisTitle="kg CO₂e per FU" testId="mc-histogram"
                markers={[{ value: mc.statistics.p5, label: "P5" }, { value: mc.statistics.median, label: "Median" }, { value: mc.statistics.p95, label: "P95" }, { value: mc.deterministic_total, label: "Deterministic", dashed: true }]} />
            </ChartFrame>
            <div className={s.stack}>
              <table className={s.statsTable} data-testid="mc-stats">
                <caption className="sr-only">Monte Carlo statistics, kg CO2e per functional unit</caption>
                <tbody>{statsRows.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{fmtNum(v, 2)}</td></tr>)}
                  <tr><th scope="row">Coefficient of variation</th><td>{fmtPct(mc.statistics.cv, 2)}</td></tr></tbody>
              </table>
              <KeyValue compact items={[
                ["Runs", mc.settings.runs.toLocaleString("en-IN")],
                ["Seed", String(mc.settings.seed)],
                ["Sampler", `${mc.settings.sampler}${mc.settings.numpy_version ? `, NumPy ${mc.settings.numpy_version}` : ""}`],
                ["Stochastic inputs", `${mc.n_stochastic_inputs} of ${mc.n_inputs}`],
                ["Pedigree matrix", mc.pedigree_version],
                ["Input hash", <code key="h" title={mc.input_hash}>{shortHash(mc.input_hash, 16)}</code>],
                ["Run", wb.mc.run?.run_id],
                ["Cell-level P5–P95", mc.cell_level ? `${fmtNum(mc.cell_level.p5, 1)} – ${fmtNum(mc.cell_level.p95, 1)}` : null],
              ]} />
              <p className="small muted" style={{ margin: 0 }}>{mc.shared_factor_sampling}</p>
              {mc.not_quantified.length > 0 && (
                <Notice tone="warn"><strong>{mc.not_quantified.length} inputs held fixed</strong> because no evidence-backed distribution exists: {mc.not_quantified.map((n) => n.label).join("; ")}.</Notice>
              )}
            </div>
          </div>
        )}
      </Panel>

      <Panel title="Run Monte Carlo" subtitle="Server-side job; progress is shown while it runs" testId="mc-run">
        <div className={s.runForm}>
          <Field label="Runs" error={runsErr} hint="Default 10,000">{(id, d) => <TextInput id={id} describedBy={d} type="number" value={runs} onChange={setRuns} invalid={!!runsErr} testId="mc-runs" />}</Field>
          <Field label="Seed" error={seedErr} hint="Default 20261216">{(id, d) => <TextInput id={id} describedBy={d} type="number" value={seed} onChange={setSeed} invalid={!!seedErr} testId="mc-seed" />}</Field>
          <div>
            <Button onClick={() => runner.start({ scenario_id: wb.scenarioId!, version_id: wb.versionId ?? undefined, runs: runsN, seed: seedN })}
              pending={runner.running} disabled={!!runsErr || !!seedErr} testId="mc-start">
              {runner.running ? "Running" : `Run ${Number.isFinite(runsN) ? runsN.toLocaleString("en-IN") : ""} simulations`}
            </Button>
          </div>
        </div>
        {runner.job && (
          <div style={{ marginTop: 12, display: "grid", gap: 6 }} data-testid="mc-job">
            <div className={s.progress} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(runner.job.progress * 100)} aria-label="Monte Carlo progress">
              <span style={{ width: `${Math.round(runner.job.progress * 100)}%` }} />
            </div>
            <span className="small"><StatusLabel status={runner.job.status} /> Job {runner.job.job_id}{runner.job.run_id ? `, run ${runner.job.run_id}` : ""}{runner.job.error ? `: ${runner.job.error}` : ""}</span>
          </div>
        )}
        {runner.error && <ErrorState error={runner.error} compact title="The simulation did not start" />}
      </Panel>
    </div>
  );
}

export function SensitivityPanel({ mc }: { mc: MonteCarloResult | undefined }) {
  const wb = useWorkbench();
  if (!mc) return <EmptyState title="Sensitivity needs a Monte Carlo run">Run Monte Carlo on the Uncertainty tab; drivers are ranked from the same samples.</EmptyState>;
  const rows = [...mc.sensitivity].sort((a, b) => Math.abs(b.spearman_rho) - Math.abs(a.spearman_rho));
  const top = rows.slice(0, 14);
  const cols: Column<SensitivityRow>[] = [
    { key: "label", header: "Input" },
    { key: "input_type", header: "Type", value: (x) => humanise(x.input_type) },
    { key: "distribution", header: "Distribution", value: (x) => humanise(x.distribution) },
    { key: "base_value", header: "Base value", align: "right", value: (x) => x.base_value, render: (x) => fmtNum(x.base_value, 4) },
    { key: "spearman_rho", header: "Spearman ρ", align: "right", value: (x) => x.spearman_rho, render: (x) => fmtSigned(x.spearman_rho, 3) },
    { key: "rho_squared_share", header: "Share of ρ²", align: "right", value: (x) => x.rho_squared_share, render: (x) => fmtPct(x.rho_squared_share, 1) },
    { key: "exchange_id", header: "Exchange", value: (x) => x.exchange_id ?? x.param_id },
  ];
  return (
    <Panel title="What drives the uncertainty" subtitle={mc.sensitivity_method} testId="sensitivity-panel">
      <ChartFrame title="Rank correlation with the total (top 14)" context={{ unit: "Spearman ρ (dimensionless)", scenario: mc.scenario.name, method: `${mc.settings.runs.toLocaleString("en-IN")} runs, seed ${mc.settings.seed}` }}
        description={`Top driver: ${top[0]?.label} with rho ${top[0] ? fmtSigned(top[0].spearman_rho, 2) : ""}`}
        table={{ columns: cols, rows, rowKey: (x) => x.input_id, onRowClick: (x) => wb.openDrill({ kind: "driver", id: x.input_id }), exportName: "sensitivity_drivers" }}>
        <Diverging leftLabel="lowers total" rightLabel="raises total" testId="tornado"
          onSelect={(k) => wb.openDrill({ kind: "driver", id: k })}
          items={top.map((x) => ({
            key: x.input_id, label: x.label, sublabel: `${humanise(x.distribution)}${x.exchange_id ? `, ${x.exchange_id}` : x.param_id ? `, parameter ${x.param_id}` : ""}`,
            value: x.spearman_rho, valueLabel: <>{fmtSigned(x.spearman_rho, 2)} <span className="muted">({fmtPct(x.rho_squared_share, 0)})</span></>,
            ariaLabel: `${x.label}: rho ${fmtSigned(x.spearman_rho, 2)}, ${fmtPct(x.rho_squared_share, 0)} of explained variance`,
          }))} />
      </ChartFrame>
    </Panel>
  );
}

export function SpreadPanel() {
  const wb = useWorkbench();
  const sp = useQuery(wb.studyId && wb.versionId ? `spread:${wb.studyId}:${wb.versionId}:${wb.runs.data?.runs.length ?? 0}` : null, () => api.spread(wb.studyId!, wb.versionId!));
  type Row = SpreadResponse["scenarios"][number];
  const cols: Column<Row>[] = [
    { key: "name", header: "Scenario" },
    { key: "kind", header: "Kind", value: (x) => humanise(x.kind) },
    { key: "total", header: "Deterministic", unit: "kg CO₂e per FU", align: "right", value: (x) => x.total, render: (x) => fmtNum(x.total, 2) },
    { key: "p5", header: "MC P5", align: "right", value: (x) => x.monte_carlo?.p5 ?? null, render: (x) => (x.monte_carlo ? fmtNum(x.monte_carlo.p5, 2) : null), nullHint: "No Monte Carlo run for this scenario" },
    { key: "median", header: "MC median", align: "right", value: (x) => x.monte_carlo?.median ?? null, render: (x) => (x.monte_carlo ? fmtNum(x.monte_carlo.median, 2) : null), nullHint: "No Monte Carlo run for this scenario" },
    { key: "p95", header: "MC P95", align: "right", value: (x) => x.monte_carlo?.p95 ?? null, render: (x) => (x.monte_carlo ? fmtNum(x.monte_carlo.p95, 2) : null), nullHint: "No Monte Carlo run for this scenario" },
    { key: "unresolved", header: "Unresolved", align: "right" },
    { key: "eol_net", header: "EOL net (separate)", align: "right", value: (x) => x.eol_net, render: (x) => (x.eol_net === null ? null : fmtSigned(x.eol_net, 2)), nullHint: "EOL extension off" },
  ];
  return (
    <Panel title="Spread between named scenarios" subtitle="Assumption choices, not input uncertainty: each dot is a separate deterministic result" testId="spread-panel">
      {sp.error ? <ErrorState error={sp.error} onRetry={sp.refetch} /> : !sp.data ? <Skeleton lines={8} /> : (
        <div className={s.stack}>
          <p className="small" style={{ margin: 0 }}>
            Range across scenarios: <b>{fmtNum(sp.data.between_scenario_spread.min, 1)} to {fmtNum(sp.data.between_scenario_spread.max, 1)}</b> kg CO₂e per FU. {sp.data.between_scenario_spread.label}
          </p>
          <ChartFrame title="Scenario totals with within-scenario intervals where run" context={{ unit: "kg CO₂e per FU", boundary: "Cradle-to-gate core total" }}
            basis="Dot: deterministic total. Whisker: Monte Carlo 5th–95th percentile (only for scenarios with a run). The two are never merged."
            description="Deterministic totals for every scenario in the study"
            table={{ columns: cols, rows: sp.data.scenarios, rowKey: (x) => x.scenario_id, onRowClick: (x) => wb.selectScenario(x.scenario_id), exportName: "scenario_spread" }}>
            <RangePlot selectedKey={wb.scenarioId} onSelect={(k) => wb.selectScenario(k)} format={(v) => fmtNum(v, 0)} axisTitle="kg CO₂e" testId="spread-plot"
              rows={sp.data.scenarios.map((x) => ({
                key: x.scenario_id, label: x.name, sublabel: `${humanise(x.kind)}${x.unresolved ? `, ${x.unresolved} unresolved` : ""}`,
                value: x.total, low: x.monte_carlo?.p5, high: x.monte_carlo?.p95, valueLabel: fmtNum(x.total, 1),
                ariaLabel: `${x.name}: ${fmtNum(x.total, 1)}${x.monte_carlo ? `, P5 ${fmtNum(x.monte_carlo.p5, 1)} to P95 ${fmtNum(x.monte_carlo.p95, 1)}` : ""}. Select to make it the active scenario.`,
              }))} />
          </ChartFrame>
        </div>
      )}
    </Panel>
  );
}

export function EolPanel({ r }: { r: DeterministicResult }) {
  const wb = useWorkbench();
  const e = r.eol_extension;
  if (!e) {
    return (
      <EmptyState title="End of life is not modelled in this scenario">
        EOL is a separate extension and never changes the cradle-to-gate total. Choose a scenario with the EOL extension switched on (for example “{wb.study.data?.scenarios.find((x) => x.scenario_id.includes("EOL"))?.name ?? "EOL BWMR 90%"}”) or enable it in Scenarios.
      </EmptyState>
    );
  }
  type Credit = typeof e.credits[number];
  const cols: Column<Credit>[] = [
    { key: "flow_name", header: "Recovered material" },
    { key: "mass_kg", header: "Mass", unit: "kg per FU", align: "right", value: (x) => x.mass_kg, render: (x) => fmtNum(x.mass_kg, 3) },
    { key: "net_scrap_kg", header: "Net scrap", unit: "kg", align: "right", value: (x) => x.net_scrap_kg, render: (x) => fmtNum(x.net_scrap_kg, 3) },
    { key: "primary_factor", header: "Primary EF", align: "right", value: (x) => x.primary_factor },
    { key: "secondary_factor", header: "Secondary EF", align: "right", value: (x) => x.secondary_factor },
    { key: "credit", header: "Credit", unit: "kg CO₂e", align: "right", value: (x) => x.credit, render: (x) => fmtSigned(x.credit, 3) },
    { key: "source_ids", header: "Sources", render: (x) => <SourceList ids={x.source_ids} /> },
  ];
  return (
    <Panel title={e.label} subtitle={e.convention} testId="eol-panel">
      <div className={s.stack}>
        <Notice tone="info">The core cradle-to-gate total stays at <b>{fmtNum(r.total.value, 2)}</b> kg CO₂e. These figures are reported beside it, never added to it.</Notice>
        <div className={s.delta}>
          <div className={s.deltaFig}><span>Recycling process emissions</span><b>{fmtSigned(e.process_emissions.value, 2)}</b></div>
          <div className={s.deltaFig}><span>Avoided-burden credits</span><b>{fmtSigned(e.credits_total, 2)}</b></div>
          <div className={s.deltaFig}><span>Net EOL extension</span><b data-testid="eol-net">{fmtSigned(e.net, 2)}</b></div>
        </div>
        <KeyValue compact items={[
          ["Recovery target", `${e.recovery_option.label}`],
          ["Process emissions", `${fmtPct(e.process_emissions.fraction_base)} of core GWP (range ${fmtPct(e.process_emissions.fraction_range[0], 0)}–${fmtPct(e.process_emissions.fraction_range[1], 0)}: ${fmtNum(e.process_emissions.low, 1)} to ${fmtNum(e.process_emissions.high, 1)})`],
          ["Process note", e.process_emissions.note],
          ["Sources", <SourceList key="s" ids={[...e.process_emissions.source_ids, ...e.recovery_option.source_ids]} />],
        ]} />
        <BarList items={[
          { key: "proc", label: "Recycling process", value: e.process_emissions.value, valueLabel: fmtSigned(e.process_emissions.value, 2), tone: "pos", ariaLabel: "Recycling process emissions" },
          ...e.credits.map((c) => ({ key: c.exchange_id, label: c.flow_name, sublabel: c.rule, value: c.credit, valueLabel: fmtSigned(c.credit, 2), tone: "neg" as const, ariaLabel: `${c.flow_name}: credit ${fmtSigned(c.credit, 2)}` })),
        ]} format={(v) => fmtNum(v, 0)} axisTitle="kg CO₂e" />
        <DataTable columns={cols} rows={e.credits} rowKey={(x) => x.exchange_id} caption="Avoided-burden credits by material" showCaption pageSize={0} exportName="eol_credits" dense />
        {e.not_credited.length > 0 && <Notice tone="warn"><strong>Not credited.</strong> {e.not_credited.map((n) => `${n.material_keys.map(humanise).join(", ")}: ${n.reason}`).join(" ")}</Notice>}
        <p className="small muted" style={{ margin: 0 }}>Scenario setting: {settingValue(r.scenario.settings.eol_recovery_option)}.</p>
      </div>
    </Panel>
  );
}
