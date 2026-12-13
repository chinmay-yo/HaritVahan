// CSV/JSON import and manual exchange entry. Both go through the same server-side validated mapping; failed or partial
// imports never replace the last good inventory (P0.3, P0.4).
import { useEffect, useMemo, useState } from "react";
import { Button, ConfirmDialog, DataTable, Dialog, Dropzone, ErrorState, Field, Icon, Notice, Segmented, Select, StatusLabel, TextArea, TextInput, useToast } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { api } from "../../services/api";
import { invalidate, useMutation, useQuery } from "../../services/query";
import { fmtDate } from "../../lib/format";
import type { ImportIssue, IngestionRecord, IngestionResponse, InventoryValidation } from "../../services/types";
import { ValidationView } from "../common/ImportCheck";
import { PROV_OPTIONS, SCOPE_OPTIONS, STAGE_OPTIONS } from "../common/domain";
import s from "./inventory.module.css";

const issueCols: Column<ImportIssue>[] = [
  { key: "row", header: "Row", align: "right", nullHint: "File-level issue" },
  { key: "code", header: "Code" },
  { key: "column", header: "Column", nullHint: "Applies to the whole row" },
  { key: "message", header: "Message" },
];

function ReportView({ res }: { res: IngestionResponse }) {
  const r = res.report;
  return (
    <div className={s.report} data-testid="import-report">
      <div className={s.reportHead}>
        <StatusLabel status={res.status} size="lg" />
        <span>{r.rows_valid ?? 0} of {r.rows_total ?? 0} rows valid.</span>
        <span>Raw file stored immutably as {res.artifact_id}.</span>
        {res.promoted_version_id && <span>New study version {res.promoted_version_id}.</span>}
      </div>
      {r.note && <Notice tone={res.status === "SUCCEEDED" ? "info" : "warn"}>{r.note}</Notice>}
      {r.errors.length > 0 && <DataTable columns={issueCols} rows={r.errors} rowKey={(x) => `${x.row}-${x.code}-${x.message}`} caption="Import errors" showCaption pageSize={0} dense />}
      {(r.warnings ?? []).length > 0 && <DataTable columns={issueCols} rows={r.warnings ?? []} rowKey={(x) => `${x.row}-${x.code}-${x.message}`} caption="Import warnings" showCaption pageSize={0} dense />}
    </div>
  );
}

