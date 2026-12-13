// Results explorer: contributions, scenario comparison, spread, uncertainty, sensitivity, EOL extension (features.md §7.5).
import { ErrorState, Notice, PageHeader, Skeleton, Tabs, StatusLabel, Button } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { setQuery, hrefFor } from "../../app/router";
import { fmtNum } from "../../lib/format";
import { Contributions } from "./Contributions";
import { ComparePanel } from "./Compare";
import { EolPanel, SensitivityPanel, SpreadPanel, UncertaintyPanel } from "./Uncertainty";
import s from "./results.module.css";

const TABS = [
  { key: "contributions", label: "Contributions" },
  { key: "compare", label: "Compare" },
  { key: "spread", label: "Scenario spread" },
  { key: "uncertainty", label: "Uncertainty" },
  { key: "sensitivity", label: "Sensitivity" },
  { key: "eol", label: "End of life (separate)" },
];

export function ResultsPage() {
  const wb = useWorkbench();
  const tab = TABS.some((t) => t.key === wb.route.query.tab) ? wb.route.query.tab : "contributions";
  const r = wb.calc.data?.result;
  return (
    <>
      <PageHeader title="Results"
        description={r ? <>Core cradle-to-gate GWP100 for <b>{r.scenario.name}</b>: <b data-testid="results-total">{fmtNum(r.total.value, 2)}</b> kg CO₂e per {r.functional_unit.description}.</> : "Deterministic result, contributions, comparison and uncertainty."}
        actions={r && <>
          {wb.mc.run && <StatusLabel status={wb.mc.stale ? "STALE" : "INFO"} label={wb.mc.stale ? "Monte Carlo stale" : `MC median ${fmtNum(wb.mc.run.result.statistics.median, 1)} [${fmtNum(wb.mc.run.result.statistics.p5, 1)}–${fmtNum(wb.mc.run.result.statistics.p95, 1)}]`} />}
          <Button variant="secondary" size="sm" onClick={() => wb.openDrill({ kind: "total", id: wb.calc.data!.run_id })}>How the total is built</Button>
          <Button variant="secondary" size="sm" href={hrefFor("scenarios")}>Edit assumptions</Button>
        </>} />
      {wb.calc.error ? <ErrorState error={wb.calc.error} title="The calculation did not run" onRetry={wb.calc.refetch} /> : !r ? <Skeleton lines={12} /> : (
        <>
          {r.product_system.synthetic && <div style={{ marginBottom: 12 }}><Notice tone="syn"><strong>Synthetic study.</strong> Values are placeholders for schema testing and are not results.</Notice></div>}
          {r.warnings.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <Notice tone="warn" testId="result-warnings"><strong>{r.warnings.length} calculation warning{r.warnings.length > 1 ? "s" : ""}.</strong> {r.warnings.map((w) => w.message).join(" ")}</Notice>
            </div>
          )}
          <Tabs tabs={TABS} active={tab} onChange={(k) => setQuery({ tab: k })} label="Result views" idPrefix="results" />
          <div className={s.tabPanel} role="tabpanel" id={`results-panel-${tab}`} aria-labelledby={`results-tab-${tab}`}>
            {tab === "contributions" && <Contributions r={r} />}
            {tab === "compare" && <ComparePanel r={r} />}
            {tab === "spread" && <SpreadPanel />}
            {tab === "uncertainty" && <UncertaintyPanel r={r} />}
            {tab === "sensitivity" && <SensitivityPanel mc={wb.mc.run?.result} />}
            {tab === "eol" && <EolPanel r={r} />}
          </div>
        </>
      )}
    </>
  );
}
