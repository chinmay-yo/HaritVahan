// Methodology & Export: boundary, cut-offs, data gaps, assumptions, method versions, licences, narrative and exports (features.md §7.6, P0.13).
import { Button, DataTable, ErrorState, KeyValue, Notice, PageHeader, Panel, Skeleton, StatusLabel } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { hrefFor } from "../../app/router";
import { api } from "../../services/api";
import { useQuery } from "../../services/query";
import { fmtNum, fmtSig, humanise, stageLabel } from "../../lib/format";
import type { DeterministicResult, SourceRecord } from "../../services/types";
import { BoundaryDiagram } from "../common/Boundary";
import { ExchangeLink, SETTING_LABELS, settingValue, SourceList } from "../common/domain";
import s from "./methodology.module.css";

const FORMATS: { format: string; name: string; desc: string; inline?: boolean }[] = [
  { format: "pdf", name: "PDF report", desc: "Readable report: headline, boundary, contributions, provenance mix, uncertainty, validation, warnings, assumptions, exclusions, licence notes and limitations.", inline: true },
  { format: "html", name: "HTML report", desc: "The same report as a self-contained web page with charts.", inline: true },
  { format: "xlsx", name: "Excel workbook", desc: "Sheets for inventory, source register, scenario, results, uncertainty and validation." },
  { format: "csv", name: "CSV bundle (zip)", desc: "One CSV per table: inventory, contributions, provenance, sources, parameters, checks." },
  { format: "json", name: "JSON package", desc: "The full machine-readable result package, matching the saved snapshot." },
  { format: "zip", name: "Reproducible package (zip)", desc: "JSON, CSV, report, workbook and a standard-library reproduce.py that recomputes the total from the package." },
];

function Assumptions({ r }: { r: DeterministicResult }) {
  const src = useQuery("source:SRC-HV-ASSUMPTIONS", (sig) => api.source("SRC-HV-ASSUMPTIONS", sig));
  const assumed = r.parameters_used.filter((p) => p.data_status === "ASSUMPTION" || p.origin === "SCENARIO_OVERRIDE");
  return (
    <Panel title="Assumptions" subtitle="Team modelling assumptions and scenario choices behind this result" testId="assumptions">
      <div className={s.stack}>
        {src.data && (
          <ul className={s.assume}>
            {src.data.values_used.map((v) => {
              const id = v.locator.match(/Assumption (A\d+)/)?.[1] ?? "";
              return <li key={v.key}><span className={s.aid}>{id}</span><span>{v.locator.replace(/^Assumption A\d+:\s*/, "")}</span><span className="muted small">{String(v.value)} {v.unit}</span></li>;
            })}
          </ul>
        )}
        <KeyValue compact items={Object.entries(r.scenario.settings).filter(([, v]) => v !== null).map(([k, v]) => [SETTING_LABELS[k] ?? k, settingValue(v)] as [string, string])} />
        {assumed.length > 0 && (
          <Notice tone="warn"><b>Assumed or overridden parameters in this scenario:</b> {assumed.map((p) => `${p.label} = ${fmtSig(p.value, 5)} ${p.unit}${p.baseline_value !== null && p.baseline_value !== undefined ? ` (study value ${fmtSig(p.baseline_value, 5)})` : ""}`).join("; ")}.</Notice>
        )}
      </div>
    </Panel>
  );
}

