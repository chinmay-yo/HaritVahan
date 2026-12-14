// Provenance explorer: class definitions and contribution-weighted shares, proxy replacement plan, source register,
// pedigree matrix and factor library (features.md §7.3, P0.4–P0.6).
import { useState } from "react";
import { Button, DataTable, ErrorState, Field, FilterBar, Heatmap, Notice, PageHeader, Panel, ProvenanceBadge, Segmented, Select, Skeleton, StatusLabel, Tabs, TextInput, Toggle, useToast } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { setQuery } from "../../app/router";
import { api } from "../../services/api";
import { invalidate, useMutation, useQuery } from "../../services/query";
import { fmtNum, fmtPct, humanise, stageLabel } from "../../lib/format";
import { PROVENANCE, PROV_ORDER } from "../../lib/provenance";
import type { FactorRecord, SourceRecord } from "../../services/types";
import { PROV_OPTIONS, SCOPE_OPTIONS, SourceList, STAGE_OPTIONS, STATUS_OPTIONS } from "../common/domain";
import s from "./provenance.module.css";

const TABS = [
  { key: "mix", label: "Classes and mix" },
  { key: "plan", label: "Proxy replacement plan" },
  { key: "sources", label: "Source register" },
  { key: "pedigree", label: "Pedigree matrix" },
  { key: "factors", label: "Factor library" },
];
const DIMS = [
  { key: "reliability", label: "Reliability" }, { key: "completeness", label: "Completeness" }, { key: "temporal", label: "Temporal" },
  { key: "geographical", label: "Geographical" }, { key: "technological", label: "Technological" },
];

function useInventory() {
  const wb = useWorkbench();
  const f = wb.filters;
  const key = `inventory:${wb.studyId}:${wb.versionId}:${wb.scenarioId}:${f.q}|${f.stage}|${f.prov}|${f.status}|${f.scope}`;
  return useQuery(wb.studyId && wb.versionId ? key : null, (sig) => api.inventory(wb.studyId!, {
    version_id: wb.versionId, scenario_id: wb.scenarioId, q: f.q, stage: f.stage, provenance: f.prov, status: f.status, scope: f.scope, sort: "value", order: "desc", page_size: 500,
  }, sig));
}

function MixTab() {
  const wb = useWorkbench();
  const classes = useQuery("provclasses", (sig) => api.provenanceClasses(sig));
  const inv = useInventory();
  const r = wb.calc.data?.result;
  if (!r || !classes.data) return <Skeleton lines={8} />;
  const rows = inv.data?.rows ?? [];
  return (
    <div className={s.stack}>
      <div className={s.classes}>
        {PROV_ORDER.map((k) => {
          const def = classes.data!.classes.find((c) => c.key === k);
          const b = r.contributions.by_provenance.find((x) => x.key === k);
          const n = rows.filter((x) => x.provenance_class === k).length;
          return (
            <section key={k} className={`${s.classCard} ${k === "INDIAN_PRIMARY" ? s.cIP : k === "INDIAN_ADAPTED" ? s.cIA : s.cGP}`} aria-labelledby={`cls-${k}`} data-testid={`class-${k}`}>
              <h2 id={`cls-${k}`} style={{ fontSize: 15 }}><ProvenanceBadge value={k} /></h2>
              <span className={s.classShare}>{fmtPct(b?.share ?? 0)}</span>
              <span className={s.meter} role="img" aria-label={`${fmtPct(b?.share ?? 0)} of the result`}>
                <span className={s.meterFill} style={{ width: (b?.share ?? 0) > 0 ? `max(3px, ${((b?.share ?? 0) * 100).toFixed(2)}%)` : 0 }} />
              </span>
              <span className={s.classMeta}>of the result ({fmtNum(b?.value ?? 0, 2)} kg CO₂e), across {n} exchange row{n === 1 ? "" : "s"} shown</span>
              <p className={s.classDef}>{def?.definition}</p>
              <p className={s.classReq}><b>Required evidence.</b> {def?.requirements}</p>
              <div><Button variant="secondary" size="sm" onClick={() => wb.openDrill({ kind: "prov", id: k })}>See contributing components</Button></div>
            </section>
          );
        })}
      </div>
      <Notice tone="info"><b>How shares are weighted.</b> {r.provenance_share_method} The row counts above are for orientation only.</Notice>
      {r.contributions.by_factor_origin && (
        <Panel title="Where the emission factors come from" subtitle="The same result, grouped by the origin of the emission factor alone, whatever the quantity basis" testId="factor-origin-panel">
          <div className={s.originRows}>
            {PROV_ORDER.map((k) => {
              const b = r.contributions.by_factor_origin.find((x) => x.key === k);
              return (
                <div key={k} className={`${s.originRow} ${k === "INDIAN_PRIMARY" ? s.cIP : k === "INDIAN_ADAPTED" ? s.cIA : s.cGP}`}>
                  <ProvenanceBadge value={k} />
                  <span className={s.meter} role="img" aria-label={`Emission factors from ${PROVENANCE[k].label}: ${fmtPct(b?.share ?? 0)} of the result`}>
                    <span className={s.meterFill} style={{ width: (b?.share ?? 0) > 0 ? `max(3px, ${((b?.share ?? 0) * 100).toFixed(2)}%)` : 0 }} />
                  </span>
                  <span className={s.originShare}>{fmtPct(b?.share ?? 0)}</span>
                </div>
              );
            })}
          </div>
          <p className="small muted" style={{ margin: 0 }}>{r.factor_origin_method}</p>
        </Panel>
      )}
      {r.blended_framework && <Notice tone="warn"><b>Blended framework.</b> Global proxy and adapted inputs remain, so this is not a wholly Indian-primary database. Every report export says so.</Notice>}
    </div>
  );
}

