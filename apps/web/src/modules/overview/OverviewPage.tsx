// Overview: result first, then boundary/scenario, uncertainty, provenance mix, contributions, validation (agents.md §7.4).
import { useState } from "react";
import { BarList, Button, EmptyState, ErrorState, KeyValue, Notice, PageHeader, Panel, Segmented, ShareBar, Skeleton, StatusLabel } from "../../components";
import type { BarItem } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { hrefFor, navigate } from "../../app/router";
import { fmtNum, fmtPct, stageLabel, humanise, plural } from "../../lib/format";
import { PROVENANCE } from "../../lib/provenance";
import type { CheckResult, DeterministicResult } from "../../services/types";
import { BoundaryRibbon } from "../common/Boundary";
import { IntervalStrip } from "../common/Interval";
import { Co2e, provTone, settingValue, stageZeroLabel } from "../common/domain";
import { useMonteCarloRunner } from "../common/useMonteCarlo";
import s from "./overview.module.css";

function provenanceSentence(r: DeterministicResult): string {
  const share = (k: string) => r.contributions.by_provenance.find((b) => b.key === k)?.share ?? 0;
  const ip = share("INDIAN_PRIMARY"), ia = share("INDIAN_ADAPTED"), gp = share("GLOBAL_PROXY");
  const parts: string[] = [];
  if (ip > 0) parts.push(`${fmtPct(ip)} rests on Indian primary data`);
  if (ia > 0) parts.push(`${fmtPct(ia)} on global values adjusted with Indian parameters`);
  if (gp > 0) parts.push(`${fmtPct(gp)} on global proxies`);
  const tail = ip === 0 ? " No input is Indian primary yet, so this is a blended framework, not an Indian database." : "";
  return `Of this result, ${parts.join(", ")}.${tail}`;
}

