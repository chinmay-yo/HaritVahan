// Validation: automated checks with pass/warn/fail, details and affected inputs; benchmark reproduction; plausibility corridors.
import { useState } from "react";
import { Button, ChartFrame, ErrorState, Notice, PageHeader, Panel, RangePlot, Skeleton, StatusLabel } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { api } from "../../services/api";
import { useMutation, useQuery } from "../../services/query";
import { fmtNum, humanise, shortHash } from "../../lib/format";
import type { CheckResult } from "../../services/types";
import { SourceList } from "../common/domain";
import { CheckBody, ReproductionView } from "./CheckDetails";
import { NotesForTarget } from "../common/Notes";
import s from "./validation.module.css";

const GROUPS: { title: string; ids: string[] }[] = [
  { title: "Units, quantities and mass balance", ids: ["UNITS", "QUANTITIES", "MASS_BALANCE", "CUT_OFF"] },
  { title: "Provenance, sources and data gaps", ids: ["PROVENANCE", "SOURCES", "UNRESOLVED", "SYNTHETIC", "CHARACTERISATION_BASIS"] },
  { title: "Electricity and direction-of-change tests", ids: ["ELECTRICITY_ACCOUNTING", "GRID_DIRECTION", "MONOTONICITY"] },
  { title: "Benchmarks and plausibility", ids: ["BENCHMARK", "PLAUSIBILITY"] },
  { title: "Integrity and regression", ids: ["RECONCILIATION", "EOL_SEPARATION", "REGRESSION"] },
];

function CheckRow({ c, open, onToggle }: { c: CheckResult; open: boolean; onToggle: () => void }) {
  return (
    <li className={s.check} data-check={c.check_id}>
      <button type="button" className={s.checkBtn} onClick={onToggle} aria-expanded={open} aria-controls={`chk-${c.check_id}`}>
        <StatusLabel status={c.status} />
        <span><span className={s.checkName}>{c.name}</span><span className={s.checkSummary}>{c.summary}</span></span>
        <span className={s.chev} aria-hidden="true">{open ? "Hide" : "Details"}</span>
      </button>
      {open && <div className={s.detail} id={`chk-${c.check_id}`}><CheckBody c={c} />{c.status !== "PASS" && <NotesForTarget targetType="result" targetId={c.check_id} label="Document how this warning is handled" />}</div>}
    </li>
  );
}