function PlanTab() {
  const wb = useWorkbench();
  const inv = useInventory();
  if (inv.error) return <ErrorState error={inv.error} onRetry={inv.refetch} />;
  if (!inv.data) return <Skeleton lines={8} />;
  const gp = inv.data.rows.filter((x) => x.provenance_class === "GLOBAL_PROXY");
  const ia = inv.data.rows.filter((x) => x.provenance_class === "INDIAN_ADAPTED");
  return (
    <div className={s.stack}>
      <Panel title={`Global proxies to replace (${gp.length})`} subtitle="Why each proxy is used and the Indian evidence that would replace it, ordered by contribution" testId="proxy-plan">
        <ul className={s.plan}>
          <li className={`${s.planItem} ${s.planHead}`} aria-hidden="true"><span>ID</span><span>Exchange</span><span>Why a global proxy</span><span>Evidence that would replace it</span><span style={{ textAlign: "right" }}>Share</span></li>
          {gp.map((x) => (
            <li key={x.exchange_id} className={s.planItem}>
              <button type="button" className="hv-link" onClick={() => wb.openDrill({ kind: "exchange", id: x.exchange_id })}>{x.exchange_id}</button>
              <span>{x.flow_name}<br /><span className="muted small">{stageLabel(x.stage)}</span></span>
              <span>{x.global_proxy_reason ?? <span className="muted">Reason not recorded</span>}</span>
              <span>{x.future_data_target ?? <span className="muted">Not recorded</span>}</span>
              <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{x.share === null ? <span className="muted" title="No contribution in this scenario">—</span> : fmtPct(x.share, 1)}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title={`Indian-adapted exchanges (${ia.length})`} subtitle="Global or secondary values adjusted with documented Indian parameters">
        <DataTable rows={ia} rowKey={(x) => x.exchange_id} caption="Indian-adapted exchanges" pageSize={0} dense onRowClick={(x) => wb.openDrill({ kind: "exchange", id: x.exchange_id })}
          columns={[
            { key: "exchange_id", header: "ID" }, { key: "flow_name", header: "Exchange" },
            { key: "adaptation_method", header: "Adaptation method" },
            { key: "share", header: "Share", align: "right", value: (x) => x.share, render: (x) => (x.share === null ? null : fmtPct(x.share, 1)), nullHint: "Inactive in this scenario" },
          ]} empty={<span className="muted">No Indian-adapted exchange matches the current filters.</span>} />
      </Panel>
    </div>
  );
}

function AddSourceForm({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const wb = useWorkbench();
  const [v, setV] = useState({ source_id: "SRC-USER-", title: "", publisher: "", year: "", source_type: "PEER_REVIEWED_ARTICLE", url: "", access_method: "PUBLIC_WEB_PDF", licence: "", retrieved_at: new Date().toISOString().slice(0, 10), limitations: "" });
  const [redistribution, setRedistribution] = useState(false);
  const set = (k: keyof typeof v) => (x: string) => setV((c) => ({ ...c, [k]: x }));
  const errs: Record<string, string> = {};
  if (!/^SRC-[A-Z0-9-]{3,60}$/.test(v.source_id)) errs.source_id = "Use SRC- followed by capitals, digits or hyphens";
  if (v.title.trim().length < 3) errs.title = "Enter the document title";
  if (!v.publisher.trim()) errs.publisher = "Enter the publisher";
  if (!v.licence.trim()) errs.licence = "State the licence or terms (write “unknown” if not yet checked)";
  const save = useMutation(async () => {
    const rec = await api.addSource({ ...v, year: v.year ? Number(v.year) : null, url: v.url || null, redistribution_allowed: redistribution, limitations: v.limitations || null } as unknown as Partial<SourceRecord>);
    invalidate("sources");
    toast(`Source ${rec.source_id} recorded as pending approval`);
    onDone();
    return rec;
  });
  const [touched, setTouched] = useState(false);
  return (
    <Panel title="Record a source (metadata only)" subtitle="For PDFs and research documents. New sources start as pending approval." testId="add-source">
      <form onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); setTouched(true); if (Object.keys(errs).length === 0) save.run(); }} noValidate>
        <div className={s.formGrid}>
          <Field label="Source ID" error={touched ? errs.source_id : null}>{(id, d) => <TextInput id={id} describedBy={d} value={v.source_id} onChange={set("source_id")} />}</Field>
          <Field label="Title" error={touched ? errs.title : null}>{(id, d) => <TextInput id={id} describedBy={d} value={v.title} onChange={set("title")} />}</Field>
          <Field label="Publisher" error={touched ? errs.publisher : null}>{(id, d) => <TextInput id={id} describedBy={d} value={v.publisher} onChange={set("publisher")} />}</Field>
          <Field label="Year">{(id) => <TextInput id={id} type="number" value={v.year} onChange={set("year")} />}</Field>
          <Field label="Source type">{(id) => <Select id={id} value={v.source_type} onChange={set("source_type")} options={["PEER_REVIEWED_ARTICLE", "GOVERNMENT_STATISTIC", "TECHNICAL_REPORT", "INDUSTRY_DATASET", "POLICY_DOCUMENT", "SUPPLIER_DATA"].map((x) => ({ value: x, label: humanise(x) }))} />}</Field>
          <Field label="Access method">{(id) => <Select id={id} value={v.access_method} onChange={set("access_method")} options={["PUBLIC_WEB_PDF", "PUBLIC_WEB_PAGE", "LICENSED_DATABASE", "SUPPLIER_DECLARATION", "MANUAL_TRANSCRIPTION"].map((x) => ({ value: x, label: humanise(x) }))} />}</Field>
          <Field label="URL" hint="A public URL is not proof of redistribution rights">{(id, d) => <TextInput id={id} describedBy={d} value={v.url} onChange={set("url")} />}</Field>
          <Field label="Licence or terms" error={touched ? errs.licence : null}>{(id, d) => <TextInput id={id} describedBy={d} value={v.licence} onChange={set("licence")} />}</Field>
          <Field label="Retrieved on">{(id) => <TextInput id={id} value={v.retrieved_at} onChange={set("retrieved_at")} />}</Field>
          <div className={s.formWide}><Toggle checked={redistribution} onChange={setRedistribution} label="The licence explicitly permits redistribution of the data" /></div>
          <div className={s.formWide}><Field label="Limitations">{(id) => <TextInput id={id} value={v.limitations} onChange={set("limitations")} />}</Field></div>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <Button type="submit" pending={save.pending} disabled={wb.readOnly}>Record source</Button>
          <Button variant="quiet" onClick={onDone}>Cancel</Button>
        </div>
        {save.error && <div style={{ marginTop: 10 }}><ErrorState error={save.error} compact title="The source was not recorded" /></div>}
      </form>
    </Panel>
  );
}

function SourcesTab() {
  const wb = useWorkbench();
  const q = useQuery("sources", (sig) => api.sources(sig));
  const [adding, setAdding] = useState(false);
  const cols: Column<SourceRecord>[] = [
    { key: "source_id", header: "ID" },
    { key: "title", header: "Title", render: (x) => <span><b style={{ fontWeight: 500 }}>{x.title}</b><br /><span className="muted small">{x.publisher}</span></span> },
    { key: "year", header: "Year", align: "right" },
    { key: "source_type", header: "Type", value: (x) => humanise(x.source_type) },
    { key: "licence", header: "Licence", value: (x) => x.licence, render: (x) => <span title={x.allowed_use}>{x.licence.length > 48 ? `${x.licence.slice(0, 48)}…` : x.licence}</span> },
    { key: "redistribution_allowed", header: "Redistribute", value: (x) => (x.redistribution_allowed ? "yes" : "no"), render: (x) => <StatusLabel status={x.redistribution_allowed ? "PASS" : "WARN"} label={x.redistribution_allowed ? "Allowed" : "Cite only"} /> },
    { key: "retrieved_at", header: "Retrieved" },
    { key: "status", header: "Status", render: (x) => <StatusLabel status={x.status === "ACTIVE" ? "OK" : x.status} label={humanise(x.status)} /> },
    { key: "values", header: "Values used", align: "right", value: (x) => x.values_used.length },
  ];
  return (
    <div className={s.stack}>
      {adding && <AddSourceForm onDone={() => setAdding(false)} />}
      <Panel flush title="Source register" subtitle={q.data ? `${q.data.sources.length} records. Licensed datasets are cited, not redistributed.` : undefined}
        actions={<Button variant="secondary" size="sm" onClick={() => setAdding(true)} disabled={adding}>Record a source</Button>} testId="source-register">
        {q.error ? <div style={{ padding: 16 }}><ErrorState error={q.error} onRetry={q.refetch} /></div> : (
          <DataTable columns={cols} rows={q.data?.sources} loading={q.loading} rowKey={(x) => x.source_id} caption="Source register" search pageSize={40} dense
            exportName="source_register_metadata" onRowClick={(x) => wb.openDrill({ kind: "source", id: x.source_id })} rowLabel={(x) => `${x.source_id}, open source details`} />
        )}
      </Panel>
    </div>
  );
}

function PedigreeTab() {
  const wb = useWorkbench();
  const [level, setLevel] = useState("exchange");
  const inv = useInventory();
  const factors = useQuery("factors", (sig) => api.factors(sig));
  const ref = useQuery("pedigree", (sig) => api.pedigree(sig));
  const exRows = (inv.data?.rows ?? []).filter((x) => x.pedigree);
  const fRows = (factors.data?.factors ?? []).filter((x) => x.pedigree);
  return (
    <div className={s.stack}>
      <Panel title="Data-quality scores" subtitle="Pedigree matrix: 1 is best, 5 is worst. Scores map to lognormal spread through the versioned matrix below." testId="pedigree-matrix"
        actions={<Segmented label="Score level" value={level} onChange={setLevel} options={[{ value: "exchange", label: "Exchanges" }, { value: "factor", label: "Emission factors" }]} />}>
        {level === "exchange" ? (
          !inv.data ? <Skeleton lines={8} /> : (
            <Heatmap caption="Pedigree scores by exchange" rowHeader="Exchange" cols={DIMS} testId="pedigree-heatmap"
              rows={exRows.map((x) => ({ key: x.exchange_id, label: <span><b style={{ fontWeight: 600 }}>{x.exchange_id}</b> {x.flow_name.length > 46 ? `${x.flow_name.slice(0, 46)}…` : x.flow_name}</span> }))}
              value={(rk, ck) => exRows.find((x) => x.exchange_id === rk)?.pedigree?.[ck] ?? null}
              onSelectRow={(k) => wb.openDrill({ kind: "exchange", id: k })} />
          )
        ) : (
          !factors.data ? <Skeleton lines={8} /> : (
            <Heatmap caption="Pedigree scores by emission factor" rowHeader="Factor" cols={DIMS}
              rows={fRows.map((x) => ({ key: x.factor_id, label: <span><b style={{ fontWeight: 600 }}>{x.factor_id}</b> {x.name.length > 40 ? `${x.name.slice(0, 40)}…` : x.name}</span> }))}
              value={(rk, ck) => (fRows.find((x) => x.factor_id === rk)?.pedigree as unknown as Record<string, number> | undefined)?.[ck] ?? null}
              onSelectRow={(k) => setQuery({ tab: "factors", factor: k })} />
          )
        )}
      </Panel>
      {ref.data && (
        <Panel title="Pedigree-to-variance mapping" subtitle={`${ref.data.version}. ${ref.data.formula}`}>
          <table className={s.vtable}>
            <caption className="sr-only">Variance added to ln-space for each indicator score</caption>
            <thead><tr><th scope="col">Indicator</th>{[1, 2, 3, 4, 5].map((n) => <th key={n} scope="col">Score {n}</th>)}</tr></thead>
            <tbody>{Object.entries(ref.data.variance_table).map(([k, vals]) => (
              <tr key={k}><td>{humanise(k)}</td>{vals.map((x, i) => <td key={i} title={ref.data!.criteria[k]?.[i]}>{x}</td>)}</tr>
            ))}</tbody>
          </table>
          <p className="small muted" style={{ margin: "8px 0 0" }}>Basic variance: {Object.entries(ref.data.basic_variance).map(([k, x]) => `${humanise(k)} ${x}`).join(", ")}. Source: <SourceList ids={[ref.data.source_id]} /></p>
        </Panel>
      )}
    </div>
  );
}

function FactorsTab() {
  const q = useQuery("factors", (sig) => api.factors(sig));
  const wb = useWorkbench();
  const focus = wb.route.query.factor;
  const cols: Column<FactorRecord>[] = [
    { key: "factor_id", header: "ID" },
    { key: "name", header: "Name" },
    { key: "unit", header: "Unit" },
    { key: "geography", header: "Geo." },
    { key: "reference_year", header: "Year", align: "right" },
    { key: "provenance_hint", header: "Provenance", value: (x) => x.provenance_hint, render: (x) => <ProvenanceBadge value={x.provenance_hint} compact /> },
    { key: "components", header: "Components", value: (x) => x.components.map((c) => `${c.label} (${c.gas})`).join("; "), render: (x) => (
      <span className="small">{x.components.map((c) => <span key={c.component_id} style={{ display: "block" }}>{c.label} <span className="muted">{c.gas.replace("_", " ")}, {c.characterisation_basis}</span></span>)}</span>
    ) },
    { key: "source_ids", header: "Sources", sortable: false, value: (x) => x.source_ids.join("; "), render: (x) => <SourceList ids={x.source_ids} /> },
    { key: "licence_note", header: "Licence note" },
  ];
  return (
    <Panel flush title="Emission factor library" subtitle="Each factor is built from components with their own provenance class and source" testId="factor-library">
      {q.error ? <div style={{ padding: 16 }}><ErrorState error={q.error} onRetry={q.refetch} /></div> : (
        <DataTable columns={cols} rows={q.data?.factors} loading={q.loading} rowKey={(x) => x.factor_id} caption="Emission factors" search pageSize={30} dense selectedKey={focus ?? null} exportName="factor_library" />
      )}
    </Panel>
  );
}

export function ProvenancePage() {
  const wb = useWorkbench();
  const f = wb.filters;
  const tab = TABS.some((t) => t.key === wb.route.query.tab) ? wb.route.query.tab : "mix";
  const usesFilters = tab === "plan" || tab === "pedigree" || tab === "mix";
  return (
    <>
      <PageHeader title="Provenance" description="Where each number comes from: Indian Primary, Indian Adapted or Global Proxy, with sources, adaptation notes and data-quality scores." />
      <Tabs tabs={TABS} active={tab} onChange={(k) => setQuery({ tab: k })} label="Provenance views" idPrefix="prov" />
      <div className={s.tabPanel} role="tabpanel" id={`prov-panel-${tab}`} aria-labelledby={`prov-tab-${tab}`}>
        {usesFilters && (
          <FilterBar search={{ value: f.q, placeholder: "Flow, ID, material or source", label: "Search exchanges" }}
            filters={[
              { key: "stage", label: "Stage", value: f.stage, options: STAGE_OPTIONS },
              { key: "prov", label: "Provenance", value: f.prov, options: PROV_OPTIONS },
              { key: "status", label: "Status", value: f.status, options: STATUS_OPTIONS },
              { key: "scope", label: "Scope", value: f.scope, options: SCOPE_OPTIONS },
            ]}
            onChange={(k, v) => wb.setFilters({ [k]: v })} onClear={wb.clearFilters} note={<span>Shared with Inventory and Results</span>} />
        )}
        {tab === "mix" && <MixTab />}
        {tab === "plan" && <PlanTab />}
        {tab === "sources" && <SourcesTab />}
        {tab === "pedigree" && <PedigreeTab />}
        {tab === "factors" && <FactorsTab />}
      </div>
    </>
  );
}