function Licences({ r }: { r: DeterministicResult }) {
  const q = useQuery("sources", (sig) => api.sources(sig));
  const used = new Set(r.contributions.by_exchange.flatMap((e) => [...e.source_ids, ...e.components.flatMap((c) => c.source_ids)]));
  Object.values(r.electricity ?? {}).forEach((e) => e.source_ids.forEach((x) => used.add(x)));
  const rows = (q.data?.sources ?? []).filter((x) => used.has(x.source_id));
  const cols: Column<SourceRecord>[] = [
    { key: "source_id", header: "Source", render: (x) => <SourceList ids={[x.source_id]} /> },
    { key: "title", header: "Title" },
    { key: "licence", header: "Licence or terms" },
    { key: "redistribution_allowed", header: "Redistribution", value: (x) => (x.redistribution_allowed ? "allowed" : "cite only"), render: (x) => <StatusLabel status={x.redistribution_allowed ? "PASS" : "WARN"} label={x.redistribution_allowed ? "Allowed" : "Cite only"} /> },
    { key: "retrieved_at", header: "Retrieved" },
  ];
  return (
    <Panel flush title={`Data citations and licences (${rows.length} sources in this result)`} subtitle="Exports include source metadata only; licensed raw content is never redistributed" testId="licences">
      <DataTable columns={cols} rows={q.data ? rows : undefined} loading={q.loading} rowKey={(x) => x.source_id} caption="Sources used in this result" pageSize={12} dense exportName="sources_used" />
    </Panel>
  );
}

