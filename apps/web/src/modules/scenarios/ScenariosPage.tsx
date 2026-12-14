// Scenario builder: grouped controls, visible change list before saving, copy-on-write versions (features.md §7.4, P0.7–P0.8).
import { useEffect, useMemo, useState } from "react";
import { Button, ChartFrame, ConfirmDialog, Dumbbell, ErrorState, Field, KeyValue, Notice, PageHeader, Panel, Select, Skeleton, StatusLabel, TextArea, TextInput, Toggle, TrendLine, useToast } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { navigate } from "../../app/router";
import { api } from "../../services/api";
import { invalidate, useMutation, useQuery } from "../../services/query";
import { fmtNum, fmtPct, fmtSig, fmtSigned, humanise } from "../../lib/format";
import type { Comparison, ResolvedParameter, Scenario, ScenarioSettings, ScenarioTemplate, ScenariosResponse } from "../../services/types";
import { SETTING_LABELS, settingValue, SourceList, VALUE_LABELS } from "../common/domain";
import s from "./scenarios.module.css";

type Draft = Omit<Scenario, "scenario_id"> & { scenario_id?: string };

function groupOf(p: ResolvedParameter): "cell" | "chemistry" | "freight" | "recycled" | "advanced" | "electricity" {
  const id = p.param_id;
  if (p.origin === "ELECTRICITY_MODEL") return "electricity";
  if (/^(sea_|road_|container_|rail_)|distance|payload/.test(id)) return "freight";
  if (/^recycled_/.test(id)) return "recycled";
  if (/graphite|cam_|chem|nmc|lfp/.test(id)) return "chemistry";
  if (/energy/.test(id)) return "cell";
  return "advanced";
}

function slug(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 36) || "SCENARIO";
}

function diffDraft(base: Scenario, d: Draft, params: ResolvedParameter[]) {
  const out: { key: string; label: string; from: string; to: string }[] = [];
  for (const k of Object.keys(d.settings) as (keyof ScenarioSettings)[]) {
    const a = base.settings[k], b = d.settings[k];
    if ((a ?? null) !== (b ?? null)) out.push({ key: k, label: SETTING_LABELS[k] ?? k, from: settingValue(a), to: settingValue(b) });
  }
  const ids = new Set([...Object.keys(base.parameter_overrides), ...Object.keys(d.parameter_overrides)]);
  for (const id of ids) {
    const p = params.find((x) => x.param_id === id);
    const def = p?.baseline_value ?? p?.value;
    const a = base.parameter_overrides[id] ?? def, b = d.parameter_overrides[id] ?? def;
    if (a !== b) out.push({ key: `param:${id}`, label: p?.label ?? id, from: `${fmtSig(a ?? NaN, 5)} ${p?.unit ?? ""}`, to: `${fmtSig(b ?? NaN, 5)} ${p?.unit ?? ""}` });
  }
  for (const k of ["name", "kind", "confidence", "assumption_owner"] as const) {
    if (base[k] !== d[k]) out.push({ key: k, label: humanise(k), from: String(base[k]), to: String(d[k]) });
  }
  return out;
}