/** Import dialog: drop a file, see the check before uploading, then upload. Failed uploads are stored and logged, never promoted. */
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const wb = useWorkbench();
  const toast = useToast();
  const schema = useQuery("importschema", (sig) => api.importSchema(sig));
  const history = useQuery(wb.studyId ? `ingestions:${wb.studyId}` : null, (sig) => api.ingestions(wb.studyId!, sig));
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [confirm, setConfirm] = useState(false);
  const [check, setCheck] = useState<InventoryValidation | null>(null);
  const upload = useMutation(async () => {
    const res = await api.ingest(wb.studyId!, file!, file!.name, mode, wb.versionId ?? undefined);
    wb.refreshStudy();
    invalidate(`ingestions:${wb.studyId}`);
    toast(res.status === "SUCCEEDED" ? `Imported ${res.report.rows_valid} exchange(s); version ${res.promoted_version_id} created` : `Import ${res.status.toLowerCase()}: the inventory was not changed`, res.status === "SUCCEEDED" ? "ok" : "fail");
    return res;
  });
  useEffect(() => {
    if (!file) { setCheck(null); return undefined; }
    let alive = true;
    api.validateInventory(file, file.name, mode).then((r) => { if (alive) setCheck(r); }).catch(() => { if (alive) setCheck(null); });
    return () => { alive = false; };
  }, [file, mode]);
  const templateHref = schema.data ? `data:text/csv;charset=utf-8,${encodeURIComponent(schema.data.template_csv)}` : undefined;
  const histCols: Column<IngestionRecord>[] = [
    { key: "created_at", header: "When", value: (x) => x.created_at, render: (x) => fmtDate(x.created_at) },
    { key: "status", header: "Status", render: (x) => <StatusLabel status={x.status} /> },
    { key: "rows", header: "Valid rows", align: "right", value: (x) => `${x.report?.rows_valid ?? 0} / ${x.report?.rows_total ?? 0}` },
    { key: "artifact_id", header: "Raw artifact" },
    { key: "promoted_version_id", header: "Promoted to", nullHint: "Not promoted: failed or partial imports never replace the last good inventory" },
  ];
  return (
    <Dialog open onClose={onClose} size="md" title="Import exchanges" testId="import-panel"
      description="Files are stored unchanged and checked; a new version is created only when every row passes."
      footer={<>
        {templateHref ? <a className="hv-link small" href={templateHref} download="haritvahan_inventory_template.csv">Download the CSV template</a> : <span />}
        <div style={{ display: "flex", gap: 8 }}>
          <Button variant="quiet" onClick={onClose}>Close</Button>
          <Button onClick={() => (mode === "replace" ? setConfirm(true) : upload.run())} disabled={!file || wb.readOnly} pending={upload.pending} testId="import-upload"
            title={wb.readOnly ? "Read-only demo: imports are disabled" : undefined}><Icon name="upload" size={15} />Upload and validate</Button>
        </div>
      </>}>
      <div className={s.stack}>
        <Segmented label="Import mode" value={mode} onChange={(v) => setMode(v as "append" | "replace")}
          options={[{ value: "append", label: "Add to the inventory" }, { value: "replace", label: "Replace the inventory" }]} />
        <Dropzone accept=".csv,.json,text/csv,application/json" file={file} onFile={(f) => { setFile(f); upload.reset(); }} title="Drop a CSV or JSON file here"
          hint="Up to 2 MiB. You will see the check before anything is imported." testId="import-drop" inputTestId="import-file" />
        {schema.data && <p className="small muted" style={{ margin: 0 }}>Required columns: {schema.data.columns.required.join(", ")}.</p>}
        {check && !upload.result && <ValidationView v={check} testId="import-check" />}
        {upload.error && <ErrorState error={upload.error} title="The upload was rejected" />}
        {upload.result && <ReportView res={upload.result} />}
        <details className={s.history}>
          <summary>Import history for this study ({history.data?.ingestions.length ?? 0})</summary>
          <DataTable columns={histCols} rows={history.data?.ingestions} loading={history.loading} rowKey={(x) => x.ingestion_id} caption="Import history for this study" pageSize={8}
            empty={<span className="muted">No imports yet for this study.</span>} dense />
        </details>
      </div>
      <ConfirmDialog open={confirm} title="Replace the whole inventory?" confirmLabel="Replace inventory" tone="danger" pending={upload.pending}
        onCancel={() => setConfirm(false)} onConfirm={() => { setConfirm(false); upload.run(); }}>
        <p>Every exchange in the current version is replaced by the file’s rows. The current version stays saved and can be compared or restored; a new version is created only if every row validates.</p>
      </ConfirmDialog>
    </Dialog>
  );
}

const CATEGORY_OPTIONS = ["MATERIAL", "COMPONENT", "ELECTRICITY", "HEAT", "TRANSPORT", "WASTE"].map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase() }));
const STATUS_OPTIONS = ["SOURCED", "ASSUMPTION", "SYNTHETIC", "UNRESOLVED"].map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase() }));
const UNC_OPTIONS = ["LOGNORMAL_PEDIGREE", "TRIANGULAR", "UNIFORM", "NORMAL", "FIXED", "NOT_QUANTIFIED"].map((v) => ({ value: v, label: v.replace(/_/g, " ").toLowerCase() }));
const SCORE_OPTIONS = ["1", "2", "3", "4", "5"].map((v) => ({ value: v, label: v }));

