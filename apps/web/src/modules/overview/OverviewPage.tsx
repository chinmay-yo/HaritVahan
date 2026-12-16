// Overview (agents.md §7.4): result and functional unit, scope and scenario, uncertainty, provenance mix, where emissions
// enter the supply chain, contributions, validation and source freshness. One focal block per row (ADR-0013).
import { useState } from "react";
import { BarList, BatteryPack3D, Button, Dumbbell, EmptyState, ErrorState, Icon, KeyValue, Notice, PageHeader, Panel, Segmented, ShareBar, Skeleton, StatusLabel } from "../../components";
import type { BarItem, PackMix } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { hrefFor, navigate } from "../../app/router";
import { api } from "../../services/api";
import { useQuery } from "../../services/query";
import { fmtNum, fmtPct, humanise, plural, stageLabel } from "../../lib/format";
import { PROVENANCE } from "../../lib/provenance";
import type { Bucket, CheckResult, DeterministicResult } from "../../services/types";

/** Provenance shares of the result, for the battery pack's dyed cells. */
function packMix(buckets: Bucket[]): PackMix {
  const share = (k: string) => buckets.find((b) => b.key === k)?.share ?? 0;
  return { ip: share("INDIAN_PRIMARY"), ia: share("INDIAN_ADAPTED"), gp: share("GLOBAL_PROXY"), syn: share("SYNTHETIC") };
}
import { DistributionStrip } from "../common/Distribution";
import { Co2e, provTone, settingValue, stageZeroLabel } from "../common/domain";
import { useMonteCarloRunner } from "../common/useMonteCarlo";
import { SupplyChainWeb } from "../network/SupplyChainWeb";
import s from "./overview.module.css";

function provenanceSentence(r: DeterministicResult): string {
  const share = (k: string) => r.contributions.by_provenance.find((b) => b.key === k)?.share ?? 0;
  const ip = share("INDIAN_PRIMARY"), ia = share("INDIAN_ADAPTED"), gp = share("GLOBAL_PROXY");
  const parts: string[] = [];
  if (ip > 0) parts.push(`${fmtPct(ip)} rests on Indian primary data`);
  if (ia > 0) parts.push(`${fmtPct(ia)} on global values adjusted with Indian parameters`);
  if (gp > 0) parts.push(`${fmtPct(gp)} on global proxies`);
  const tail = ip === 0 ? " No exchange has Indian evidence for both its quantity and its factor yet, so this is a blended framework, not an Indian database." : "";
  return `Of this result, ${parts.join(", ")}.${tail}`;
}

/** The second lens (ADR-0016): where the emission factors alone come from, whatever the quantity basis. */
function factorOriginSentence(r: DeterministicResult): string {
  const share = (k: string) => r.contributions.by_factor_origin?.find((b) => b.key === k)?.share ?? 0;
  const ip = share("INDIAN_PRIMARY"), ia = share("INDIAN_ADAPTED");
  if (ip + ia === 0) return "Every emission factor in this result comes from a global dataset.";
  return `Counting the emission factors alone, ${fmtPct(ip + ia)} of this result is computed with Indian data: ${fmtPct(ip)} from Indian primary sources such as CEA, the Ministry of Steel and the CCTS smelter baselines, and ${fmtPct(ia)} from India-adapted studies.`;
}

const GLYPH: Record<string, string> = { PASS: "✓", WARN: "!", FAIL: "×", INFO: "i" };

