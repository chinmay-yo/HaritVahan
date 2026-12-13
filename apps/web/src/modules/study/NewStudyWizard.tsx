// Guided study creation (ADR-0013): what to assess, name and context, starting data, scenarios to compare, review.
// An uploaded inventory is checked with the side-effect-free validation endpoint before anything is created.
import { useEffect, useMemo, useState } from "react";
import { Button, Dialog, Dropzone, ErrorState, Field, Icon, Notice, Stepper, TextArea, TextInput, useToast } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { api } from "../../services/api";
import { invalidate, useQuery } from "../../services/query";
import type { InventoryValidation, ScenarioTemplate } from "../../services/types";
import { ValidationView } from "../common/ImportCheck";
import s from "./wizard.module.css";

type Base = "PS-LFP-E2W3W-PACK" | "PS-NMC811-E2W3W-PACK" | "PS-E2W-POWERTRAIN-SYNTH";
type DataMode = "curated" | "replace" | "append";

export const BASES: { value: Base; title: string; short: string; body: string; fu: string; kind: "pack" | "powertrain"; synthetic?: boolean }[] = [
  { value: "PS-LFP-E2W3W-PACK", title: "LFP battery pack", short: "LFP pack", kind: "pack",
    body: "e-2W/3W pack assembled in Tamil Nadu, cells imported or made in India. The fully sourced case study.", fu: "per 1 kWh of pack energy" },
  { value: "PS-NMC811-E2W3W-PACK", title: "NMC811 battery pack", short: "NMC811 pack", kind: "pack",
    body: "Same pack structure with an NMC811 cell composition, for comparing chemistries.", fu: "per 1 kWh of pack energy" },
  { value: "PS-E2W-POWERTRAIN-SYNTH", title: "e-2W powertrain", short: "Powertrain", kind: "powertrain", synthetic: true,
    body: "Motor, controller, charger and DC-DC converter. Synthetic placeholders to exercise the schema; not a result.", fu: "per powertrain, plus per kg" },
];

const LEVERS: { key: string; label: string; icon: string; ids: string[] }[] = [
  { key: "origin", label: "Cell origin", icon: "hub", ids: ["TPL-DOMESTIC-CELLS", "TPL-LOW-CARBON-SITE"] },
  { key: "grid", label: "Electricity", icon: "energy", ids: ["TPL-CEA-V21", "TPL-CEA-V20", "TPL-HV-PLANT", "TPL-GENERATION-ONLY"] },
  { key: "materials", label: "Materials", icon: "material", ids: ["TPL-NATURAL-GRAPHITE", "TPL-RECYCLED-CONTENT-2031"] },
  { key: "freight", label: "Freight", icon: "road", ids: ["TPL-RAIL-DOMESTIC"] },
  { key: "eol", label: "End of life", icon: "layers", ids: ["TPL-EOL-BWMR-90"] },
];

const STEPS = [
  { key: "what", label: "What to assess" },
  { key: "name", label: "Name and context" },
  { key: "data", label: "Starting data" },
  { key: "scenarios", label: "Scenarios" },
  { key: "review", label: "Review" },
];

/** Small drawing of the chain each product system models. */
function ChainGlyph({ kind }: { kind: "pack" | "powertrain" }) {
  const nodes = kind === "pack" ? [[10, 14], [10, 34], [10, 54], [56, 34], [102, 34], [146, 34]] : [[10, 12], [10, 30], [10, 48], [10, 66], [74, 39], [146, 39]];
  const hubs = kind === "pack" ? [3, 4] : [4];
  const end = nodes.length - 1;
  const links = kind === "pack" ? [[0, 3], [1, 3], [2, 3], [3, 4], [4, 5]] : [[0, 4], [1, 4], [2, 4], [3, 4], [4, 5]];
  return (
    <svg className={s.glyph} viewBox="0 0 160 80" aria-hidden="true">
      {links.map(([a, b]) => {
        const [x1, y1] = nodes[a], [x2, y2] = nodes[b];
        return <path key={`${a}-${b}`} d={`M${x1 + 7},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2 - 7},${y2}`} className={s.glyphLink} />;
      })}
      {nodes.map(([x, y], i) => (
        <rect key={i} x={x - 7} y={y - 6} width={i === end ? 14 : 14} height="12" rx="3"
          className={i === end ? s.glyphGate : hubs.includes(i) ? s.glyphHub : s.glyphInput} />
      ))}
    </svg>
  );
}