function csvEscape(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function ManualEntryPanel({ onDone }: { onDone: () => void }) {
  const wb = useWorkbench();
  const toast = useToast();
  const schema = useQuery("importschema", (sig) => api.importSchema(sig));
  const factors = useQuery("factors", (sig) => api.factors(sig));
  const sources = useQuery("sources", (sig) => api.sources(sig));
  const [v, setV] = useState<Record<string, string>>({
    exchange_id: "", process_id: "PROC-PACK", process_name: "Pack components", stage: "", flow_name: "", flow_category: "MATERIAL", scope_level: "PACK",
    component_group: "pack", material_key: "", quantity_value: "", quantity_unit: "kg", factor_id: "", geography: "IN", data_geography: "",
    reference_year: "2026", source_ids: "", provenance_class: "", data_status: "SOURCED", adaptation_method: "", adaptation_references: "",
    global_proxy_reason: "", future_data_target: "", pedigree_reliability: "", pedigree_completeness: "", pedigree_temporal: "",
    pedigree_geographical: "", pedigree_technological: "", uncertainty_kind: "LOGNORMAL_PEDIGREE", uncertainty_low: "", uncertainty_mode: "",
    uncertainty_high: "", uncertainty_justification: "", limitations: "", notes: "",
  });
  const set = (k: string) => (val: string) => setV((cur) => ({ ...cur, [k]: val }));
  const header = schema.data?.template_csv.split(/\r?\n/)[0] ?? "";
  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(v.exchange_id)) e.exchange_id = "Use 1–40 letters, digits, - or _";
    if (!v.stage) e.stage = "Choose a stage";
    if (!v.flow_name.trim()) e.flow_name = "Describe the flow";
    if (v.quantity_value === "" || Number.isNaN(Number(v.quantity_value))) e.quantity_value = "Enter a number";
    else if (Number(v.quantity_value) < 0) e.quantity_value = "Quantities cannot be negative";
    if (!v.quantity_unit.trim()) e.quantity_unit = "Enter a unit";
    if (!v.provenance_class) e.provenance_class = "Choose a class: none is assigned by default";
    if (v.provenance_class === "INDIAN_ADAPTED" && (!v.adaptation_method.trim() || !v.adaptation_references.trim())) e.adaptation_method = "Indian Adapted needs an adaptation method and references";
    if (v.provenance_class === "GLOBAL_PROXY" && !v.global_proxy_reason.trim()) e.global_proxy_reason = "Say why no Indian value is available";
    if (v.provenance_class === "GLOBAL_PROXY" && !v.future_data_target.trim()) e.future_data_target = "Name the Indian evidence that would replace this proxy";
    if (!v.source_ids.trim() && v.data_status !== "UNRESOLVED") e.source_ids = "Link at least one source, or mark the exchange unresolved";
    const scored = ["reliability", "completeness", "temporal", "geographical", "technological"].every((k) => v[`pedigree_${k}`]);
    if (v.uncertainty_kind === "LOGNORMAL_PEDIGREE" && !scored) e.pedigree_reliability = "Score all five pedigree indicators, or choose “not quantified”";
    if ((v.uncertainty_kind === "TRIANGULAR" || v.uncertainty_kind === "UNIFORM") && (v.uncertainty_low === "" || v.uncertainty_high === "" || (v.uncertainty_kind === "TRIANGULAR" && v.uncertainty_mode === ""))) e.uncertainty_kind = "Enter the range values";
    if (v.uncertainty_kind !== "LOGNORMAL_PEDIGREE" && v.uncertainty_kind !== "FIXED" && !v.uncertainty_justification.trim()) e.uncertainty_justification = "Explain the evidence for this range, or why it is not quantified";
    return e;
  }, [v]);
  const valid = Object.keys(errors).length === 0;
  const submit = useMutation(async () => {
    const cols = header.split(",");
    const row = cols.map((c) => csvEscape((v[c] ?? "").trim())).join(",");
    const blob = new Blob([`${header}\r\n${row}\r\n`], { type: "text/csv" });
    const res = await api.ingest(wb.studyId!, blob, "manual-entry.csv", "append", wb.versionId ?? undefined);
    wb.refreshStudy();
    toast(res.status === "SUCCEEDED" ? `Added ${v.exchange_id}; version ${res.promoted_version_id} created` : "Not added: fix the listed errors", res.status === "SUCCEEDED" ? "ok" : "fail");
    if (res.status === "SUCCEEDED") onDone();
    return res;
  });
  const [touched, setTouched] = useState(false);
  const err = (k: string) => (touched ? errors[k] ?? null : null);
  const srcOptions = (sources.data?.sources ?? []).map((x) => ({ value: x.source_id, label: `${x.source_id}: ${x.title.slice(0, 60)}` }));

  return (
    <div className={s.dialogForm} data-testid="manual-entry">
      <form onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); setTouched(true); if (valid) submit.run(); }} noValidate>
        <div className={s.formGrid}>
          <Field label="Exchange ID" error={err("exchange_id")}>{(id, d) => <TextInput id={id} describedBy={d} value={v.exchange_id} onChange={set("exchange_id")} invalid={!!err("exchange_id")} testId="me-id" />}</Field>
          <Field label="Flow name" error={err("flow_name")}>{(id, d) => <TextInput id={id} describedBy={d} value={v.flow_name} onChange={set("flow_name")} invalid={!!err("flow_name")} testId="me-flow" />}</Field>
          <Field label="Stage" error={err("stage")}>{(id, d) => <Select id={id} describedBy={d} value={v.stage} onChange={set("stage")} options={STAGE_OPTIONS} placeholder="Choose a stage" invalid={!!err("stage")} testId="me-stage" />}</Field>
          <Field label="Flow category">{(id) => <Select id={id} value={v.flow_category} onChange={set("flow_category")} options={CATEGORY_OPTIONS} />}</Field>
          <Field label="Scope level">{(id) => <Select id={id} value={v.scope_level} onChange={set("scope_level")} options={SCOPE_OPTIONS} />}</Field>
          <Field label="Process ID">{(id) => <TextInput id={id} value={v.process_id} onChange={set("process_id")} />}</Field>
          <Field label="Process name">{(id) => <TextInput id={id} value={v.process_name} onChange={set("process_name")} />}</Field>
          <Field label="Component group">{(id) => <TextInput id={id} value={v.component_group} onChange={set("component_group")} />}</Field>
          <Field label="Material key" hint="Optional, e.g. copper">{(id, d) => <TextInput id={id} describedBy={d} value={v.material_key} onChange={set("material_key")} />}</Field>
          <Field label="Quantity per functional unit" error={err("quantity_value")} hint="Enter the source value; the original is kept beside the converted one">{(id, d) => <TextInput id={id} describedBy={d} type="number" step="any" value={v.quantity_value} onChange={set("quantity_value")} invalid={!!err("quantity_value")} testId="me-qty" />}</Field>
          <Field label="Unit" error={err("quantity_unit")} hint="e.g. kg, g, kWh, tkm">{(id, d) => <TextInput id={id} describedBy={d} value={v.quantity_unit} onChange={set("quantity_unit")} invalid={!!err("quantity_unit")} testId="me-unit" />}</Field>
          <Field label="Emission factor">{(id) => <Select id={id} value={v.factor_id} onChange={set("factor_id")} placeholder="No factor yet (exchange stays unresolved)" options={(factors.data?.factors ?? []).map((f) => ({ value: f.factor_id, label: `${f.factor_id}: ${f.name}` }))} testId="me-factor" />}</Field>
          <Field label="Geography" hint="Where the process happens, e.g. IN, IN-TN, CN">{(id, d) => <TextInput id={id} describedBy={d} value={v.geography} onChange={set("geography")} />}</Field>
          <Field label="Data geography" hint="Where the data comes from, e.g. GLO">{(id, d) => <TextInput id={id} describedBy={d} value={v.data_geography} onChange={set("data_geography")} />}</Field>
          <Field label="Reference year">{(id) => <TextInput id={id} type="number" value={v.reference_year} onChange={set("reference_year")} />}</Field>
          <Field label="Sources" error={err("source_ids")} hint="Select one or more register entries">{(id, d) => (
            <select id={id} aria-describedby={d} multiple size={4} style={{ width: "100%", fontSize: 12, border: "1px solid var(--rule-strong)", borderRadius: 3, background: "var(--sheet)", color: "var(--ink)" }}
              value={v.source_ids ? v.source_ids.split(";") : []} data-testid="me-sources"
              onChange={(e: { target: HTMLSelectElement }) => set("source_ids")(Array.from(e.target.selectedOptions).map((o) => o.value).join(";"))}>
              {srcOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          )}</Field>
          <Field label="Provenance class" error={err("provenance_class")} hint="Required; never defaulted">{(id, d) => <Select id={id} describedBy={d} value={v.provenance_class} onChange={set("provenance_class")} options={PROV_OPTIONS} placeholder="Choose a class" invalid={!!err("provenance_class")} testId="me-prov" />}</Field>
          <Field label="Data status">{(id) => <Select id={id} value={v.data_status} onChange={set("data_status")} options={STATUS_OPTIONS} />}</Field>
          {v.provenance_class === "INDIAN_ADAPTED" && <>
            <Field label="Adaptation method" error={err("adaptation_method")}>{(id, d) => <TextInput id={id} describedBy={d} value={v.adaptation_method} onChange={set("adaptation_method")} invalid={!!err("adaptation_method")} />}</Field>
            <Field label="Adaptation references" hint="Source IDs separated by ;">{(id, d) => <TextInput id={id} describedBy={d} value={v.adaptation_references} onChange={set("adaptation_references")} />}</Field>
          </>}
          {v.provenance_class === "GLOBAL_PROXY" && <>
            <Field label="Why no Indian value" error={err("global_proxy_reason")}>{(id, d) => <TextInput id={id} describedBy={d} value={v.global_proxy_reason} onChange={set("global_proxy_reason")} invalid={!!err("global_proxy_reason")} />}</Field>
            <Field label="Evidence that would replace it" error={err("future_data_target")}>{(id, d) => <TextInput id={id} describedBy={d} value={v.future_data_target} onChange={set("future_data_target")} invalid={!!err("future_data_target")} />}</Field>
          </>}
          {(["reliability", "completeness", "temporal", "geographical", "technological"] as const).map((k) => (
            <Field key={k} label={`Pedigree: ${k}`} hint="1 best to 5 worst" error={k === "reliability" ? err("pedigree_reliability") : null}>{(id, d) => <Select id={id} describedBy={d} value={v[`pedigree_${k}`]} onChange={set(`pedigree_${k}`)} options={SCORE_OPTIONS} placeholder="Not scored" testId={`me-ped-${k}`} />}</Field>
          ))}
          <Field label="Uncertainty" error={err("uncertainty_kind")}>{(id, d) => <Select id={id} describedBy={d} value={v.uncertainty_kind} onChange={set("uncertainty_kind")} options={UNC_OPTIONS} testId="me-unc" />}</Field>
          {(v.uncertainty_kind === "TRIANGULAR" || v.uncertainty_kind === "UNIFORM") && <>
            <Field label="Low">{(id) => <TextInput id={id} type="number" step="any" value={v.uncertainty_low} onChange={set("uncertainty_low")} />}</Field>
            {v.uncertainty_kind === "TRIANGULAR" && <Field label="Mode">{(id) => <TextInput id={id} type="number" step="any" value={v.uncertainty_mode} onChange={set("uncertainty_mode")} />}</Field>}
            <Field label="High">{(id) => <TextInput id={id} type="number" step="any" value={v.uncertainty_high} onChange={set("uncertainty_high")} />}</Field>
          </>}
          {v.uncertainty_kind !== "LOGNORMAL_PEDIGREE" && v.uncertainty_kind !== "FIXED" && (
            <div className={s.formWide}><Field label={v.uncertainty_kind === "NOT_QUANTIFIED" ? "Why the uncertainty is not quantified" : "Evidence for the range"} error={err("uncertainty_justification")}>{(id, d) => <TextInput id={id} describedBy={d} value={v.uncertainty_justification} onChange={set("uncertainty_justification")} testId="me-unc-just" />}</Field></div>
          )}
          <div className={s.formWide}><Field label="Limitations">{(id) => <TextArea id={id} value={v.limitations} onChange={set("limitations")} rows={2} />}</Field></div>
        </div>
        <div className={s.formActions} style={{ marginTop: 12 }}>
          <Button type="submit" pending={submit.pending} disabled={wb.readOnly} testId="me-submit" title={wb.readOnly ? "Read-only demo: editing is disabled" : undefined}>Validate and add exchange</Button>
          {touched && !valid && <span className="small" style={{ color: "var(--st-fail)" }}>{Object.keys(errors).length} field{Object.keys(errors).length > 1 ? "s need" : " needs"} attention.</span>}
        </div>
      </form>
      {submit.error && <div style={{ marginTop: 12 }}><ErrorState error={submit.error} compact /></div>}
      {submit.result && <div style={{ marginTop: 12 }}><ReportView res={submit.result} /></div>}
    </div>
  );
}