function ElectricityReferencePanel({ data }: { data: ScenariosResponse }) {
  const e = data.electricity;
  const series = [...e.historical_series].sort((a, b) => a.fy.localeCompare(b.fy));
  const editions = e.cea_editions;
  return (
    <Panel title="India electricity model" subtitle={`Model ${e.model_version}. ${e.loss_formula}`} testId="electricity-reference">
      <div style={{ display: "grid", gap: 16 }}>
        <table className={s.cea}>
          <caption className="sr-only">CEA grid emission factor editions</caption>
          <thead><tr><th scope="col">Edition</th><th scope="col">Role</th><th scope="col">Financial year</th><th scope="col">Generation-side factor</th><th scope="col">Source</th><th scope="col">Selectable</th></tr></thead>
          <tbody>
            {editions.map((x) => (
              <tr key={x.edition_id} className={x.selectable ? undefined : s.blocked}>
                <td>{x.label}</td><td>{humanise(x.role)}</td><td>{x.fy}</td>
                <td>{x.value === null ? "—" : `${x.value} ${x.unit}`}</td>
                <td>{x.source_id ? <SourceList ids={[x.source_id]} /> : "User input"}</td>
                <td>{x.selectable ? <StatusLabel status="PASS" label="Yes" /> : <span title={x.note}><StatusLabel status="FAIL" label="Blocked" /></span>}{!x.selectable && x.note && <div className="small">{x.note}</div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ChartFrame title="CEA all-India grid factor by financial year" context={{ unit: "tCO₂/MWh, generation side (equals kgCO₂/kWh)", method: "CEA CO₂ Baseline Database, restated series" }}
          description={`CEA factor from ${series[0]?.fy} (${series[0]?.value}) to ${series[series.length - 1]?.fy} (${series[series.length - 1]?.value})`}
          table={{ columns: [{ key: "fy", header: "FY" }, { key: "value", header: "Factor", unit: "tCO₂/MWh", align: "right" }, { key: "edition", header: "Edition" }, { key: "source_id", header: "Source" }], rows: series, rowKey: (x) => x.fy }}>
          <TrendLine points={series.map((p, i) => ({ x: p.fy, y: p.value, highlight: i === series.length - 1, label: i === series.length - 1 ? `${p.value} (v22.0 base)` : undefined }))} axisTitle="tCO₂/MWh" testId="cea-trend" />
        </ChartFrame>
        <KeyValue items={[
          ["T&D options", <ul key="td" style={{ margin: 0, paddingLeft: 18 }}>{e.td_loss_options.map((t) => <li key={t.option_id}>{t.label}{t.note ? `: ${t.note}` : ""}</li>)}</ul>],
          ["Grid CH₄ and N₂O", `${e.non_co2.method} (${humanise(e.non_co2.provenance_class)})`],
          ["Upstream fuel chain", `${e.upstream.method} Uplift ${fmtPct(e.upstream.uplift_fraction, 2)}. ${e.upstream.double_counting_rule}`],
          ["Sources", <SourceList key="src" ids={[...new Set([...e.non_co2.source_ids, ...e.upstream.source_ids, ...e.td_loss_options.flatMap((t) => t.source_ids)])]} />],
        ]} />
      </div>
    </Panel>
  );
}

function ParamControl({ p, value, onChange }: { p: ResolvedParameter; value: number | undefined; onChange: (v: number | undefined) => void }) {
  const base = p.baseline_value ?? p.value;
  const [text, setText] = useState(value === undefined ? "" : String(value));
  useEffect(() => { setText(value === undefined ? "" : String(value)); }, [value]);
  const n = Number(text);
  const err = text === "" ? null : Number.isNaN(n) ? "Enter a number" : p.min_value != null && n < p.min_value ? `Minimum ${p.min_value}` : p.max_value != null && n > p.max_value ? `Maximum ${p.max_value}` : null;
  const locked = p.overridable === false;
  return (
    <div className={`${s.param} ${value !== undefined ? s.paramOn : ""}`} data-param={p.param_id}>
      <div className={s.paramHead}>
        <span className={s.paramLabel}>{p.label}</span>
        <span className={s.paramBase}>study value {fmtSig(base, 5)} {p.unit}</span>
      </div>
      <div className={s.paramRow}>
        <TextInput type="number" step="any" value={text} placeholder={`${fmtSig(base, 5)} (no override)`} ariaLabel={`Override for ${p.label} in ${p.unit}`} disabled={locked}
          invalid={!!err} onChange={(t) => { setText(t); const x = Number(t); if (t === "") onChange(undefined); else if (!Number.isNaN(x)) onChange(x); }} />
        <span className="small muted">{p.unit}</span>
        {value !== undefined && <Button variant="quiet" size="sm" onClick={() => onChange(undefined)}>Reset</Button>}
      </div>
      {err && <span className="small" style={{ color: "var(--st-fail)" }}>{err}</span>}
      {locked && <span className="small muted">Fixed by the product definition; not scenario-overridable.</span>}
      {/(distance|_km)/.test(p.param_id) && <span className="small muted">Assumed distance, not a measured route.</span>}
    </div>
  );
}

export function ScenariosPage() {
  const wb = useWorkbench();
  const toast = useToast();
  const st = wb.study.data;
  const sq = useQuery(wb.studyId && wb.versionId ? `scenarios:${wb.studyId}:${wb.versionId}` : null, (sig) => api.scenarios(wb.studyId!, wb.versionId!, sig));
  const allTemplates = useQuery("templates", (sig) => api.templates(sig));
  const sources = useQuery("sources", (sig) => api.sources(sig));
  const [baseId, setBaseId] = useState<string | null>(null);
  const activeBase = baseId ?? wb.scenarioId ?? st?.baseline_scenario_id ?? null;
  const base = sq.data?.scenarios.find((x) => x.scenario_id === activeBase);
  const resolved = useQuery(base && wb.studyId ? `resolved:${wb.studyId}:${wb.versionId}:${base.scenario_id}` : null, (sig) => api.resolvedScenario(wb.studyId!, base!.scenario_id, wb.versionId ?? undefined, sig));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmUpdate, setConfirmUpdate] = useState(false);
  const [lastCompare, setLastCompare] = useState<Comparison | null>(null);

  useEffect(() => {
    if (base) setDraft({ ...JSON.parse(JSON.stringify(base)), name: base.name });
  }, [base?.scenario_id, wb.versionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const params = resolved.data?.parameters ?? [];
  const changes = useMemo(() => (base && draft ? diffDraft(base, draft, params) : []), [base, draft, params]);
  const ed = sq.data?.electricity;
  // The first edit renames the draft so "Save as new" never collides with the starting scenario's name.
  const renamed = (d: Draft): Draft => (base && d.name === base.name ? { ...d, name: `${base.name}, edited` } : d);
  const setS = <K extends keyof ScenarioSettings>(k: K, v: ScenarioSettings[K]) => setDraft((d) => (d ? renamed({ ...d, settings: { ...d.settings, [k]: v } }) : d));
  // Cell origin and material sourcing move together: India-made materials only make sense for cells made in India.
  const setOrigin = (v: ScenarioSettings["cell_origin"]) => setDraft((d) => (d ? renamed({ ...d, settings: { ...d.settings, cell_origin: v, ...(v === "IMPORTED_CHINA" ? { material_sourcing: "IMPORTED" as const } : {}) } }) : d));
  const setSourcing = (v: ScenarioSettings["material_sourcing"]) => setDraft((d) => (d ? renamed({ ...d, settings: { ...d.settings, material_sourcing: v, ...(v === "INDIA_LOCALISED" ? { cell_origin: "DOMESTIC_INDIA" as const } : {}) } }) : d));
  const setP = (id: string, v: number | undefined) => setDraft((d) => {
    if (!d) return d;
    const o = { ...d.parameter_overrides };
    if (v === undefined) delete o[id]; else o[id] = v;
    return renamed({ ...d, parameter_overrides: o });
  });

  const lowCarbonErr = draft?.settings.cea_edition === "USER_LOW_CARBON_SITE"
    ? (!(draft.settings.user_low_carbon_factor! >= 0) ? "Enter the site factor in kgCO₂e/kWh" : (draft.settings.user_low_carbon_justification ?? "").trim().length < 10 ? "Justify the factor with evidence (at least 10 characters)" : null)
    : null;
  const nameTaken = !!draft && !!sq.data?.scenarios.some((x) => x.name.trim().toLowerCase() === draft.name.trim().toLowerCase() && x.scenario_id !== base?.scenario_id);
  const canSave = !!draft && !!base && changes.length > 0 && !lowCarbonErr && draft.name.trim().length >= 3 && !wb.readOnly;

  const save = useMutation(async (mode: "new" | "update") => {
    if (!draft || !base || !st) throw new Error("Nothing to save");
    const existing = new Set(sq.data!.scenarios.map((x) => x.scenario_id));
    let id = mode === "update" ? base.scenario_id : `SC-${slug(draft.name)}`;
    if (mode === "new") { let i = 2; const root = id; while (existing.has(id)) id = `${root}-${i++}`; }
    const scenario: Scenario = {
      scenario_id: id, name: draft.name.trim(), description: draft.description ?? "", kind: draft.kind === "BASELINE" ? "ALTERNATIVE" : draft.kind,
      settings: draft.settings, parameter_overrides: draft.parameter_overrides, assumption_owner: draft.assumption_owner || "Team HaritVahan",
      confidence: draft.confidence, source_ids: draft.source_ids, template_id: draft.template_id, notes: draft.notes,
    };
    if (mode === "update" && base.kind === "BASELINE") throw new Error("The baseline scenario cannot be edited; save the change as a new scenario.");
    const ops = mode === "update" ? [{ op: "remove_scenario", scenario_id: id }, { op: "add_scenario", scenario }] : [{ op: "add_scenario", scenario }];
    const nv = await api.newVersion(st.study_id, { base_version_id: st.current_version_id, ops, note: `${mode === "update" ? "Updated" : "Added"} scenario ${id}: ${changes.map((c) => c.label).join(", ")}` });
    const cmp = await api.compare(st.study_id, base.kind === "BASELINE" || mode === "new" ? base.scenario_id : st.baseline_scenario_id, id, nv.version_id);
    setLastCompare(cmp);
    wb.refreshStudy();
    invalidate(`scenarios:${st.study_id}`);
    toast(`Saved ${scenario.name} in version ${nv.version_no}; version ${nv.version_no - 1} is unchanged`);
    setBaseId(id);
    wb.selectScenario(id);
    return nv;
  });
  const saveTpl = useMutation(async (scid: string) => {
    const t = await api.saveTemplate(wb.studyId!, scid);
    invalidate("templates");
    toast(`Saved template “${t.name}”`);
    return t;
  });

  const applyTemplate = (t: ScenarioTemplate) => {
    if (!draft) return;
    setDraft({ ...draft, name: `${t.name} (from template)`, settings: { ...draft.settings, ...t.settings } as ScenarioSettings, parameter_overrides: { ...t.parameter_overrides }, template_id: t.template_id, confidence: (t.confidence as Draft["confidence"]) ?? draft.confidence });
    toast(`Applied “${t.name}” to the draft; nothing is saved yet`);
  };

  if (sq.error) return (<><PageHeader title="Scenarios" /><ErrorState error={sq.error} onRetry={sq.refetch} /></>);
  if (!st || !sq.data || !draft || !base) return (<><PageHeader title="Scenarios" description="Loading scenarios…" /><Skeleton lines={10} /></>);
  const groupParams = (g: string) => params.filter((p) => groupOf(p) === g);
  const psChem = st.product_system.chemistry;

  return (
    <>
      <PageHeader title="Scenarios" description="Change electricity, cell origin, chemistry, freight and recycled-content assumptions. Edits stay a draft until saved; saving creates a new study version and never overwrites the baseline." />
      <div className={s.layout}>
        <div style={{ display: "grid", gap: 16 }}>
          <Panel flush title={`Scenarios in v${st.version_no}`} subtitle="Select one to use as the starting point" testId="scenario-list">
            <ul className={s.list}>
              {sq.data.scenarios.map((x) => (
                <li key={x.scenario_id}>
                  <button type="button" className={`${s.item} ${x.scenario_id === base.scenario_id ? s.itemOn : ""}`} onClick={() => { setBaseId(x.scenario_id); setLastCompare(null); }} data-scenario={x.scenario_id}>
                    <span className={s.itemName}>{x.name}</span>
                    <span className={s.itemMeta}>
                      <span>{humanise(x.kind)}</span><span>confidence {x.confidence.toLowerCase()}</span><span>{x.assumption_owner}</span>
                      {x.scenario_id === wb.scenarioId && <span className={s.active}>Active in workbench</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Scenario templates" subtitle="Reusable combinations; applying one only changes the draft" testId="templates">
            {(allTemplates.data?.templates ?? sq.data.templates).map((t) => (
              <div key={t.template_id} className={s.tpl}>
                <span>{t.name}{t.origin === "USER" && <span className="muted small"> (saved by you)</span>}</span>
                <Button variant="quiet" size="sm" onClick={() => applyTemplate(t)}>Apply</Button>
              </div>
            ))}
          </Panel>
        </div>

        <div className={s.builder}>
          <div className={s.diff} data-testid="scenario-diff" aria-live="polite">
            <div className={s.groupHead}>
              <span className={s.groupTitle}>{changes.length ? `${changes.length} change${changes.length > 1 ? "s" : ""} from “${base.name}”` : `No changes from “${base.name}”`}</span>
              <span className={s.actions}>
                {base.scenario_id !== wb.scenarioId && <Button variant="secondary" size="sm" onClick={() => wb.selectScenario(base.scenario_id)}>Make active</Button>}
                <Button variant="secondary" size="sm" onClick={() => setDraft(JSON.parse(JSON.stringify(base)))} disabled={!changes.length}>Discard draft</Button>
                <Button size="sm" onClick={() => save.run("new")} pending={save.pending} disabled={!canSave || nameTaken} testId="save-new-scenario"
                  title={!changes.length ? "Change at least one assumption first" : nameTaken ? "Give the new scenario a different name" : lowCarbonErr ?? undefined}>Save as new scenario</Button>
                <Button variant="secondary" size="sm" onClick={() => setConfirmUpdate(true)} disabled={!canSave || base.kind === "BASELINE"}
                  title={base.kind === "BASELINE" ? "The baseline cannot be edited; save as a new scenario" : undefined}>Update this scenario</Button>
              </span>
            </div>
            {changes.length > 0 ? (
              <ul className={s.diffList}>{changes.map((c) => <li key={c.key}><span className={s.diffKey}>{c.label}</span><span>{c.from}<span className={s.arrow}>to</span><b>{c.to}</b></span></li>)}</ul>
            ) : <span className="small muted">Adjust a control below; every change is listed here before anything is saved or calculated.</span>}
            {nameTaken && <span className="small" style={{ color: "var(--st-fail)" }}>Another scenario already uses this name.</span>}
            {save.error && <ErrorState error={save.error} compact title="The scenario was not saved" />}
          </div>

          {lastCompare && lastCompare.deltas && (
            <Notice tone="info" testId="scenario-saved-delta">
              <b>Saved and calculated.</b> {lastCompare.b.scenario.name}: {fmtNum(lastCompare.deltas.total_b, 2)} kg CO₂e per FU, {fmtSigned(lastCompare.deltas.absolute, 2)} ({lastCompare.deltas.relative === null ? "—" : `${lastCompare.deltas.relative >= 0 ? "+" : "−"}${fmtPct(Math.abs(lastCompare.deltas.relative))}`}) against {lastCompare.a.scenario.name}.{" "}
              <button type="button" className="hv-link" onClick={() => navigate("results", { tab: "compare" })}>Open the comparison</button>
              <div className={s.savedChart}>
                <Dumbbell testId="scenario-saved-dumbbell" fromName={lastCompare.a.scenario.name} toName={lastCompare.b.scenario.name}
                  axisTitle="kg CO₂e per FU" format={(v) => fmtNum(v, 1)}
                  rows={[{ key: "total", label: "Core total", from: lastCompare.deltas.total_a, to: lastCompare.deltas.total_b, valueLabel: fmtSigned(lastCompare.deltas.absolute, 2),
                    ariaLabel: `Core total from ${fmtNum(lastCompare.deltas.total_a, 2)} to ${fmtNum(lastCompare.deltas.total_b, 2)} kg CO2e per FU` }]} />
              </div>
            </Notice>
          )}

          <section className={s.group} aria-labelledby="g-meta">
            <div className={s.groupHead}><h2 className={s.groupTitle} id="g-meta">Scenario record</h2><span className={s.groupNote}>Every scenario records its owner, confidence and evidence.</span></div>
            <div className={s.fields}>
              <Field label="Name">{(id) => <TextInput id={id} value={draft.name} onChange={(v) => setDraft({ ...draft, name: v })} testId="scenario-name" />}</Field>
              <Field label="Kind">{(id) => <Select id={id} value={draft.kind === "BASELINE" ? "ALTERNATIVE" : draft.kind} onChange={(v) => setDraft({ ...draft, kind: v as Draft["kind"] })} options={[{ value: "ALTERNATIVE", label: "Alternative" }, { value: "SENSITIVITY", label: "Sensitivity" }]} />}</Field>
              <Field label="Confidence">{(id) => <Select id={id} value={draft.confidence} onChange={(v) => setDraft({ ...draft, confidence: v as Draft["confidence"] })} options={["HIGH", "MEDIUM", "LOW"].map((x) => ({ value: x, label: humanise(x) }))} />}</Field>
              <Field label="Assumption owner">{(id) => <TextInput id={id} value={draft.assumption_owner} onChange={(v) => setDraft({ ...draft, assumption_owner: v })} />}</Field>
              <div className={s.wide}><Field label="Description">{(id) => <TextArea id={id} value={draft.description} onChange={(v) => setDraft({ ...draft, description: v })} rows={2} />}</Field></div>
              <div className={s.wide}><Field label="Evidence (sources)" hint="Select register entries that support this scenario">{(id, d) => (
                <select id={id} aria-describedby={d} multiple size={3} style={{ width: "100%", fontSize: 12, border: "1px solid var(--rule-strong)", borderRadius: 3, background: "var(--sheet)", color: "var(--ink)" }}
                  value={draft.source_ids} onChange={(e: { target: HTMLSelectElement }) => setDraft({ ...draft, source_ids: Array.from(e.target.selectedOptions).map((o) => o.value) })}>
                  {(sources.data?.sources ?? []).map((x) => <option key={x.source_id} value={x.source_id}>{x.source_id}: {x.title.slice(0, 70)}</option>)}
                </select>
              )}</Field></div>
            </div>
          </section>

          <section className={s.group} aria-labelledby="g-elec" data-testid="group-electricity">
            <div className={s.groupHead}><h2 className={s.groupTitle} id="g-elec">Electricity and CEA edition</h2><span className={s.groupNote}>Generation-side CEA factors are converted to delivered electricity with a sourced T&D loss; CH₄/N₂O and upstream are added without double counting.</span></div>
            <div className={s.fields}>
              <Field label="CEA edition">{(id) => <Select id={id} value={draft.settings.cea_edition} onChange={(v) => setS("cea_edition", v)} testId="cea-edition"
                options={(ed?.cea_editions ?? []).map((x) => ({ value: x.edition_id, label: `${x.label}${x.value !== null ? `, ${x.value} ${x.unit}` : ""}${x.selectable ? "" : " (blocked)"}`, disabled: !x.selectable }))} />}</Field>
              <Field label="Transmission and distribution losses">{(id) => <Select id={id} value={draft.settings.td_loss_option} onChange={(v) => setS("td_loss_option", v)} testId="td-option"
                options={(ed?.td_loss_options ?? []).map((x) => ({ value: x.option_id, label: x.label }))} />}</Field>
              <Toggle checked={draft.settings.include_non_co2} onChange={(v) => setS("include_non_co2", v)} label="Include grid CH₄ and N₂O" />
              <Toggle checked={draft.settings.include_upstream} onChange={(v) => setS("include_upstream", v)} label="Include upstream fuel chain" />
              {draft.settings.cea_edition === "USER_LOW_CARBON_SITE" && <>
                <Field label="Site factor (kgCO₂e/kWh)" error={lowCarbonErr && lowCarbonErr.startsWith("Enter") ? lowCarbonErr : null} hint="User assumption; labelled as such in every export">{(id, d) => (
                  <TextInput id={id} describedBy={d} type="number" step="any" value={draft.settings.user_low_carbon_factor === null ? "" : String(draft.settings.user_low_carbon_factor)}
                    onChange={(v) => setS("user_low_carbon_factor", v === "" ? null : Number(v))} testId="low-carbon-factor" />
                )}</Field>
                <div className={s.wide}><Field label="Evidence for the site factor" error={lowCarbonErr && !lowCarbonErr.startsWith("Enter") ? lowCarbonErr : null}>{(id, d) => (
                  <TextArea id={id} describedBy={d} value={draft.settings.user_low_carbon_justification ?? ""} onChange={(v) => setS("user_low_carbon_justification", v)} rows={2} placeholder="e.g. captive solar PPA covering 80% of load, contract reference" />
                )}</Field></div>
              </>}
            </div>
          </section>

          <section className={s.group} aria-labelledby="g-cell" data-testid="group-cell">
            <div className={s.groupHead}><h2 className={s.groupTitle} id="g-cell">Cell origin and manufacturing location</h2><span className={s.groupNote}>The pack is assembled in India in every scenario ({st.product_system.boundary.gate_description}), with Indian steel and stainless parts. These choices move cell manufacture and, optionally, the cathode material and aluminium to India.</span></div>
            <div className={s.radios} role="radiogroup" aria-label="Cell origin">
              {(["IMPORTED_CHINA", "DOMESTIC_INDIA"] as const).map((v) => (
                <label key={v} className={s.radio}>
                  <input type="radio" name="cell_origin" value={v} checked={draft.settings.cell_origin === v} onChange={() => setOrigin(v)} />
                  <span>{VALUE_LABELS[v]}</span>
                  <small>{v === "IMPORTED_CHINA" ? "Cells made on the China grid (MEE factor as published), shipped by sea to Chennai, then by road." : "Cells made in India on the selected CEA grid factor; no sea leg for cells."}</small>
                </label>
              ))}
            </div>
            <h3 className={s.subTitle} id="g-cell-materials">Cell materials</h3>
            <div className={s.radios} role="radiogroup" aria-labelledby="g-cell-materials" data-testid="material-sourcing">
              {(["IMPORTED", "INDIA_LOCALISED"] as const).map((v) => (
                <label key={v} className={s.radio}>
                  <input type="radio" name="material_sourcing" value={v} checked={(draft.settings.material_sourcing ?? "IMPORTED") === v} onChange={() => setSourcing(v)} />
                  <span>{VALUE_LABELS[v]}</span>
                  <small>{v === "IMPORTED"
                    ? "Cathode material, foils, can and the rest from global supply chains, with global datasets."
                    : "Indian LFP cathode material (India-specific study) and Indian primary aluminium (all eight CCTS smelters). Graphite, copper foil, electrolyte and separator stay imported. Selecting this also selects domestic cells."}</small>
                </label>
              ))}
            </div>
            <div className={s.fields}>{groupParams("cell").map((p) => <ParamControl key={p.param_id} p={p} value={draft.parameter_overrides[p.param_id]} onChange={(v) => setP(p.param_id, v)} />)}</div>
          </section>

          <section className={s.group} aria-labelledby="g-chem" data-testid="group-chemistry">
            <div className={s.groupHead}><h2 className={s.groupTitle} id="g-chem">Chemistry</h2><span className={s.groupNote}>This study models {psChem ?? "no cell chemistry"}. Chemistries are separate studies with their own inventories; compare them on the Results page, where non-comparable boundaries are blocked.</span></div>
            <div className={s.actions}>
              <StatusLabel status="INFO" label={`Chemistry: ${psChem ?? "not applicable"}`} />
              <Button variant="secondary" size="sm" onClick={() => navigate("results", { tab: "compare" })}>Compare with another chemistry</Button>
            </div>
            <div className={s.fields}>{groupParams("chemistry").map((p) => <ParamControl key={p.param_id} p={p} value={draft.parameter_overrides[p.param_id]} onChange={(v) => setP(p.param_id, v)} />)}</div>
          </section>

          <section className={s.group} aria-labelledby="g-freight" data-testid="group-freight">
            <div className={s.groupHead}><h2 className={s.groupTitle} id="g-freight">Freight mode and distance</h2><span className={s.groupNote}>Distances and loads are assumptions, not measured routes. Sea freight uses TEU-km factors; there is no automatic TEU-to-tonne conversion.</span></div>
            <div className={s.fields}>
              <Field label="Domestic freight mode" hint={draft.settings.domestic_leg_mode === "RAIL" ? "No traceable Indian rail factor yet: road legs become unresolved (excluded, not zero)" : "Indian heavy-duty road factor"}>{(id, d) => (
                <Select id={id} describedBy={d} value={draft.settings.domestic_leg_mode} onChange={(v) => setS("domestic_leg_mode", v as ScenarioSettings["domestic_leg_mode"])} options={[{ value: "ROAD", label: "Road" }, { value: "RAIL", label: "Rail" }]} />
              )}</Field>
            </div>
            <div className={s.fields}>{groupParams("freight").map((p) => <ParamControl key={p.param_id} p={p} value={draft.parameter_overrides[p.param_id]} onChange={(v) => setP(p.param_id, v)} />)}</div>
          </section>

          <section className={s.group} aria-labelledby="g-rec" data-testid="group-recycled">
            <div className={s.groupHead}><h2 className={s.groupTitle} id="g-rec">Recycled content and end-of-life extension</h2><span className={s.groupNote}>Recycled content changes the inventory. End of life is reported as a separate extension and never alters the cradle-to-gate total.</span></div>
            <div className={s.fields}>
              {groupParams("recycled").map((p) => <ParamControl key={p.param_id} p={p} value={draft.parameter_overrides[p.param_id]} onChange={(v) => setP(p.param_id, v)} />)}
            </div>
            <div className={s.fields}>
              <Toggle checked={draft.settings.eol_enabled} onChange={(v) => setS("eol_enabled", v)} label="Report the end-of-life extension" testId="eol-toggle" />
              <Field label="Recovery target (BWMR)">{(id) => <Select id={id} value={draft.settings.eol_recovery_option} onChange={(v) => setS("eol_recovery_option", v)} disabled={!draft.settings.eol_enabled}
                options={(sq.data!.eol.recovery_options ?? []).map((x) => ({ value: x.option_id, label: x.label }))} />}</Field>
            </div>
          </section>

          {groupParams("advanced").length > 0 && (
            <section className={s.group} aria-labelledby="g-adv">
              <div className={s.groupHead}><h2 className={s.groupTitle} id="g-adv">Product definition (advanced)</h2><span className={s.groupNote}>Structural parameters; overriding them is a sensitivity test, not a design change.</span></div>
              <div className={s.fields}>{groupParams("advanced").map((p) => <ParamControl key={p.param_id} p={p} value={draft.parameter_overrides[p.param_id]} onChange={(v) => setP(p.param_id, v)} />)}</div>
            </section>
          )}

          <div className={s.actions}>
            <Button variant="secondary" onClick={() => saveTpl.run(base.scenario_id)} pending={saveTpl.pending} disabled={wb.readOnly}>Save “{base.name}” as a template</Button>
            {saveTpl.error && <ErrorState error={saveTpl.error} compact />}
          </div>

          <ElectricityReferencePanel data={sq.data} />
        </div>
      </div>
      <ConfirmDialog open={confirmUpdate} title={`Update “${base.name}”?`} confirmLabel="Update scenario" pending={save.pending}
        onCancel={() => setConfirmUpdate(false)} onConfirm={() => { setConfirmUpdate(false); save.run("update"); }}>
        <p>The {changes.length} listed change{changes.length > 1 ? "s" : ""} will be saved in a new study version. Version {st.version_no} and its saved results stay unchanged and can still be compared.</p>
      </ConfirmDialog>
    </>
  );
}