export function MethodologyPage() {
  const wb = useWorkbench();
  const r = wb.calc.data?.result;
  const narrative = useQuery(wb.studyId && wb.scenarioId && wb.versionId ? `narrative:${wb.studyId}:${wb.versionId}:${wb.scenarioId}:${wb.mc.summary?.run_id ?? ""}` : null,
    (sig) => api.narrative(wb.studyId!, wb.scenarioId!, sig));
  if (wb.calc.error) return (<><PageHeader title="Methodology & Export" /><ErrorState error={wb.calc.error} onRetry={wb.calc.refetch} /></>);
  if (!r || !wb.studyId) return (<><PageHeader title="Methodology & Export" /><Skeleton lines={12} /></>);
  const mcRun = wb.mc.run && !wb.mc.stale ? wb.mc.run.run_id : undefined;
  const v = wb.validation.data;
  type Exc = DeterministicResult["excluded"][number];
  const excCols: Column<Exc>[] = [
    { key: "exchange_id", header: "ID", render: (x) => <ExchangeLink id={x.exchange_id} /> },
    { key: "flow_name", header: "Flow" },
    { key: "type", header: "Type", value: (x) => humanise(x.type) },
    { key: "mass_share_pct", header: "Mass share", unit: "% of product mass", align: "right", value: (x) => x.mass_share_pct ?? null, render: (x) => (x.mass_share_pct === null || x.mass_share_pct === undefined ? null : `${fmtNum(x.mass_share_pct, 2)}%`), nullHint: "Not a mass flow" },
    { key: "reason", header: "Reason" },
    { key: "evidence_source_ids", header: "Evidence", sortable: false, render: (x) => <SourceList ids={x.evidence_source_ids} /> },
  ];
  return (
    <>
      <PageHeader title="Methodology & Export" description="How this result is defined and calculated, what it leaves out, and the evidence behind it. Every export carries the same warnings, assumptions, exclusions and licence notes." />
      <div className={s.stack}>
        <Panel title="System boundary" subtitle={`${r.functional_unit.description}. ${r.boundary.cut_off_rule ?? ""}`} testId="boundary">
          <BoundaryDiagram boundary={r.boundary} />
        </Panel>

        <Panel title="Export the study" subtitle={`Scenario: ${r.scenario.name}. Uncertainty: ${mcRun ? `Monte Carlo run ${mcRun}` : "no current Monte Carlo run (exported without an interval)"}.`} testId="exports">
          <div className={s.exports}>
            {FORMATS.map((f) => (
              <div key={f.format} className={s.export}>
                <span className={s.exportName}>{f.name}</span>
                <p className={s.exportDesc}>{f.desc}</p>
                <div className={s.exportActions}>
                  <Button size="sm" href={api.exportUrl(wb.studyId!, { scenario_id: wb.scenarioId!, format: f.format, mc_run_id: mcRun, version_id: wb.versionId ?? undefined })} download testId={`export-${f.format}`}>Download</Button>
                  {f.inline && <Button size="sm" variant="quiet" href={api.exportUrl(wb.studyId!, { scenario_id: wb.scenarioId!, format: f.format, mc_run_id: mcRun, inline: true, version_id: wb.versionId ?? undefined })}>Open in a new tab</Button>}
                </div>
              </div>
            ))}
          </div>
          {r.product_system.synthetic && <div style={{ marginTop: 12 }}><Notice tone="syn">This study is synthetic; every export labels its records as synthetic demonstration data.</Notice></div>}
        </Panel>

        <div className={s.two}>
          <Panel title="Method and versions" testId="method-versions">
            <KeyValue items={[
              ["Impact method", r.method.label], ["Calculation", `GHG = Σ A × EF; ${r.engine.name} ${r.engine.version} (${r.engine.adapter} adapter)`],
              ["Pedigree matrix", r.pedigree_version], ["Factor library", r.factor_library_version], ["Electricity model", r.electricity_model_version],
              ["Source register", wb.meta.data ? `v${wb.meta.data.source_register.register_version}, compiled ${wb.meta.data.source_register.compiled_at}` : null],
              ["Study version", r.study ? `v${r.study.version_no} (${r.study.version_id})` : null], ["Input hash", <code key="h">{r.input_hash.slice(0, 20)}…</code>],
              ["Monte Carlo default", wb.meta.data ? `${wb.meta.data.defaults.monte_carlo_runs.toLocaleString("en-IN")} runs, seed ${wb.meta.data.defaults.monte_carlo_seed}` : null],
            ]} />
          </Panel>
          <Panel title="Limitations" testId="limitations">
            <ul className={s.limits}>
              {wb.meta.data && <li>{wb.meta.data.data_integrity_statement}</li>}
              {r.blended_framework && !/blended framework/i.test(wb.meta.data?.data_integrity_statement ?? "") && <li>Blended framework: global proxy and Indian-adapted inputs remain; the result is not presented as a wholly Indian-primary inventory.</li>}
              {r.unresolved.map((u) => <li key={u.exchange_id}>Unresolved, excluded from the total and never counted as zero: {u.flow_name} ({stageLabel(u.stage)}). {u.reason}</li>)}
              {r.product_system.synthetic && <li>Synthetic study: every quantity is a placeholder.</li>}
              <li>Use phase, maintenance and end of life are outside the core boundary; end of life is reported only as a separate extension.</li>
              <li>Plausibility corridors are secondary-source smoke checks, not calibration targets.</li>
            </ul>
          </Panel>
        </div>

        <Panel flush title={`Cut-off and exclusions (${r.excluded.length})`} subtitle="Every exclusion has a reason and evidence; all appear in exports" testId="exclusions">
          <DataTable columns={excCols} rows={r.excluded} rowKey={(x) => x.exchange_id} caption="Documented exclusions" pageSize={0} dense exportName="exclusions" />
        </Panel>

        <div className={s.two}>
          <Assumptions r={r} />
          <Panel title="Validation messages" subtitle={v ? `Overall ${v.overall.toLowerCase()}; included in every export` : undefined} testId="validation-messages">
            {!v ? <Skeleton lines={5} /> : (
              <ul className={s.limits}>
                {v.checks.filter((c) => c.status !== "PASS").map((c) => <li key={c.check_id}><StatusLabel status={c.status} /> <b style={{ fontWeight: 500 }}>{c.check_id}</b>: {c.summary}</li>)}
                {v.checks.every((c) => c.status === "PASS") && <li>All checks pass.</li>}
                <li><a href={hrefFor("validation")}>Benchmark references and full check details</a></li>
              </ul>
            )}
          </Panel>
        </div>

        <Licences r={r} />

        <Panel title="Result narrative" subtitle={narrative.data ? `${narrative.data.generator}: every sentence is filled from the saved result and cites its sources` : "Template-generated summary"} testId="narrative">
          {narrative.error ? <ErrorState error={narrative.error} onRetry={narrative.refetch} /> : !narrative.data ? <Skeleton lines={6} /> : (
            <div className={s.narr}>
              {narrative.data.paragraphs.map((p) => (
                <p key={p.topic}><span className={s.narrTopic}>{humanise(p.topic.replace(/_/g, " "))}</span>{p.text}{p.citations.length > 0 && <span className={s.cites}><SourceList ids={p.citations} /></span>}</p>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
