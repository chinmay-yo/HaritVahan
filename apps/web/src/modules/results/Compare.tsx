// Scenario comparison (same study) and cross-study comparison with functional-unit/boundary guards (P0.2, P0.10, Bloomberg 16).
import { useEffect, useMemo, useState } from "react";
import { Button, ChartFrame, DataTable, ErrorState, Field, Notice, Panel, Segmented, Select, StatusLabel, Waterfall } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { api } from "../../services/api";
import { useMutation, useQuery } from "../../services/query";
import { fmtNum, fmtPct, fmtSigned, humanise, stageLabel } from "../../lib/format";
import type { Comparison, DeterministicResult } from "../../services/types";
import { chartContext, SETTING_LABELS, settingValue } from "../common/domain";
import s from "./results.module.css";

type ExDelta = NonNullable<Comparison["deltas"]>["by_exchange"][number];

export function ComparisonView({ cmp }: { cmp: Comparison }) {
  const wb = useWorkbench();
  const d = cmp.deltas;
  const exCols: Column<ExDelta>[] = [
    { key: "exchange_id", header: "ID" },
    { key: "flow_name", header: "Exchange" },
    { key: "stage", header: "Stage", value: (x) => stageLabel(x.stage) },
    { key: "a", header: "A", unit: "kg CO₂e", align: "right", value: (x) => x.a, render: (x) => fmtNum(x.a, 3) },
    { key: "b", header: "B", unit: "kg CO₂e", align: "right", value: (x) => x.b, render: (x) => fmtNum(x.b, 3) },
    { key: "delta", header: "B − A", unit: "kg CO₂e", align: "right", value: (x) => x.delta, render: (x) => fmtSigned(x.delta, 3) },
  ];
  return (
    <div className={s.stack} data-testid="comparison-result">
      {!cmp.comparability.comparable && (
        <Notice tone="fail" testId="compare-blocked">
          <strong>These results cannot be compared.</strong>
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{cmp.comparability.blocking.map((b) => <li key={b}>{b}</li>)}</ul>
        </Notice>
      )}
      {cmp.comparability.warnings.length > 0 && (
        <Notice tone="warn"><strong>Compare with care.</strong> {cmp.comparability.warnings.join(" ")}</Notice>
      )}
      <div className={s.delta}>
        <div className={s.deltaFig}><span>A: {cmp.a.scenario.name}</span><b>{fmtNum(cmp.a.total.value, 2)}</b></div>
        <div className={s.deltaFig}><span>B: {cmp.b.scenario.name}</span><b>{fmtNum(cmp.b.total.value, 2)}</b></div>
        {d && <div className={s.deltaFig}><span>Absolute change, B − A</span><b data-testid="delta-abs">{fmtSigned(d.absolute, 2)}</b></div>}
        {d && <div className={s.deltaFig}><span>Relative change</span><b>{d.relative === null ? "—" : `${d.relative >= 0 ? "+" : "−"}${fmtPct(Math.abs(d.relative))}`}</b></div>}
        <StatusLabel status={cmp.comparability.comparable ? (d?.reconciles ? "PASS" : "WARN") : "FAIL"} label={cmp.comparability.comparable ? (d?.reconciles ? "Deltas reconcile" : "Deltas do not reconcile") : "Blocked"} />
      </div>
      <p className="muted small" style={{ margin: 0 }}>Units: {cmp.a.total.unit} per {cmp.a.total.per}. This is a difference between assumption sets, not an uncertainty interval.</p>
      {d && (
        <div className={s.two}>
          <ChartFrame title="Where the change comes from, by stage" context={{ unit: `${cmp.a.total.unit} per FU`, scenario: "B − A" }}
            description={`Waterfall from ${fmtNum(d.total_a, 1)} to ${fmtNum(d.total_b, 1)}`}
            table={{ columns: [
              { key: "key", header: "Stage", value: (x: { key: string }) => stageLabel(x.key) },
              { key: "a", header: "A", align: "right", value: (x: { a: number }) => x.a, render: (x: { a: number }) => fmtNum(x.a, 3) },
              { key: "b", header: "B", align: "right", value: (x: { b: number }) => x.b, render: (x: { b: number }) => fmtNum(x.b, 3) },
              { key: "delta", header: "B − A", align: "right", value: (x: { delta: number }) => x.delta, render: (x: { delta: number }) => fmtSigned(x.delta, 3) },
            ], rows: d.by_stage, rowKey: (x: { key: string }) => x.key, exportName: "comparison_by_stage" }}>
            <Waterfall start={{ label: "A total", value: d.total_a, valueLabel: fmtNum(d.total_a, 2) }}
              steps={d.by_stage.filter((x) => Math.abs(x.delta) > 1e-9).map((x) => ({ key: x.key, label: stageLabel(x.key), delta: x.delta, valueLabel: fmtSigned(x.delta, 2), ariaLabel: `${stageLabel(x.key)}: ${fmtSigned(x.delta, 2)}` }))}
              end={{ label: "B total", value: d.total_b, valueLabel: fmtNum(d.total_b, 2) }} format={(v) => fmtNum(v, 0)} axisTitle="kg CO₂e" testId="compare-waterfall" />
          </ChartFrame>
          <div>
            <h3 style={{ fontSize: 13, marginBottom: 8 }}>Assumptions that differ ({cmp.changed_variables?.count ?? 0})</h3>
            <ul className={s.changes} data-testid="changed-variables">
              {(cmp.changed_variables?.changes ?? []).map((c, i) => (
                <li key={i}>
                  <span className={s.changeKind}>{humanise(c.kind)}</span>
                  <span>
                    <b>{c.kind === "SETTING" ? SETTING_LABELS[c.key] ?? c.key : c.label ?? c.key}</b>{" "}
                    <span>{settingValue(c.from)}</span><span className={s.arrow}>to</span><span>{settingValue(c.to)}</span>
                    {c.unit ? <span className="muted"> {c.unit}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {d && <DataTable columns={exCols} rows={d.by_exchange} rowKey={(x) => x.exchange_id} caption="Exchange-level differences" showCaption pageSize={0}
        onRowClick={(x) => wb.openDrill({ kind: "exchange", id: x.exchange_id })} exportName="comparison_by_exchange" dense />}
    </div>
  );
}

export function ComparePanel({ r }: { r: DeterministicResult }) {
  const wb = useWorkbench();
  const st = wb.study.data!;
  const [mode, setMode] = useState("scenario");
  const scs = st.scenarios;
  const [a, setA] = useState(st.baseline_scenario_id);
  const [b, setB] = useState(() => (wb.scenarioId && wb.scenarioId !== st.baseline_scenario_id ? wb.scenarioId : scs.find((x) => x.scenario_id !== st.baseline_scenario_id)?.scenario_id ?? st.baseline_scenario_id));
  const others = (wb.studies.data?.studies ?? []).filter((x) => x.study_id !== st.study_id);
  const [otherId, setOtherId] = useState(others[0]?.study_id ?? "");
  const other = useQuery(mode === "study" && otherId ? `study:${otherId}` : null, (sig) => api.study(otherId, sig));
  const [otherSc, setOtherSc] = useState("");
  useEffect(() => { if (other.data) setOtherSc(other.data.baseline_scenario_id); }, [other.data]);

  const cmpScen = useMutation(() => api.compare(st.study_id, a, b, wb.versionId ?? undefined));
  const cmpStudy = useMutation(async () => {
    const runA = wb.calc.data!.run_id;
    const runB = (await api.calculate(otherId, otherSc || undefined)).run_id;
    return api.compareRuns(runA, runB);
  });

  // Client-side pre-check so the action is disabled with a reason before anything runs (agents.md §7.2).
  const block = useMemo(() => {
    if (mode !== "study" || !other.data) return null;
    const A = st.product_system, B = other.data.product_system;
    if (A.type !== B.type) return `A ${humanise(A.type).toLowerCase()} is reported per ${A.functional_unit.description}; a ${humanise(B.type).toLowerCase()} is reported per ${B.functional_unit.description}. Different functional units cannot be compared.`;
    if (A.functional_unit.unit !== B.functional_unit.unit || A.functional_unit.basis !== B.functional_unit.basis) return "The functional units differ, so the results are not comparable.";
    if (A.boundary.type !== B.boundary.type) return "The system boundaries differ, so the results are not comparable.";
    return null;
  }, [mode, other.data, st]);

  // Run the default scenario comparison once so the tab opens with a worked example.
  useEffect(() => {
    if (a !== b) cmpScen.run();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const result = mode === "scenario" ? cmpScen : cmpStudy;
  return (
    <Panel title="Compare" subtitle="Differences between named assumption sets are shown separately from Monte Carlo uncertainty" testId="compare-panel"
      actions={<Segmented label="Comparison type" value={mode} onChange={setMode} options={[{ value: "scenario", label: "Scenarios in this study" }, { value: "study", label: "Another study" }]} />}>
      <div className={s.stack}>
        {mode === "scenario" ? (
          <div className={s.picker}>
            <Field label="Scenario A">{(id) => <Select id={id} value={a} onChange={setA} options={scs.map((x) => ({ value: x.scenario_id, label: x.name }))} testId="compare-a" />}</Field>
            <Field label="Scenario B">{(id) => <Select id={id} value={b} onChange={setB} options={scs.map((x) => ({ value: x.scenario_id, label: x.name }))} testId="compare-b" />}</Field>
            <div><Button onClick={() => cmpScen.run()} pending={cmpScen.pending} disabled={a === b} title={a === b ? "Choose two different scenarios" : undefined} testId="compare-run">Compare scenarios</Button></div>
          </div>
        ) : (
          <>
            <div className={s.picker}>
              <Field label="Study A (current)">{(id) => <Select id={id} value={st.study_id} onChange={() => undefined} options={[{ value: st.study_id, label: `${st.title}, ${r.scenario.name}` }]} disabled />}</Field>
              <Field label="Study B">{(id) => <Select id={id} value={otherId} onChange={setOtherId} options={others.map((x) => ({ value: x.study_id, label: x.title + (x.synthetic ? " (synthetic)" : "") }))} testId="compare-study-b" />}</Field>
              <Field label="Scenario in study B">{(id) => <Select id={id} value={otherSc} onChange={setOtherSc} options={(other.data?.scenarios ?? []).map((x) => ({ value: x.scenario_id, label: x.name }))} />}</Field>
              <div><Button onClick={() => cmpStudy.run()} pending={cmpStudy.pending} disabled={!!block || !other.data || !wb.calc.data} title={block ?? undefined} testId="compare-study-run">Compare studies</Button></div>
            </div>
            {block && <Notice tone="fail" testId="compare-precheck-block"><strong>Comparison disabled.</strong> {block}</Notice>}
          </>
        )}
        {result.error && <ErrorState error={result.error} title="The comparison did not run" />}
        {result.result && <ComparisonView cmp={result.result} />}
        {!result.result && !result.error && <p className="muted small" style={{ margin: 0 }}>{chartContext(r).method}. Choose two results and run the comparison.</p>}
      </div>
    </Panel>
  );
}