export function ValidationPage() {
  const wb = useWorkbench();
  const v = wb.validation.data;
  const [open, setOpen] = useState<Record<string, boolean>>({ BENCHMARK: true });
  const bms = useQuery("benchmarks", (sig) => api.benchmarks(sig));
  const reproduce = useMutation((bid: string) => api.reproduce(wb.studyId!, bid, wb.scenarioId ?? undefined));
  const r = wb.calc.data?.result;
  const plaus = v?.checks.find((c) => c.check_id === "PLAUSIBILITY");
  const corridors = Array.isArray(plaus?.details) ? (plaus!.details as { benchmark_id: string; label: string; kind: string; level: string; ours: number; low?: number | null; high?: number | null; value?: number | null; median?: number | null; inside?: boolean | null; unit: string; confidence: string }[]) : [];
  const psId = r?.product_system.id;
  const applicable = (bms.data?.benchmarks ?? []).filter((b) => !b.applies_to_product_system || b.applies_to_product_system === psId || (b.chemistry && b.chemistry === r?.product_system.chemistry));
  const listed = applicable.length ? applicable : bms.data?.benchmarks ?? [];

  return (
    <>
      <PageHeader title="Validation" description="Automated checks run against the current study version and scenario. Out-of-corridor results trigger investigation; inputs are never adjusted to force a match." />
      {wb.validation.error ? <ErrorState error={wb.validation.error} onRetry={wb.validation.refetch} /> : !v ? <Skeleton lines={12} /> : (
        <div className={s.stack}>
          <div className={s.summary} data-testid="validation-summary">
            <StatusLabel status={v.overall} size="lg" label={`Overall: ${v.overall === "WARN" ? "warnings to review" : v.overall === "PASS" ? "all checks pass" : v.overall === "FAIL" ? "failures" : "information"}`} />
            <span><StatusLabel status="PASS" label={`${v.counts.PASS ?? 0} pass`} /> <StatusLabel status="WARN" label={`${v.counts.WARN ?? 0} warn`} /> <StatusLabel status="FAIL" label={`${v.counts.FAIL ?? 0} fail`} /> {(v.counts.INFO ?? 0) > 0 && <StatusLabel status="INFO" label={`${v.counts.INFO} info`} />}</span>
            <span>Scenario <b>{r?.scenario.name ?? v.scenario_id}</b></span>
            <span>Input hash <code title={v.input_hash}>{shortHash(v.input_hash, 12)}</code></span>
            {v.run_id && <span>Run <code>{v.run_id}</code></span>}
          </div>
          <div className={s.two}>
            <Panel title="Checks" subtitle="Select a check to see its details and affected inputs" testId="checks-panel"
              actions={<>
                <Button variant="quiet" size="sm" onClick={() => setOpen(Object.fromEntries(v.checks.map((c) => [c.check_id, true])))}>Expand all</Button>
                <Button variant="quiet" size="sm" onClick={() => setOpen({})}>Collapse all</Button>
              </>}>
              {GROUPS.map((g) => {
                const cs = g.ids.map((id) => v.checks.find((c) => c.check_id === id)).filter(Boolean) as CheckResult[];
                if (!cs.length) return null;
                return (
                  <div key={g.title}>
                    <h3 className={s.groupTitle}>{g.title}</h3>
                    <ul className={s.checks}>{cs.map((c) => <CheckRow key={c.check_id} c={c} open={!!open[c.check_id]} onToggle={() => setOpen((o) => ({ ...o, [c.check_id]: !o[c.check_id] }))} />)}</ul>
                  </div>
                );
              })}
              {(() => {
                const known = new Set(GROUPS.flatMap((g) => g.ids));
                const rest = v.checks.filter((c) => !known.has(c.check_id));
                return rest.length ? (<div><h3 className={s.groupTitle}>Other checks</h3><ul className={s.checks}>{rest.map((c) => <CheckRow key={c.check_id} c={c} open={!!open[c.check_id]} onToggle={() => setOpen((o) => ({ ...o, [c.check_id]: !o[c.check_id] }))} />)}</ul></div>) : null;
              })()}
            </Panel>
            <div className={s.stack}>
              <Panel title="Plausibility corridors" subtitle="Secondary-source smoke checks, not calibration targets" testId="corridors">
                {corridors.length === 0 ? <p className="muted small">No corridor applies to this product system.</p> : (
                  <ChartFrame title="This model against literature ranges and points" context={{ unit: "kg CO₂e per kWh", boundary: "Matched level per row (cell or pack)" }}
                    basis="Dot: this model at the same level as the reference (cell-level subtotal for cell rows, pack total for pack rows). Whisker: the published corridor or point. A cell value is never compared with a pack total."
                    description="Our cell-level value against each corridor"
                    table={{ columns: [
                      { key: "label", header: "Reference" }, { key: "low", header: "Low", align: "right" }, { key: "high", header: "High", align: "right" },
                      { key: "value", header: "Point value", align: "right", nullHint: "Range only" }, { key: "ours", header: "This model", align: "right", value: (x: { ours: number }) => x.ours, render: (x: { ours: number }) => fmtNum(x.ours, 2) },
                      { key: "inside", header: "Inside", value: (x: { inside?: boolean | null }) => (x.inside === null || x.inside === undefined ? "point comparison" : x.inside ? "yes" : "no") },
                      { key: "confidence", header: "Confidence", value: (x: { confidence: string }) => humanise(x.confidence) },
                    ], rows: corridors, rowKey: (x: { benchmark_id: string }) => x.benchmark_id }}>
                    <RangePlot format={(x) => fmtNum(x, 0)} axisTitle="kg CO₂e/kWh" testId="corridor-plot"
                      rows={corridors.map((c) => ({
                        key: c.benchmark_id, label: c.label, sublabel: `${humanise(c.kind)}, ${(c.level ?? "matched").toLowerCase()} level, confidence ${c.confidence.toLowerCase()}`,
                        value: c.ours, low: c.low ?? c.value ?? null, high: c.high ?? c.value ?? null, valueLabel: c.inside === false ? <StatusLabel status="WARN" label="outside" /> : c.inside ? <StatusLabel status="PASS" label="inside" /> : "point",
                        ariaLabel: `${c.label}: this model ${fmtNum(c.ours, 1)} against ${c.low ?? c.value} to ${c.high ?? c.value}`,
                      }))} />
                  </ChartFrame>
                )}
              </Panel>
              <Panel title="Benchmark records" subtitle="Each records source, chemistry, geography, functional unit, boundary, year and method" testId="benchmarks">
                {bms.error ? <ErrorState error={bms.error} compact /> : !bms.data ? <Skeleton lines={5} /> : (
                  <ul className={s.bmList}>
                    {listed.map((b) => (
                      <li key={b.benchmark_id} className={s.bm} data-benchmark={b.benchmark_id}>
                        <span><b style={{ fontWeight: 500 }}>{b.label}</b></span>
                        {b.kind === "REPRODUCTION" ? (
                          <Button size="sm" variant="secondary" onClick={() => reproduce.run(b.benchmark_id)} pending={reproduce.pending} testId={`reproduce-${b.benchmark_id}`}>Reproduce</Button>
                        ) : <span className="small muted">{humanise(b.kind)}</span>}
                        <span className={s.bmMeta}>
                          <span>{b.chemistry ?? "any chemistry"}</span><span>{b.level.toLowerCase()} level</span><span>{b.functional_unit}</span><span>{b.boundary}</span>
                          <span>{b.geography}, {b.year}</span><span>{b.method}</span>
                          <span>{b.value !== undefined && b.value !== null ? `${b.value} ${b.unit}` : `${b.low ?? "?"}–${b.high ?? "?"} ${b.unit}`}</span>
                          <SourceList ids={b.source_ids} />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              {reproduce.error && <ErrorState error={reproduce.error} title="The reproduction did not run" />}
              {reproduce.result && <Panel title="Benchmark reproduction" subtitle={reproduce.result.label}><ReproductionView data={reproduce.result} /></Panel>}
              <Notice tone="info">Replace the secondary corridor compilation with systematically reviewed primary literature before making strong comparative claims.</Notice>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
