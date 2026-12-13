// Study workspace: open, duplicate, archive; edit metadata; version history, version diff and run comparison;
// reviewer notes and audit history (P0.1, P1 annotations). New studies are created in the wizard (ADR-0013).
import { useState } from "react";
import { Button, ConfirmDialog, DataTable, ErrorState, Field, Icon, KeyValue, Notice, PageHeader, Panel, Select, Skeleton, StatusLabel, Tabs, TextArea, TextInput, Toggle, useToast } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { setQuery } from "../../app/router";
import { api } from "../../services/api";
import { invalidate, useMutation, useQuery } from "../../services/query";
import { fmtDate, fmtNum, humanise, shortHash } from "../../lib/format";
import type { AuditEvent, StudySummary } from "../../services/types";
import { ComparisonView } from "../results/Compare";
import s from "./studies.module.css";

function auditDetail(raw: string): string {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    return Object.entries(o).map(([k, v]) => `${humanise(k)}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join("; ");
  } catch {
    return raw;
  }
}

function StudyDetailPanels() {
  const wb = useWorkbench();
  const toast = useToast();
  const st = wb.study.data;
  const [edit, setEdit] = useState<{ title: string; description: string; status: string } | null>(null);
  const [scope, setScope] = useState<{ fu: string; gate: string } | null>(null);
  const [va, setVa] = useState("");
  const [vb, setVb] = useState("");
  const [note, setNote] = useState("");
  const anns = useQuery(st ? `annotations:${st.study_id}` : null, (sig) => api.annotations(st!.study_id, sig));
  const audit = useQuery(st ? `audit:${st.study_id}` : null, (sig) => api.audit(st!.study_id, sig));
  const save = useMutation(async () => {
    const r = await api.updateStudy(st!.study_id, edit!);
    wb.refreshStudy();
    toast("Study details saved");
    setEdit(null);
    return r;
  });
  const saveScope = useMutation(async () => {
    const nv = await api.newVersion(st!.study_id, { base_version_id: st!.current_version_id, note: "Scope edited: functional-unit wording and gate description",
      ops: [{ op: "update_scope", changes: { functional_unit: { description: scope!.fu.trim() }, boundary: { gate_description: scope!.gate.trim() } } }] });
    wb.refreshStudy();
    toast(`Scope saved as version ${nv.version_no}`);
    setScope(null);
    return nv;
  });
  const diff = useMutation(() => api.versionDiff(st!.study_id, vb, va));
  const cmp = useMutation(async () => {
    const a = await api.calculate(st!.study_id, wb.scenarioId ?? undefined, va);
    const b = await api.calculate(st!.study_id, wb.scenarioId ?? undefined, vb);
    return api.compareRuns(a.run_id, b.run_id);
  });
  const addNote = useMutation(async () => {
    const a = await api.addAnnotation(st!.study_id, { body: note, target_type: "study" });
    setNote("");
    invalidate(`annotations:${st!.study_id}`, `audit:${st!.study_id}`);
    return a;
  });
  const setAnn = useMutation(async (aid: string, status: "OPEN" | "RESOLVED") => {
    const a = await api.setAnnotation(aid, status);
    invalidate(`annotations:${st!.study_id}`, `audit:${st!.study_id}`);
    return a;
  });
  const q = wb.route.query.detail;
  const tab = q === "versions" || q === "notes" ? q : "details";
  if (wb.study.error) return <ErrorState error={wb.study.error} onRetry={wb.study.refetch} />;
  if (!st) return <Skeleton lines={8} />;
  const versions = [...st.versions].sort((a, b) => b.version_no - a.version_no);
  const vOpts = versions.map((v) => ({ value: v.version_id, label: `v${v.version_no}: ${v.note.slice(0, 60)}` }));
  const auditCols: Column<AuditEvent>[] = [
    { key: "at", header: "When", value: (x) => x.at, render: (x) => fmtDate(x.at) },
    { key: "action", header: "Action", value: (x) => humanise(x.action) },
    { key: "entity", header: "Entity", value: (x) => `${x.entity} ${x.entity_id}` },
    { key: "actor", header: "By" },
    { key: "detail", header: "Detail", value: (x) => auditDetail(x.detail), render: (x) => { const d = auditDetail(x.detail); return <span className="small">{d.length > 140 ? `${d.slice(0, 140)}…` : d}</span>; } },
  ];
  const openNotes = (anns.data?.annotations ?? []).filter((a) => a.status === "OPEN").length;
  return (
    <Panel title={st.title} subtitle={`${st.study_id}, version ${st.version_no}`} testId="study-panel"
      actions={tab === "details" && !edit && !scope && <>
        <Button variant="secondary" size="sm" onClick={() => setScope({ fu: st.product_system.functional_unit.description, gate: st.product_system.boundary.gate_description })} disabled={wb.readOnly} testId="edit-scope">Edit scope</Button>
        <Button variant="secondary" size="sm" onClick={() => setEdit({ title: st.title, description: st.description, status: st.status })} disabled={wb.readOnly}>Edit details</Button>
      </>}>
      <Tabs label="Study sections" idPrefix="study" active={tab} onChange={(k) => setQuery({ detail: k === "details" ? null : k })}
        tabs={[{ key: "details", label: "Details" }, { key: "versions", label: "Versions and runs", count: versions.length }, { key: "notes", label: "Notes and audit", count: openNotes || undefined }]} />
      <div className={s.tabPanel} role="tabpanel" id={`study-panel-${tab}`} aria-labelledby={`study-tab-${tab}`}>
        {tab === "details" && (
          <div data-testid="study-detail">
            {scope ? (
              <div className={s.stack} data-testid="scope-editor">
                <Field label="Functional unit wording" hint={`Fixed for comparability: ${st.product_system.functional_unit.quantity} ${st.product_system.functional_unit.unit}, basis ${humanise(st.product_system.functional_unit.basis).toLowerCase()}`}>{(id, d) => <TextInput id={id} describedBy={d} value={scope.fu} onChange={(v) => setScope({ ...scope, fu: v })} />}</Field>
                <Field label="Factory gate (boundary end point)" hint="Core boundary stays cradle-to-gate; use, maintenance and end of life stay outside">{(id, d) => <TextArea id={id} describedBy={d} value={scope.gate} onChange={(v) => setScope({ ...scope, gate: v })} rows={2} />}</Field>
                <Notice tone="info">Saving creates version {st.version_no + 1}. Version {st.version_no} and its results are kept.</Notice>
                <div className={s.buttons}>
                  <Button onClick={() => saveScope.run()} pending={saveScope.pending} disabled={scope.fu.trim().length < 5 || scope.gate.trim().length < 5 || (scope.fu === st.product_system.functional_unit.description && scope.gate === st.product_system.boundary.gate_description)}>Save scope as a new version</Button>
                  <Button variant="quiet" onClick={() => setScope(null)}>Cancel</Button>
                </div>
                {saveScope.error && <ErrorState error={saveScope.error} compact title="The scope was not saved" />}
              </div>
            ) : edit ? (
              <div className={s.stack}>
                <Field label="Title">{(id) => <TextInput id={id} value={edit.title} onChange={(v) => setEdit({ ...edit, title: v })} />}</Field>
                <Field label="Description">{(id) => <TextArea id={id} value={edit.description} onChange={(v) => setEdit({ ...edit, description: v })} rows={3} />}</Field>
                <Field label="Status">{(id) => <Select id={id} value={edit.status} onChange={(v) => setEdit({ ...edit, status: v })} options={["DRAFT", "IN_REVIEW", "FINAL"].map((x) => ({ value: x, label: humanise(x) }))} />}</Field>
                <div className={s.buttons}><Button onClick={() => save.run()} pending={save.pending} disabled={edit.title.trim().length < 3}>Save details</Button><Button variant="quiet" onClick={() => setEdit(null)}>Cancel</Button></div>
                {save.error && <ErrorState error={save.error} compact />}
              </div>
            ) : (
              <div className={s.detailGrid}>
                <KeyValue items={[
                  ["Status", <StatusLabel key="s" status={st.status} />], ["Product system", st.product_system.name],
                  ["Functional unit", st.product_system.functional_unit.description], ["Boundary", `${humanise(st.product_system.boundary.type)}; gate: ${st.product_system.boundary.gate_description}`],
                  ["Geography and year", `${st.geography}, ${st.reference_year}`], ["Method", st.method_id],
                ]} />
                <KeyValue items={[
                  ["Current version", `v${st.version_no} (${st.current_version_id})`],
                  ["Content hash", <code key="h" title={st.content_hash}>{shortHash(st.content_hash, 16)}</code>], ["Scenarios", String(st.n_scenarios)], ["Exchanges", String(st.n_exchanges)],
                  ["Description", st.description],
                ]} />
              </div>
            )}
          </div>
        )}
        {tab === "versions" && (
          <div className={s.stack}>
            <div className={s.two}>
              <section data-testid="versions" aria-labelledby="study-versions-h">
                <h3 id="study-versions-h" className={s.subhead}>Versions <span>copy-on-write; each change is a new immutable version</span></h3>
                <ol className={s.versions}>
                  {versions.map((v) => (
                    <li key={v.version_id} className={`${s.version} ${v.version_id === st.current_version_id ? s.versionCurrent : ""}`}>
                      <span className={s.vno}>v{v.version_no}</span>
                      <span>{v.note}<span className={s.vmeta}>{fmtDate(v.created_at)}, {v.created_by}, <code>{shortHash(v.content_hash, 10)}</code>{v.parent_version_id ? `, from ${v.parent_version_id}` : ""}</span></span>
                      {v.version_id === st.current_version_id ? <StatusLabel status="INFO" label="Current" /> : <span />}
                    </li>
                  ))}
                </ol>
              </section>
              <section data-testid="version-compare" aria-labelledby="study-compare-h">
                <h3 id="study-compare-h" className={s.subhead}>Compare two versions <span>results use the active scenario ({wb.calc.data?.result.scenario.name ?? wb.scenarioId})</span></h3>
                {versions.length < 2 ? <Notice tone="info">This study has one version. Save a scenario or import exchanges to create another, then compare here.</Notice> : (
                  <div className={s.stack}>
                    <div className={s.formGrid}>
                      <Field label="From version">{(id) => <Select id={id} value={va} onChange={setVa} options={vOpts} placeholder="Choose" />}</Field>
                      <Field label="To version">{(id) => <Select id={id} value={vb} onChange={setVb} options={vOpts} placeholder="Choose" />}</Field>
                    </div>
                    <div className={s.buttons}>
                      <Button size="sm" variant="secondary" onClick={() => diff.run()} pending={diff.pending} disabled={!va || !vb || va === vb}>Show what changed</Button>
                      <Button size="sm" onClick={() => cmp.run()} pending={cmp.pending} disabled={!va || !vb || va === vb}>Compare results</Button>
                    </div>
                    {diff.error && <ErrorState error={diff.error} compact />}
                    {diff.result && (
                      <ul className={s.diffList} data-testid="version-diff">
                        {diff.result.changes.length === 0 && <li>No differences.</li>}
                        {diff.result.changes.map((c, i) => <li key={i}><span className={s.diffKind}>{humanise(c.kind)}</span><span><b style={{ fontWeight: 500 }}>{c.id}</b> {c.label ?? ""}{c.fields ? ` (fields: ${c.fields.join(", ")})` : ""}{c.from !== undefined ? `: ${String(c.from)} to ${String(c.to)}` : ""}</span></li>)}
                      </ul>
                    )}
                    {cmp.error && <ErrorState error={cmp.error} compact />}
                  </div>
                )}
              </section>
            </div>
            {cmp.result && <ComparisonView cmp={cmp.result} />}
            <section data-testid="saved-runs" aria-labelledby="study-runs-h">
              <h3 id="study-runs-h" className={s.subhead}>Saved calculation runs <span>immutable snapshots with timestamp, engine version and input hash</span></h3>
              <DataTable rows={wb.runs.data?.runs} loading={wb.runs.loading} rowKey={(x) => x.run_id} caption="Saved runs" pageSize={8} dense exportName={`runs_${st.study_id}`}
                columns={[
                  { key: "run_id", header: "Run" },
                  { key: "kind", header: "Kind", value: (x) => (x.kind === "MONTE_CARLO" ? "Monte Carlo" : "Deterministic") },
                  { key: "scenario_id", header: "Scenario", value: (x) => st.scenarios.find((c) => c.scenario_id === x.scenario_id)?.name ?? x.scenario_id },
                  { key: "version_id", header: "Version", value: (x) => `v${st.versions.find((v) => v.version_id === x.version_id)?.version_no ?? "?"}` },
                  { key: "headline", header: "Result", unit: "total or MC median", align: "right", value: (x) => x.headline, render: (x) => (x.headline === null ? null : fmtNum(x.headline, 2)) },
                  { key: "input_hash", header: "Input hash", value: (x) => shortHash(x.input_hash, 10), render: (x) => <code title={x.input_hash}>{shortHash(x.input_hash, 10)}</code> },
                  { key: "engine_version", header: "Engine" },
                  { key: "created_at", header: "Saved", value: (x) => x.created_at, render: (x) => fmtDate(x.created_at) },
                ]} />
            </section>
          </div>
        )}
        {tab === "notes" && (
          <div className={s.two}>
            <section data-testid="study-notes" aria-labelledby="study-notes-h">
              <h3 id="study-notes-h" className={s.subhead}>Reviewer notes <span>comments and issue status; changes are written to the audit history</span></h3>
              <div className={s.stack}>
                <ul className={s.annList}>
                  {(anns.data?.annotations ?? []).map((a) => (
                    <li key={a.annotation_id} className={`${s.ann} ${a.status === "RESOLVED" ? s.annResolved : ""}`}>
                      <Icon name={a.status === "RESOLVED" ? "check" : "info"} size={15} className={s.annIcon} />
                      <span className={s.annBody}>{a.body}
                        <span className={s.annMeta}>
                          <StatusLabel status={a.status} /> {humanise(a.target_type)}{a.target_id ? ` ${a.target_id}` : ""}, {a.author}, {fmtDate(a.created_at)}
                          <Button variant="quiet" size="sm" onClick={() => setAnn.run(a.annotation_id, a.status === "OPEN" ? "RESOLVED" : "OPEN")} disabled={wb.readOnly}>{a.status === "OPEN" ? "Mark resolved" : "Reopen"}</Button>
                        </span>
                      </span>
                    </li>
                  ))}
                  {anns.data && anns.data.annotations.length === 0 && <li className="muted small">No notes yet. Add the first review comment below.</li>}
                </ul>
                <Field label="Add a study note">{(id) => <TextArea id={id} value={note} onChange={setNote} rows={2} placeholder="Review comment, open question or decision" testId="study-note" />}</Field>
                <div><Button size="sm" onClick={() => addNote.run()} pending={addNote.pending} disabled={!note.trim() || wb.readOnly}>Add note</Button></div>
                {addNote.error && <ErrorState error={addNote.error} compact />}
              </div>
            </section>
            <section data-testid="audit" aria-labelledby="study-audit-h">
              <h3 id="study-audit-h" className={s.subhead}>Audit history <span>append-only record of scope, scenario, import, export and note changes</span></h3>
              <DataTable columns={auditCols} rows={audit.data?.events ? [...audit.data.events].reverse() : undefined} loading={audit.loading} rowKey={(x) => String(x.event_id)} caption="Audit events" pageSize={10} dense />
            </section>
          </div>
        )}
      </div>
    </Panel>
  );
}

export function StudiesPage() {
  const wb = useWorkbench();
  const toast = useToast();
  const [showArchived, setShowArchived] = useState(false);
  const all = useQuery(showArchived ? "studies:all" : null, (sig) => api.studies(true, sig));
  const rows = showArchived ? all.data?.studies : wb.studies.data?.studies;
  const [archiveTarget, setArchiveTarget] = useState<StudySummary | null>(null);
  const dup = useMutation(async (st: StudySummary) => {
    const n = await api.duplicateStudy(st.study_id);
    invalidate("studies");
    toast(`Duplicated as “${n.title}”`);
    return n;
  });
  const arch = useMutation(async (st: StudySummary) => {
    const n = st.archived ? await api.unarchiveStudy(st.study_id) : await api.archiveStudy(st.study_id);
    invalidate("studies");
    toast(st.archived ? `Restored “${st.title}”` : `Archived “${st.title}”`);
    setArchiveTarget(null);
    return n;
  });
  const cols: Column<StudySummary>[] = [
    { key: "title", header: "Study", value: (x) => x.title, render: (x) => (
      <span className={s.title}>
        <span className={s.titleMain}>{x.title}{x.study_id === wb.studyId && <span className={s.working}>Working study</span>}</span>
        <span className={s.titleSub}>{x.description}</span>
        <span className={s.tags}>
          <span className={s.tag}>{humanise(x.product_system_type)}</span>
          {x.product_system.chemistry && <span className={s.tag}>{x.product_system.chemistry}</span>}
          <span className={s.tag}>{x.n_scenarios} scenario{x.n_scenarios === 1 ? "" : "s"}</span>
        </span>
      </span>
    ) },
    { key: "status", header: "Status", value: (x) => x.status, render: (x) => <span className={s.statusCell}><StatusLabel status={x.status} />{x.synthetic && <StatusLabel status="SYNTHETIC" />}{x.archived && <StatusLabel status="ARCHIVED" />}</span> },
    { key: "last_baseline_total", header: "Baseline result", unit: "kg CO₂e per FU", align: "right", value: (x) => x.last_baseline_total,
      render: (x) => (x.last_baseline_total === null ? null : <span className={s.result}>{fmtNum(x.last_baseline_total, 1)}</span>), nullHint: "Not calculated yet" },
    { key: "version_no", header: "Version", align: "right", value: (x) => x.version_no, render: (x) => `v${x.version_no}` },
    { key: "updated_at", header: "Updated", value: (x) => x.updated_at, render: (x) => fmtDate(x.updated_at) },
    { key: "actions", header: "Actions", sortable: false, render: (x) => (
      <span className={s.rowActions} onClick={(e: { stopPropagation(): void }) => e.stopPropagation()}>
        <Button size="sm" variant={x.study_id === wb.studyId ? "primary" : "secondary"} onClick={() => wb.selectStudy(x.study_id, "overview")} testId={`open-${x.study_id}`}>Open</Button>
        <Button size="sm" variant="quiet" onClick={() => dup.run(x)} disabled={wb.readOnly} testId={`dup-${x.study_id}`}>Duplicate</Button>
        <Button size="sm" variant="quiet" onClick={() => setArchiveTarget(x)} disabled={wb.readOnly}>{x.archived ? "Restore" : "Archive"}</Button>
      </span>
    ) },
  ];
  return (
    <>
      <PageHeader title="Studies" description="Each study keeps its product system, functional unit, boundary, geography, method, scenarios and inventory as immutable versions."
        actions={<Button onClick={() => setQuery({ new: "1" }, { replace: false })} disabled={wb.readOnly} testId="studies-new"><Icon name="plus" size={15} />New study</Button>} />
      <div className={s.stack}>
        {wb.readOnly && <Notice tone="info">This deployment is a read-only demo: creating, editing and archiving are disabled. Calculations, Monte Carlo and exports still work.</Notice>}
        <Panel flush title="All studies" testId="studies-table" actions={<Toggle checked={showArchived} onChange={setShowArchived} label="Show archived" />}>
          {(showArchived ? all.error : wb.studies.error) ? <div style={{ padding: 16 }}><ErrorState error={(showArchived ? all.error : wb.studies.error)!} /></div> : (
            <DataTable columns={cols} rows={rows} loading={!rows} rowKey={(x) => x.study_id} caption="Studies" search pageSize={20} selectedKey={wb.studyId}
              onRowClick={(x) => wb.selectStudy(x.study_id)} rowLabel={(x) => `${x.title}, select as the working study`} dense
              empty={<span>No studies. <button type="button" className="hv-link" onClick={() => setQuery({ new: "1" }, { replace: false })}>Create one</button></span>} />
          )}
        </Panel>
        {dup.error && <ErrorState error={dup.error} compact title="The study was not duplicated" />}
        <StudyDetailPanels />
      </div>
      <ConfirmDialog open={!!archiveTarget} title={archiveTarget?.archived ? `Restore “${archiveTarget?.title}”?` : `Archive “${archiveTarget?.title}”?`}
        confirmLabel={archiveTarget?.archived ? "Restore study" : "Archive study"} tone={archiveTarget?.archived ? "default" : "danger"} pending={arch.pending}
        onCancel={() => setArchiveTarget(null)} onConfirm={() => archiveTarget && arch.run(archiveTarget)}>
        <p>{archiveTarget?.archived ? "The study returns to the list." : "Archiving hides the study from lists. Its versions, runs and audit history are kept and it can be restored."}</p>
      </ConfirmDialog>
    </>
  );
}