export function OverviewPage() {
  const wb = useWorkbench();
  const [view, setView] = useState("process");
  const mcRunner = useMonteCarloRunner(wb.studyId);
  const st = wb.study.data;
  const env = wb.calc.data;
  const r = env?.result;

  if (wb.studies.error) return <ErrorState error={wb.studies.error} title="Studies could not load" onRetry={wb.studies.refetch} />;
  if (wb.studies.data && wb.studies.data.studies.length === 0) {
    return (
      <>
        <PageHeader title="Overview" />
        <EmptyState title="No studies yet" action={<Button onClick={() => navigate("studies", { new: "1" })}>Create a study</Button>}>
          Create a study from the LFP or NMC811 case study to see a result here.
        </EmptyState>
      </>
    );
  }
  if (wb.calc.error) return (<><PageHeader title="Overview" /><ErrorState error={wb.calc.error} title="The calculation did not run" onRetry={wb.calc.refetch} /></>);
  if (!st || !r || !env) return (<><PageHeader title="Overview" description="Loading the selected study…" /><Skeleton lines={10} /></>);

  const mc = wb.mc.run?.result;
  const v = wb.validation.data;
  const elec = r.electricity?.IN;
  const unitPer = r.functional_unit.description;
  const synthetic = r.product_system.synthetic;

  const top: BarItem[] = (() => {
    if (view === "stage") {
      return r.contributions.by_stage.map((b) => ({
        key: b.key, label: stageLabel(b.key), sublabel: b.value === 0 ? stageZeroLabel(b.note) ?? undefined : undefined,
        value: b.value, valueLabel: fmtNum(b.value, 2), valueSub: fmtPct(b.share), tone: "neutral" as const,
        ariaLabel: `${stageLabel(b.key)}: ${fmtNum(b.value, 2)} kg CO2e, ${fmtPct(b.share)}`,
      }));
    }
    if (view === "material") {
      return r.contributions.by_material.slice(0, 8).map((b) => ({
        key: b.key, label: humanise(b.label), value: b.value, valueLabel: fmtNum(b.value, 2), valueSub: fmtPct(b.share), tone: "neutral" as const,
        ariaLabel: `${humanise(b.label)}: ${fmtNum(b.value, 2)} kg CO2e, ${fmtPct(b.share)}`,
      }));
    }
    return [...r.contributions.by_exchange].sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 7).map((e) => ({
      key: e.exchange_id, label: e.flow_name, sublabel: `${e.exchange_id}, ${stageLabel(e.stage)}`, value: e.value,
      valueLabel: fmtNum(e.value, 2), valueSub: fmtPct(e.value / r.total.value), tone: provTone(e.provenance_class, synthetic),
      ariaLabel: `${e.flow_name}: ${fmtNum(e.value, 2)} kg CO2e, ${PROVENANCE[(e.provenance_class ?? "GLOBAL_PROXY") as "GLOBAL_PROXY"]?.label ?? "unclassified"}`,
    }));
  })();

  const warnChecks: CheckResult[] = v ? v.checks.filter((c) => c.status === "WARN" || c.status === "FAIL") : [];
  const sourcesCheck = v?.checks.find((c) => c.check_id === "SOURCES");
  const srcRows = Array.isArray(sourcesCheck?.details) ? (sourcesCheck!.details as { age_days: number; source_id: string }[]) : [];
  const oldest = srcRows.reduce<{ age_days: number; source_id: string } | null>((a, b) => (!a || b.age_days > a.age_days ? b : a), null);

  return (
    <>
      <PageHeader
        title={r.product_system.name}
        description={<>{st.title}. Scenario: {r.scenario.name}.</>}
        actions={<>
          <Button variant="secondary" href={hrefFor("results")}>Open results</Button>
          <Button variant="secondary" href={hrefFor("methodology")}>Export report</Button>
        </>}
      />
      {synthetic && (
        <div style={{ marginBottom: 16 }}>
          <Notice tone="syn" testId="synthetic-notice"><strong>Synthetic schema demonstration.</strong> Every quantity in this study is a placeholder for testing the powertrain schema and interface. These numbers are not results and must not be cited.</Notice>
        </div>
      )}
      <div className={s.grid}>
        <div className={s.col}>
        <Panel className={s.plate} testId="overview-result" title="Headline result">
          <div className={s.plateInner}>
            <div className={s.reading}>
              <span className={s.label}>{r.total.label} (IPCC AR6), {r.scenario.kind === "BASELINE" ? "baseline scenario" : "alternative scenario"}</span>
              <span className={s.number} data-testid="headline-total">{fmtNum(r.total.value, 1)}</span>
              <span className={s.unit}><b><Co2e /></b><span>per {unitPer}</span></span>
              <span className={s.sub}>
                {r.cell_level_subtotal !== null && <>Cell-level subtotal {fmtNum(r.cell_level_subtotal, 1)} (compared with cell-level literature corridors). </>}
                {r.per_kg && <>Also {fmtNum(r.per_kg.value, 2)} kg CO₂e per kg over {fmtNum(r.per_kg.mass_kg, 1)} kg. </>}
                Contributions reconcile to the total {r.reconciliation.ok ? "within 1e-9" : "outside tolerance"}.
              </span>
            </div>

            <div className={s.band} data-testid="overview-uncertainty">
              <div className={s.bandHead}>
                <span className={s.bandTitle}>Uncertainty within this scenario</span>
                {mc && <span className={s.bandMeta}>{mc.settings.runs.toLocaleString("en-IN")} Monte Carlo runs, seed {mc.settings.seed}</span>}
              </div>
              {mc ? (
                <>
                  <div className={s.stats}>
                    <div className={s.stat}><span>Median</span><b>{fmtNum(mc.statistics.median, 1)}</b></div>
                    <div className={s.stat}><span>5th–95th percentile</span><b>{fmtNum(mc.statistics.p5, 1)} – {fmtNum(mc.statistics.p95, 1)}</b></div>
                    <div className={s.stat}><span>Coefficient of variation</span><b>{fmtPct(mc.statistics.cv)}</b></div>
                    {wb.mc.stale && <StatusLabel status="STALE" label="Stale: inputs changed since this run" />}
                  </div>
                  <IntervalStrip p5={mc.statistics.p5} median={mc.statistics.median} p95={mc.statistics.p95} deterministic={r.total.value} />
                </>
              ) : wb.mc.loading ? <Skeleton lines={2} /> : (
                <EmptyState compact title="No uncertainty run for this scenario yet" testId="overview-mc-empty"
                  action={<Button size="sm" pending={mcRunner.running} disabled={wb.readOnly && false}
                    onClick={() => mcRunner.start({ scenario_id: wb.scenarioId!, version_id: wb.versionId ?? undefined, runs: wb.meta.data?.defaults.monte_carlo_runs ?? 10000, seed: wb.meta.data?.defaults.monte_carlo_seed ?? 20261216 })}>
                    {mcRunner.running ? `Running ${Math.round((mcRunner.job?.progress ?? 0) * 100)}%` : "Run 10,000 Monte Carlo runs"}
                  </Button>}>
                  The interval comes from pedigree-based input distributions with a fixed seed, so a rerun reproduces it exactly.
                  {mcRunner.error && <> {mcRunner.error.message}</>}
                </EmptyState>
              )}
            </div>

            <div className={s.band}>
              <div className={s.bandHead}>
                <span className={s.bandTitle}>Where the data comes from</span>
                <span className={s.bandMeta}>Share of the result, weighted by contribution (not by row count)</span>
              </div>
              <ShareBar tall animate testId="provenance-strip"
                onSelect={(k) => wb.openDrill({ kind: "prov", id: k })}
                segments={r.contributions.by_provenance.map((b) => ({
                  key: b.key, label: PROVENANCE[b.key as "GLOBAL_PROXY"]?.label ?? b.label, code: PROVENANCE[b.key as "GLOBAL_PROXY"]?.code,
                  share: b.share, tone: provTone(b.key), valueLabel: `${fmtNum(b.value, 1)}`,
                  ariaLabel: `${b.label}: ${fmtPct(b.share)} of the result, ${fmtNum(b.value, 2)} kg CO2e`,
                }))} />
              <p className={s.sentence} data-testid="provenance-sentence">{provenanceSentence(r)}</p>
              {r.synthetic_share > 0 && <Notice tone="syn">{fmtPct(r.synthetic_share)} of the result comes from synthetic placeholder values.</Notice>}
            </div>

            <div className={s.plateActions}>
              <Button variant="secondary" size="sm" onClick={() => wb.openDrill({ kind: "total", id: env.run_id })} testId="open-calculation">Show how this total is built</Button>
              <Button variant="quiet" size="sm" href={hrefFor("provenance")}>Review provenance</Button>
            </div>
          </div>
        </Panel>

        <Panel className={s.contrib} title="Largest contributions" subtitle={`kg CO₂e per ${unitPer}`} testId="overview-contributions"
          actions={<Segmented label="Group contributions by" value={view} onChange={setView}
            options={[{ value: "process", label: "Exchanges" }, { value: "stage", label: "Stages" }, { value: "material", label: "Materials" }]} />}
          footer={<>Bars carry the provenance texture of the underlying exchange. <a href={hrefFor("results")}>See all contributions</a></>}>
          <BarList items={top} format={(x) => fmtNum(x, 0)} axisTitle="kg CO₂e"
            onSelect={(k) => wb.openDrill({ kind: view === "stage" ? "stage" : view === "material" ? "material" : "exchange", id: k })} testId="top-contributors" />
        </Panel>

        </div>
        <div className={s.col}>
        <Panel className={s.scope} title="Boundary and scenario" subtitle={r.boundary.gate_description} testId="overview-scope">
          <div className={s.scopeGrid}>
            <BoundaryRibbon boundary={r.boundary} stageValues={r.contributions.by_stage} onStage={(k) => wb.openDrill({ kind: "stage", id: k })} />
            <KeyValue items={[
              ["Scenario", <span key="sc">{r.scenario.name} <StatusLabel status={r.scenario.kind === "BASELINE" ? "INFO" : "OPEN"} label={humanise(r.scenario.kind)} /></span>],
              ["Grid electricity", elec ? (
                <button key="el" type="button" className="hv-link" onClick={() => wb.openDrill({ kind: "electricity", id: "IN" })}>
                  {elec.edition_label ?? elec.label}: {elec.original_value} {elec.original_unit} generation-side
                  {typeof elec.td_loss_fraction === "number" ? `, T&D ${fmtPct(elec.td_loss_fraction)} applied` : ", no T&D gross-up"}
                </button>) : "No Indian grid electricity in this scenario"],
              ["Cell origin", settingValue(r.scenario.settings.cell_origin)],
              ["Domestic freight", `${settingValue(r.scenario.settings.domestic_leg_mode)} (assumed distances)`],
              ["End of life", r.scenario.settings.eol_enabled ? "Separate extension shown in Results; never added to the total" : "Not modelled in this scenario"],
              ["Data gaps", r.unresolved.length ? (
                <span key="gap">{plural(r.unresolved.length, "unresolved exchange")} excluded, not counted as zero: {r.unresolved.map((u) => u.exchange_id).join(", ")}</span>
              ) : "None"],
            ]} />
          </div>
        </Panel>

        <Panel className={s.checks} title="Validation and data warnings" testId="overview-validation"
          actions={v && <StatusLabel status={v.overall} size="lg" label={`Overall ${v.overall === "WARN" ? "warning" : v.overall.toLowerCase()}`} />}>
          {wb.validation.error ? <ErrorState error={wb.validation.error} compact onRetry={wb.validation.refetch} /> : !v ? <Skeleton lines={5} /> : (
            <div style={{ display: "grid", gap: 14 }}>
              <div className={s.counts}>
                <StatusLabel status="PASS" label={`${v.counts.PASS ?? 0} pass`} />
                <StatusLabel status="WARN" label={`${v.counts.WARN ?? 0} warn`} />
                <StatusLabel status="FAIL" label={`${v.counts.FAIL ?? 0} fail`} />
                {(v.counts.INFO ?? 0) > 0 && <StatusLabel status="INFO" label={`${v.counts.INFO} info`} />}
              </div>
              <ul className={s.warnList}>
                {warnChecks.map((c) => (
                  <li key={c.check_id} className={s.warnItem}>
                    <StatusLabel status={c.status} label={c.status === "WARN" ? "Warn" : "Fail"} />
                    <button type="button" onClick={() => wb.openDrill({ kind: "check", id: c.check_id })}>
                      <span className={s.warnName}>{c.name.split(" (")[0]}</span>
                      <span className={s.warnSummary}>{c.summary}</span>
                    </button>
                  </li>
                ))}
                {warnChecks.length === 0 && <li className="muted">All checks pass.</li>}
              </ul>
              <div className={s.fresh}>
                <span><b>Source freshness.</b> {srcRows.length} sources in use{oldest ? `; oldest retrieval ${oldest.age_days} days ago (${oldest.source_id})` : ""}.</span>
                <span>Excluded flows: {r.excluded.length} documented ({r.excluded.filter((e) => e.type === "CUT_OFF").length} cut-off). <a href={hrefFor("validation")}>Open validation</a></span>
              </div>
            </div>
          )}
        </Panel>
        </div>
      </div>
    </>
  );
}