export function NewStudyWizard({ onClose }: { onClose: () => void }) {
  const wb = useWorkbench();
  const toast = useToast();
  const tpl = useQuery("templates", (sig) => api.templates(sig));
  const schema = useQuery("importschema", (sig) => api.importSchema(sig));
  const [step, setStep] = useState(0);
  const [base, setBase] = useState<Base>("PS-LFP-E2W3W-PACK");
  const [title, setTitle] = useState("");
  const [titleEdited, setTitleEdited] = useState(false);
  const [desc, setDesc] = useState("");
  const [geo, setGeo] = useState("IN");
  const [year, setYear] = useState("2026");
  const [mode, setMode] = useState<DataMode>("curated");
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<{ pending: boolean; result: InventoryValidation | null; error: Error | null }>({ pending: false, result: null, error: null });
  const [tids, setTids] = useState<string[]>(["TPL-DOMESTIC-CELLS"]);
  const [run, setRun] = useState<{ phase: "idle" | "creating" | "importing" | "done" | "failed"; message?: string; error?: Error | null }>({ phase: "idle" });

  const baseDef = BASES.find((b) => b.value === base)!;
  useEffect(() => { if (!titleEdited) setTitle(`${baseDef.short} study`); }, [baseDef, titleEdited]);

  // Validate the chosen file as soon as it (or the mode/base) changes.
  useEffect(() => {
    if (mode === "curated" || !file) { setCheck({ pending: false, result: null, error: null }); return undefined; }
    let alive = true;
    setCheck({ pending: true, result: null, error: null });
    api.validateInventory(file, file.name, mode, base)
      .then((r) => { if (alive) setCheck({ pending: false, result: r, error: null }); })
      .catch((e: Error) => { if (alive) setCheck({ pending: false, result: null, error: e }); });
    return () => { alive = false; };
  }, [file, mode, base]);

  const titleErr = title.trim().length < 3 ? "Give the study a title of at least 3 characters" : null;
  const yearErr = !/^\d{4}$/.test(year) || Number(year) < 2000 || Number(year) > 2100 ? "Enter a year from 2000 to 2100" : null;
  const dataOk = mode === "curated" || (check.result?.status === "SUCCEEDED");
  const canNext = [true, !titleErr && !yearErr, dataOk, true, true][step];
  const templates: ScenarioTemplate[] = (tpl.data?.templates ?? []).filter((t) => t.origin !== "USER" && t.template_id !== "TPL-BASELINE");
  const grouped = useMemo(() => {
    const known = new Set(LEVERS.flatMap((l) => l.ids));
    const groups = LEVERS.map((l) => ({ ...l, items: l.ids.map((id) => templates.find((t) => t.template_id === id)).filter(Boolean) as ScenarioTemplate[] }));
    const other = templates.filter((t) => !known.has(t.template_id));
    if (other.length) groups.push({ key: "other", label: "Other", icon: "scenarios", ids: other.map((t) => t.template_id), items: other });
    return groups.filter((g) => g.items.length);
  }, [templates]);

  const create = async () => {
    setRun({ phase: "creating" });
    try {
      const st = await api.createStudy({ title: title.trim(), description: desc, base_product_system_id: base, geography: geo.trim() || "IN",
        reference_year: Number(year), template_ids: ["TPL-BASELINE", ...tids] });
      if (mode !== "curated" && file) {
        setRun({ phase: "importing" });
        const res = await api.ingest(st.study_id, file, file.name, mode, st.current_version_id);
        if (res.status !== "SUCCEEDED") {
          invalidate("studies");
          setRun({ phase: "failed", message: `The study was created, but the import ${res.status.toLowerCase()}: it keeps the curated inventory.` });
          wb.selectStudy(st.study_id, "inventory");
          return;
        }
      }
      invalidate("studies");
      setRun({ phase: "done" });
      toast(`Created “${st.title}”`);
      wb.selectStudy(st.study_id, "overview");
      onClose();
    } catch (e) {
      setRun({ phase: "failed", error: e as Error });
    }
  };

  const busy = run.phase === "creating" || run.phase === "importing";
  const footer = (
    <>
      <Button variant="quiet" onClick={step === 0 ? onClose : () => setStep(step - 1)} disabled={busy} testId="wizard-back">
        {step === 0 ? "Cancel" : <><Icon name="chevronLeft" size={14} />Back</>}
      </Button>
      <div className={s.footRight}>
        <span className="muted small">Step {step + 1} of {STEPS.length}</span>
        {step < STEPS.length - 1 ? (
          <Button onClick={() => setStep(step + 1)} disabled={!canNext} testId="wizard-next">Next<Icon name="chevronRight" size={14} /></Button>
        ) : (
          <Button onClick={create} pending={busy} disabled={wb.readOnly || !!titleErr || !!yearErr || !dataOk} testId="create-study">
            {run.phase === "importing" ? "Importing…" : run.phase === "creating" ? "Creating…" : "Create study"}
          </Button>
        )}
      </div>
    </>
  );

  return (
    <Dialog open onClose={onClose} title="New study" testId="wizard"
      description="Every later change creates a new immutable version, so nothing here is final."
      header={<Stepper steps={STEPS} current={step} onSelect={busy ? undefined : setStep} testId="wizard-steps" />}
      footer={footer}>
      {step === 0 && (
        <section aria-label="What to assess">
          <h3 className={s.q}>What do you want to assess?</h3>
          <div className={s.cards} role="radiogroup" aria-label="Product system">
            {BASES.map((b) => (
              <button key={b.value} type="button" role="radio" aria-checked={base === b.value} className={`${s.card} ${base === b.value ? s.cardOn : ""}`}
                onClick={() => setBase(b.value)} data-testid={`base-${b.value}`}>
                <ChainGlyph kind={b.kind} />
                <span className={s.cardTitle}>{b.title}{b.synthetic && <span className={s.synTag}>Synthetic</span>}</span>
                <span className={s.cardBody}>{b.body}</span>
                <span className={s.cardMeta}><Icon name="gate" size={13} />{b.fu}</span>
                <span className={s.check} aria-hidden="true"><Icon name="check" size={13} /></span>
              </button>
            ))}
          </div>
        </section>
      )}

      {step === 1 && (
        <section className={s.form} aria-label="Name and context">
          <div className={s.wide}>
            <Field label="Study title" error={titleErr}>{(id, d) => <TextInput id={id} describedBy={d} value={title} invalid={!!titleErr}
              onChange={(v) => { setTitle(v); setTitleEdited(true); }} testId="new-title" />}</Field>
          </div>
          <Field label="Geography" hint="ISO code of the study region, for example IN or IN-TN">{(id, d) => <TextInput id={id} describedBy={d} value={geo} onChange={setGeo} />}</Field>
          <Field label="Reference year" error={yearErr}>{(id, d) => <TextInput id={id} describedBy={d} type="number" value={year} onChange={setYear} invalid={!!yearErr} />}</Field>
          <div className={s.wide}><Field label="Description (optional)">{(id) => <TextArea id={id} value={desc} onChange={setDesc} rows={2} />}</Field></div>
          <div className={s.methodNote}><Icon name="validation" size={15} /><span>Impact method: <b>IPCC AR6 GWP100</b>, the method of engine v1. Results are cradle-to-gate, {baseDef.fu}.</span></div>
        </section>
      )}

      {step === 2 && (
        <section aria-label="Starting data" className={s.dataStep}>
          <h3 className={s.q}>Which inventory should the study start from?</h3>
          <div className={s.modes} role="radiogroup" aria-label="Starting data">
            {([["curated", "Curated inventory", "The sourced exchanges of the selected case study.", "provenance"],
              ["replace", "My file instead", "Replace the inventory with a CSV or JSON file.", "upload"],
              ["append", "Curated plus my file", "Add the exchanges in your file to the curated ones.", "plus"]] as [DataMode, string, string, string][]).map(([m, t, b, ic]) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} className={`${s.mode} ${mode === m ? s.cardOn : ""}`}
                onClick={() => setMode(m)} data-testid={`data-mode-${m}`}>
                <span className={s.modeIcon}><Icon name={ic} size={18} /></span>
                <span className={s.cardTitle}>{t}</span>
                <span className={s.cardBody}>{b}</span>
              </button>
            ))}
          </div>
          {mode !== "curated" && (
            <div className={s.upload}>
              <Dropzone accept=".csv,.json,text/csv,application/json" file={file} onFile={setFile} title="Drop your inventory file here"
                hint="CSV or JSON, up to 2 MiB. It is checked now and imported only when the study is created." testId="wizard-drop" inputTestId="wizard-file" />
              <div className={s.uploadAside}>
                {schema.data && <a className="hv-link" href={`data:text/csv;charset=utf-8,${encodeURIComponent(schema.data.template_csv)}`} download="haritvahan_inventory_template.csv">
                  Download the CSV template</a>}
                <span className="muted small">Every row needs a provenance class and sources; nothing defaults to Indian Primary.</span>
              </div>
              {check.pending && <p className="muted" aria-live="polite">Checking the file…</p>}
              {check.error && <ErrorState error={check.error} compact title="The file could not be checked" />}
              {check.result && <ValidationView v={check.result} />}
            </div>
          )}
          {mode === "curated" && (
            <Notice tone="info">The curated inventory carries a source and a provenance class for every exchange. You can import more data later from Inventory.</Notice>
          )}
        </section>
      )}

      {step === 3 && (
        <section aria-label="Scenarios to compare">
          <div className={s.scenHead}>
            <h3 className={s.q}>Which alternatives should the study compare?</h3>
            <span className="muted small">The baseline is always included. {tids.length} selected.</span>
          </div>
          {tpl.loading && <p className="muted">Loading scenario templates…</p>}
          <div className={s.levers}>
            {grouped.map((g) => (
              <fieldset key={g.key} className={s.lever}>
                <legend><Icon name={g.icon} size={14} />{g.label}</legend>
                {g.items.map((t) => {
                  const on = tids.includes(t.template_id);
                  return (
                    <label key={t.template_id} className={`${s.tplCard} ${on ? s.tplOn : ""}`}>
                      <input type="checkbox" checked={on} onChange={(e: { target: HTMLInputElement }) => setTids((cur) => (e.target.checked ? [...cur, t.template_id] : cur.filter((x) => x !== t.template_id)))} />
                      <span className={s.tplText}><b>{t.name}</b><span>{t.description}</span></span>
                    </label>
                  );
                })}
              </fieldset>
            ))}
          </div>
        </section>
      )}

      {step === 4 && (
        <section aria-label="Review" className={s.review}>
          <h3 className={s.q}>Ready to create</h3>
          <ul className={s.summary}>
            <li><Icon name={baseDef.kind === "pack" ? "material" : "component"} /><span><b>{baseDef.title}</b><span>{baseDef.fu}{baseDef.synthetic ? "; synthetic placeholders" : ""}</span></span>
              <Button variant="quiet" size="sm" onClick={() => setStep(0)} ariaLabel="Change what to assess">Change</Button></li>
            <li><Icon name="studies" /><span><b>{title.trim()}</b><span>{geo || "IN"}, reference year {year}</span></span>
              <Button variant="quiet" size="sm" onClick={() => setStep(1)} ariaLabel="Change the name and context">Change</Button></li>
            <li><Icon name={mode === "curated" ? "provenance" : "upload"} /><span><b>{mode === "curated" ? "Curated inventory" : mode === "replace" ? "Inventory from your file" : "Curated inventory plus your file"}</b>
              <span>{mode === "curated" ? "Sourced exchanges of the case study" : `${file?.name ?? ""}: ${check.result?.report.rows_valid ?? 0} valid rows`}</span></span>
              <Button variant="quiet" size="sm" onClick={() => setStep(2)} ariaLabel="Change the starting data">Change</Button></li>
            <li><Icon name="scenarios" /><span><b>{tids.length + 1} scenarios</b><span>Baseline{tids.length ? `, ${tids.length} alternative${tids.length > 1 ? "s" : ""}` : ""}</span></span>
              <Button variant="quiet" size="sm" onClick={() => setStep(3)} ariaLabel="Change the scenarios">Change</Button></li>
          </ul>
          {wb.readOnly && <Notice tone="info">This deployment is a read-only demo: creating studies is disabled.</Notice>}
          {run.phase === "failed" && (run.error ? <ErrorState error={run.error} compact title="The study was not created" /> : <Notice tone="warn">{run.message}</Notice>)}
        </section>
      )}
    </Dialog>
  );
}