function CheckGrid({ checks, onOpen }: { checks: CheckResult[]; onOpen: (id: string) => void }) {
  return (
    <ul className={s.checkGrid} aria-label="Validation checks">
      {checks.map((c, i) => (
        <li key={c.check_id} style={{ animationDelay: `${i * 25}ms` }}>
          <button type="button" className={`${s.checkTile} ${s[`ct${c.status}`] ?? ""}`} onClick={() => onOpen(c.check_id)}
            aria-label={`${c.name}: ${c.status.toLowerCase()}. ${c.summary}`} title={`${c.name}: ${c.summary}`}>
            <span aria-hidden="true">{GLYPH[c.status] ?? "?"}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function OverviewPage() {
  const wb = useWorkbench();
  const [view, setView] = useState("process");
  const mcRunner = useMonteCarloRunner(wb.studyId);
  const st = wb.study.data;
  const env = wb.calc.data;
  const r = env?.result;
  const spread = useQuery(wb.studyId && wb.versionId ? `spread:${wb.studyId}:${wb.versionId}:${wb.runs.data?.runs.length ?? 0}` : null, () => api.spread(wb.studyId!, wb.versionId!));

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
      return r.contributions.by_material.slice(0, 7).map((b) => ({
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
  const baseline = spread.data?.scenarios.find((x) => x.kind === "BASELINE") ?? spread.data?.scenarios[0];
  const outlook = (spread.data?.scenarios ?? []).filter((x) => x.scenario_id !== baseline?.scenario_id);

  return (
    <>
      <PageHeader
        title={r.product_system.name}
        description={<>{st.title}. Scenario: {r.scenario.name}.</>}
        actions={<>
          <Button variant="secondary" href={hrefFor("results")}><Icon name="results" size={15} />Open results</Button>
          <Button variant="secondary" href={hrefFor("methodology")}><Icon name="download" size={15} />Export report</Button>
        </>}
      />
      {synthetic && (
        <div className={s.notice}>
          <Notice tone="syn" testId="synthetic-notice"><strong>Synthetic schema demonstration.</strong> Every quantity in this study is a placeholder for testing the powertrain schema and interface. These numbers are not results and must not be cited.</Notice>
        </div>
      )}

      <section className={s.hero} data-testid="overview-result" aria-label="Headline result">
        <div className={s.result}>
          <div className={s.resultText}>
            <span className={s.eyebrow}>{r.total.label}, IPCC AR6</span>
            <div className={s.reading}>
              <span className={s.number} data-testid="headline-total">{fmtNum(r.total.value, 1)}</span>
              <span className={s.unit}><b><Co2e /></b><span>per {unitPer}</span></span>
            </div>
            <div className={s.tags}>
              <span className={s.tag}><Icon name="scenarios" size={13} />{r.scenario.kind === "BASELINE" ? "Baseline scenario" : "Alternative scenario"}</span>
              <span className={s.tag}><Icon name="network" size={13} />Cradle-to-gate, {r.boundary.included_stages.length} stages</span>
              {r.per_kg && <span className={s.tag}>{fmtNum(r.per_kg.value, 2)} kg CO₂e per kg</span>}
            </div>
            <p className={s.small}>
              {r.cell_level_subtotal !== null && <>Cell-level subtotal {fmtNum(r.cell_level_subtotal, 1)}. </>}
              Contributions reconcile to the total {r.reconciliation.ok ? "within 1e-9" : "outside tolerance"}.
            </p>
            <Button variant="secondary" size="sm" onClick={() => wb.openDrill({ kind: "total", id: env.run_id })} testId="open-calculation">Show how this total is built</Button>
          </div>
          <BatteryPack3D mix={packMix(r.contributions.by_provenance)} testId="overview-pack" />
        </div>

        <div className={s.zone} data-testid="overview-uncertainty">
          <div className={s.zoneHead}>
            <h2 className={s.zoneTitle}>Uncertainty within this scenario</h2>
            {mc && <span className={s.zoneMeta}>{mc.settings.runs.toLocaleString("en-IN")} Monte Carlo runs, seed {mc.settings.seed}</span>}
          </div>
          {mc ? (
            <>
              <DistributionStrip counts={mc.histogram.counts} edges={mc.histogram.bin_edges} p5={mc.statistics.p5} median={mc.statistics.median} p95={mc.statistics.p95} deterministic={r.total.value} testId="overview-distribution" />
              <div className={s.stats}>
                <div className={s.stat}><span>Median</span><b>{fmtNum(mc.statistics.median, 1)}</b></div>
                <div className={s.stat}><span>5th–95th percentile</span><b>{fmtNum(mc.statistics.p5, 1)} – {fmtNum(mc.statistics.p95, 1)}</b></div>
                <div className={s.stat}><span>Coefficient of variation</span><b>{fmtPct(mc.statistics.cv)}</b></div>
              </div>
              {wb.mc.stale && <StatusLabel status="STALE" label="Stale: inputs changed since this run" />}
            </>
          ) : wb.mc.loading ? <Skeleton lines={3} /> : (
            <EmptyState compact title="No uncertainty run yet" testId="overview-mc-empty"
              action={<Button size="sm" pending={mcRunner.running}
                onClick={() => mcRunner.start({ scenario_id: wb.scenarioId!, version_id: wb.versionId ?? undefined, runs: wb.meta.data?.defaults.monte_carlo_runs ?? 10000, seed: wb.meta.data?.defaults.monte_carlo_seed ?? 20261216 })}>
                {mcRunner.running ? `Running ${Math.round((mcRunner.job?.progress ?? 0) * 100)}%` : "Run 10,000 Monte Carlo runs"}
              </Button>}>
              Pedigree-based input distributions with a fixed seed, so a rerun reproduces the interval exactly.
              {mcRunner.error && <> {mcRunner.error.message}</>}
            </EmptyState>
          )}
        </div>

        <div className={s.zone}>
          <div className={s.zoneHead}>
            <h2 className={s.zoneTitle}>Where the data comes from</h2>
            <span className={s.zoneMeta}>Weighted by contribution</span>
          </div>
          <ShareBar tall animate testId="provenance-strip" onSelect={(k) => wb.openDrill({ kind: "prov", id: k })}
            segments={r.contributions.by_provenance.map((b) => ({
              key: b.key, label: PROVENANCE[b.key as "GLOBAL_PROXY"]?.label ?? b.label, code: PROVENANCE[b.key as "GLOBAL_PROXY"]?.code,
              share: b.share, tone: provTone(b.key), valueLabel: `${fmtNum(b.value, 1)}`,
              ariaLabel: `${b.label}: ${fmtPct(b.share)} of the result, ${fmtNum(b.value, 2)} kg CO2e`,
            }))} />
          <p className={s.sentence} data-testid="provenance-sentence">{provenanceSentence(r)}</p>
          {r.contributions.by_factor_origin && (
            <div className={s.originLens} data-testid="factor-origin">
              <span className={s.originLabel}>Emission factors alone</span>
              <ShareBar testId="factor-origin-strip"
                segments={r.contributions.by_factor_origin.map((b) => ({
                  key: b.key, label: PROVENANCE[b.key as "GLOBAL_PROXY"]?.label ?? b.label, code: PROVENANCE[b.key as "GLOBAL_PROXY"]?.code,
                  share: b.share, tone: provTone(b.key), valueLabel: `${fmtNum(b.value, 1)}`,
                  ariaLabel: `Emission factors from ${b.label}: ${fmtPct(b.share)} of the result`,
                }))} />
              <p className={s.sentence} data-testid="factor-origin-sentence">{factorOriginSentence(r)}</p>
            </div>
          )}
          {r.synthetic_share > 0 && <Notice tone="syn">{fmtPct(r.synthetic_share)} of the result comes from synthetic placeholder values.</Notice>}
          <a className="hv-link" href={hrefFor("provenance")}>Review provenance</a>
        </div>
      </section>

      <Panel className={s.network} testId="overview-network">
        <SupplyChainWeb compact testId="overview-supply-chain" />
      </Panel>

      <div className={s.row}>
        <Panel title="Largest contributions" subtitle={`kg CO₂e per ${unitPer}`} testId="overview-contributions"
          actions={<Segmented label="Group contributions by" value={view} onChange={setView}
            options={[{ value: "process", label: "Exchanges" }, { value: "stage", label: "Stages" }, { value: "material", label: "Materials" }]} />}
          footer={<>Bars carry the provenance texture of the underlying exchange. <a href={hrefFor("results")}>See all contributions</a></>}>
          <BarList items={top} format={(x) => fmtNum(x, 0)} axisTitle="kg CO₂e"
            onSelect={(k) => wb.openDrill({ kind: view === "stage" ? "stage" : view === "material" ? "material" : "exchange", id: k })} testId="top-contributors" />
        </Panel>

        <Panel title="Validation" subtitle="Automated checks on this version and scenario" testId="overview-validation"
          actions={v && <StatusLabel status={v.overall} size="lg" label={`Overall ${v.overall === "WARN" ? "warning" : v.overall.toLowerCase()}`} />}>
          {wb.validation.error ? <ErrorState error={wb.validation.error} compact onRetry={wb.validation.refetch} /> : !v ? <Skeleton lines={5} /> : (
            <div className={s.valid}>
              <div className={s.counts}>
                <span className={s.countPass}><b>{v.counts.PASS ?? 0}</b> pass</span>
                <span className={s.countWarn}><b>{v.counts.WARN ?? 0}</b> warn</span>
                <span className={s.countFail}><b>{v.counts.FAIL ?? 0}</b> fail</span>
                {(v.counts.INFO ?? 0) > 0 && <span><b>{v.counts.INFO}</b> info</span>}
              </div>
              <CheckGrid checks={v.checks} onOpen={(id) => wb.openDrill({ kind: "check", id })} />
              <ul className={s.warnList}>
                {warnChecks.slice(0, 4).map((c) => (
                  <li key={c.check_id} className={s.warnItem}>
                    <StatusLabel status={c.status} label={c.status === "WARN" ? "Warn" : "Fail"} />
                    <button type="button" onClick={() => wb.openDrill({ kind: "check", id: c.check_id })}>
                      <span className={s.warnName}>{c.name.split(" (")[0]}</span>
                    </button>
                  </li>
                ))}
                {warnChecks.length > 4 && <li className="muted small">and {warnChecks.length - 4} more in <a href={hrefFor("validation")}>Validation</a></li>}
                {warnChecks.length === 0 && <li className="muted">All checks pass.</li>}
              </ul>
              <p className={s.fresh}>
                <b>Source freshness.</b> {srcRows.length} sources in use{oldest ? `; oldest retrieval ${oldest.age_days} days ago (${oldest.source_id})` : ""}.
                {" "}Excluded flows: {r.excluded.length} documented ({r.excluded.filter((e) => e.type === "CUT_OFF").length} cut-off).
              </p>
            </div>
          )}
        </Panel>
      </div>

      <div className={s.row}>
        <Panel title="Scenario outlook" subtitle="How each named alternative moves the total from the baseline" testId="overview-outlook"
          footer={<>Assumption choices, not input uncertainty. <a href={hrefFor("results", { tab: "spread" })}>Compare in Results</a></>}>
          {spread.error ? <ErrorState error={spread.error} compact onRetry={spread.refetch} /> : !spread.data || !baseline ? <Skeleton lines={6} /> : outlook.length === 0 ? (
            <EmptyState compact title="Only the baseline in this study">Add alternative scenarios in Scenarios to see how they move the result.</EmptyState>
          ) : (
            <Dumbbell testId="outlook-dumbbell" fromName="Baseline" toName="Scenario" reference={{ value: baseline.total, label: `Baseline ${fmtNum(baseline.total, 1)}` }}
              selectedKey={wb.scenarioId} onSelect={(k) => wb.selectScenario(k)} format={(x) => fmtNum(x, 0)} axisTitle="kg CO₂e"
              rows={[...outlook].sort((a, b) => a.total - b.total).map((x) => {
                const d = baseline.total ? x.total / baseline.total - 1 : 0;
                return { key: x.scenario_id, label: x.name.split(" (")[0].split(" — ")[0], from: baseline.total, to: x.total,
                  valueLabel: <>{fmtNum(x.total, 1)}<small>{d >= 0 ? "+" : "−"}{fmtPct(Math.abs(d))}</small></>,
                  ariaLabel: `${x.name}: ${fmtNum(x.total, 1)} kg CO2e, ${d >= 0 ? "up" : "down"} ${fmtPct(Math.abs(d))} from the baseline` };
              })} />
          )}
        </Panel>

        <Panel title="Boundary and assumptions" subtitle={r.boundary.gate_description} testId="overview-scope">
          <KeyValue items={[
            ["Scenario", <span key="sc">{r.scenario.name} <StatusLabel status={r.scenario.kind === "BASELINE" ? "INFO" : "OPEN"} label={humanise(r.scenario.kind)} /></span>],
            ["Grid electricity", elec ? (
              <button key="el" type="button" className="hv-link" onClick={() => wb.openDrill({ kind: "electricity", id: "IN" })}>
                {elec.edition_label ?? elec.label}: {elec.original_value} {elec.original_unit} generation-side
                {typeof elec.td_loss_fraction === "number" ? `, T&D ${fmtPct(elec.td_loss_fraction)} applied` : ", no T&D gross-up"}
              </button>) : "No Indian grid electricity in this scenario"],
            ["Cell origin", settingValue(r.scenario.settings.cell_origin)],
            ["Cell materials", settingValue(r.scenario.settings.material_sourcing ?? "IMPORTED")],
            ["Domestic freight", `${settingValue(r.scenario.settings.domestic_leg_mode)} (assumed distances)`],
            ["End of life", r.scenario.settings.eol_enabled ? "Separate extension in Results; never added to the total" : "Not modelled in this scenario"],
            ["Data gaps", r.unresolved.length ? (
              <span key="gap">{plural(r.unresolved.length, "unresolved exchange")} excluded, not counted as zero: {r.unresolved.map((u) => u.exchange_id).join(", ")}</span>
            ) : "None"],
          ]} />
        </Panel>
      </div>
    </>
  );
}
