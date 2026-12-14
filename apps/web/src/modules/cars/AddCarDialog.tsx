// Add a car (ADR-0015): the car, its sources, its figures, then a check that shows where it lands before anything is
// saved. The API checks the card without storing it (POST /vehicles/check); adding it is an edit, refused in read-only
// demos. A card can also be dropped in as a .json file, and every card can be downloaded to share or reuse.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button, Dialog, Dropzone, ErrorState, Field, Icon, Notice, ProvenanceBadge, Segmented, Select, Skeleton, Stepper, TextInput, useToast } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { fmtNum, fmtPct } from "../../lib/format";
import { ApiError, api } from "../../services/api";
import { invalidate, useQuery } from "../../services/query";
import type { CardError, CardStep, CarRow, GridScenario, Powertrain, VehicleCardCheck, VehicleCardTemplate } from "../../services/types";
import {
  STEP_INDEX, addRealWorld, addSource, blankDraft, cardFileName, cardFromDraft, draftFromCard, fieldError, figureDef, figureKeys, parseCardFile,
  problems, rangeHint, rankText, removeSource, stepErrors, switchPowertrain, unitsFor,
} from "./carCard";
import type { Draft, DraftFigure, DraftSource } from "./carCard";
import { GRID_OPTIONS, PHASES, POWERTRAIN_ICON, kmText } from "./carsData";
import s from "./addCar.module.css";

const STEPS: { key: CardStep | "check"; label: string }[] = [
  { key: "car", label: "The car" },
  { key: "sources", label: "Sources" },
  { key: "figures", label: "Figures" },
  { key: "check", label: "Check and add" },
];

/** A check result remembers which card it was for, so stale results never show beside a changed card. */
type CheckResult = VehicleCardCheck & { cardJson: string };
type Check = { pending: boolean; result: CheckResult | null; error: Error | null };

export function AddCarDialog({ grid, lifetime, rows, onClose, onAdded }: {
  grid: GridScenario; lifetime: number; rows: CarRow[]; onClose: () => void; onAdded: (vehicleId: string) => void;
}) {
  const wb = useWorkbench();
  const toast = useToast();
  const tplQ = useQuery("cars:card-template", (sig) => api.vehicleCardTemplate(sig));
  const tpl = tplQ.data;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState<Record<number, boolean>>({});
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [check, setCheck] = useState<Check>({ pending: false, result: null, error: null });
  const [adding, setAdding] = useState<{ pending: boolean; error: Error | null }>({ pending: false, error: null });
  const focusNext = useRef<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => { if (tpl && !draft) setDraft(blankDraft(tpl, "BEV")); }, [tpl, draft]);

  const card = useMemo(() => (draft && tpl ? cardFromDraft(draft, tpl) : null), [draft, tpl]);
  const cardJson = useMemo(() => (card ? JSON.stringify(card) : ""), [card]);
  const errs = useMemo(() => (draft && tpl ? problems(draft, tpl) : []), [draft, tpl]);
  // The API's own errors stay visible beside their fields until the card changes.
  const serverErrors = check.result && !check.result.ok && check.result.cardJson === cardJson ? check.result.errors : [];

  // Check the card whenever the last step is shown or the card or settings change there.
  useEffect(() => {
    if (step !== 3 || !card) return undefined;
    const ctl = new AbortController();
    setCheck((c) => ({ ...c, pending: true, error: null }));
    api.checkVehicleCard(card, grid, lifetime, ctl.signal)
      .then((r) => setCheck({ pending: false, result: { ...r, cardJson }, error: null }))
      .catch((e: Error) => { if (e.name !== "AbortError") setCheck({ pending: false, result: null, error: e }); });
    return () => ctl.abort();
  }, [step, cardJson, grid, lifetime, attempt]);  // cardJson stands for the card

  // Move focus to the field a "Next" or "Go to" asked about, once its step is on screen.
  useEffect(() => {
    let f = focusNext.current;
    focusNext.current = null;
    // A sub-field such as figures.kerb_kg.low focuses its row.
    while (f) {
      const el = document.querySelector<HTMLElement>(`[data-field="${f}"] input, [data-field="${f}"] select, [data-field="${f}"] button`);
      if (el) { el.focus(); break; }
      f = f.includes(".") ? f.slice(0, f.lastIndexOf(".")) : null;
    }
  }, [step, shown]);

  if (tplQ.error) {
    return <Dialog open onClose={onClose} title="Add a car" testId="add-car-dialog"><ErrorState error={tplQ.error} title="The car card did not load" onRetry={tplQ.refetch} /></Dialog>;
  }
  if (!tpl || !draft || !card) {
    return <Dialog open onClose={onClose} title="Add a car" testId="add-car-dialog"><Skeleton lines={8} label="Loading the car card" /></Dialog>;
  }

  const update = (fn: (d: Draft) => Draft) => setDraft((d) => (d ? fn(d) : d));
  const err = (field: string, stepIdx: number) => (shown[stepIdx] ? fieldError(errs, field) : undefined) ?? fieldError(serverErrors, field);
  const goTo = (target: CardStep, field?: string) => {
    focusNext.current = field ?? null;
    setShown((x) => ({ ...x, [STEP_INDEX[target]]: true }));
    setStep(STEP_INDEX[target]);
  };
  const next = () => {
    const mine = stepErrors(errs, STEPS[step].key as CardStep);
    if (mine.length) {
      focusNext.current = mine[0].field;
      setShown((x) => ({ ...x, [step]: true }));
      return;
    }
    setStep(step + 1);
  };
  const onCardFile = async (f: File | null) => {
    setFile(f);
    setFileError(null);
    if (!f) return;
    const parsed = parseCardFile(await f.text(), tpl);
    if ("error" in parsed) { setFileError(parsed.error); return; }
    setDraft(draftFromCard(parsed.card, tpl));
    setShown({ 0: true, 1: true, 2: true });
    setStep(3);
  };
  const add = async () => {
    setAdding({ pending: true, error: null });
    try {
      const r = await api.addVehicle(card);
      invalidate("cars:", "sources");
      toast(`Added ${r.name}`);
      onAdded(r.vehicle_id);
    } catch (e) {
      const details = (e as ApiError).details as { errors?: CardError[]; warnings?: string[] } | undefined;
      if (details?.errors) setCheck({ pending: false, error: null, result: { ok: false, errors: details.errors, warnings: details.warnings ?? [], cardJson } });
      setAdding({ pending: false, error: details?.errors ? null : (e as Error) });
    }
  };

  const res = check.result && check.result.cardJson === cardJson ? check.result : null;
  const busy = adding.pending;
  const ptLabel = tpl.powertrains.find((p) => p.id === draft.powertrain)?.label ?? draft.powertrain;
  const footer = (
    <>
      <Button variant="quiet" onClick={step === 0 ? onClose : () => setStep(step - 1)} disabled={busy} testId="add-car-back">
        {step === 0 ? "Cancel" : <><Icon name="chevronLeft" size={14} />Back</>}
      </Button>
      <div className={s.footRight}>
        <span className="muted small">Step {step + 1} of {STEPS.length}</span>
        {step < 3 ? (
          <Button onClick={next} testId="add-car-next">Next<Icon name="chevronRight" size={14} /></Button>
        ) : (
          <Button onClick={add} pending={busy} disabled={wb.readOnly || !res?.ok || check.pending} testId="add-car-submit">{busy ? "Adding…" : "Add car"}</Button>
        )}
      </div>
    </>
  );

  return (
    <Dialog open onClose={onClose} title="Add a car" testId="add-car-dialog"
      description="It joins every view of the comparison. Nothing is saved until the last step."
      header={<Stepper steps={STEPS} current={step} onSelect={busy ? undefined : setStep} testId="add-car-steps" />}
      footer={footer}>
      {step === 0 && (
        <section aria-label="The car" className={s.stack}>
          <div className={s.head}><h3 className={s.q}>What kind of car is it?</h3></div>
          <div className={s.powertrains} role="radiogroup" aria-label="Powertrain">
            {tpl.powertrains.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={draft.powertrain === p.id} className={`${s.pt} ${draft.powertrain === p.id ? s.ptOn : ""}`}
                onClick={() => update((d) => switchPowertrain(d, tpl, p.id))} data-testid={`pt-${p.id}`}>
                <span className={s.ptIcon}><Icon name={POWERTRAIN_ICON[p.id]} size={18} /></span>
                <span className={s.ptLabel}>{p.label}</span>
              </button>
            ))}
          </div>
          <div className={s.form}>
            <div data-field="brand"><Field label="Brand" error={err("brand", 0)}>{(id, d) => <TextInput id={id} describedBy={d} value={draft.brand} invalid={!!err("brand", 0)}
              onChange={(v) => update((x) => ({ ...x, brand: v }))} placeholder="For example Tata" testId="car-brand" />}</Field></div>
            <div data-field="model"><Field label="Model" error={err("model", 0)}>{(id, d) => <TextInput id={id} describedBy={d} value={draft.model} invalid={!!err("model", 0)}
              onChange={(v) => update((x) => ({ ...x, model: v }))} placeholder="For example Punch EV" testId="car-model" />}</Field></div>
            <div data-field="variant"><Field label="Variant (optional)" hint="Add one to compare two versions of the same model" error={err("variant", 0)}>{(id, d) =>
              <TextInput id={id} describedBy={d} value={draft.variant} onChange={(v) => update((x) => ({ ...x, variant: v }))} placeholder="For example 35 kWh Long Range" testId="car-variant" />}</Field></div>
            <Field label="Segment (optional)">{(id, d) => <TextInput id={id} describedBy={d} value={draft.segment} onChange={(v) => update((x) => ({ ...x, segment: v }))}
              placeholder="For example Compact SUV" testId="car-segment" />}</Field>
          </div>
          <div className={s.import}>
            <Dropzone accept=".json,application/json" file={file} onFile={onCardFile} title="Have a car card? Drop it here"
              hint="A .json card fills in every step and goes straight to the check." testId="card-drop" inputTestId="card-file" />
            <div className={s.importAside}>
              <a className="hv-link" href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(tpl.blank_cards[draft.powertrain], null, 2))}`}
                download={`car-card-blank-${draft.powertrain.toLowerCase()}.json`} data-testid="blank-card">Download a blank card ({ptLabel.toLowerCase()})</a>
              <span className="muted small">Fill it in offline or share it with the team, then drop it here.</span>
            </div>
            {fileError && <Notice tone="fail" testId="card-file-error">{fileError}</Notice>}
          </div>
        </section>
      )}

      {step === 1 && <SourcesStep draft={draft} tpl={tpl} update={update} err={(f) => err(f, 1)} invalidShown={!!shown[1]} />}
      {step === 2 && <FiguresStep draft={draft} tpl={tpl} update={update} err={(f) => err(f, 2)} />}

      {step === 3 && (
        <section aria-label="Check and add" className={s.stack} aria-busy={check.pending}>
          {check.pending && !res && <Skeleton lines={7} label="Checking the car" />}
          {check.error && <ErrorState error={check.error} compact title="The car could not be checked" onRetry={() => setAttempt((n) => n + 1)} />}
          {res && !res.ok && <Problems errors={res.errors} onGo={goTo} />}
          {res?.ok && res.preview && (
            <Landing check={res} rows={rows} name={`${draft.brand} ${draft.model}`.trim()} variant={draft.variant} ptLabel={ptLabel} lifetime={lifetime} grid={grid} />
          )}
          {res && res.warnings.length > 0 && (
            <Notice tone="warn" testId="add-car-warnings"><ul className={s.warnings}>{res.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice>
          )}
          {res?.ok && <Summary draft={draft} res={res} ptLabel={ptLabel} goTo={goTo} />}
          {res?.ok && (
            <p className={s.note}>
              <a className="hv-link" href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(card, null, 2))}`} download={cardFileName(draft)}
                data-testid="download-draft-card">Download this car card</a> to keep it, share it, or add the car again later.
            </p>
          )}
          {wb.readOnly && <Notice tone="info">This deployment is a read-only demo: you can check a car, but adding it is disabled.</Notice>}
          {adding.error && <ErrorState error={adding.error} compact title="The car was not added" />}
        </section>
      )}
    </Dialog>
  );
}

// ------------------------------------------------------------------------------------------------------------ sources
function SourcesStep({ draft, tpl, update, err, invalidShown }: {
  draft: Draft; tpl: VehicleCardTemplate; update: (fn: (d: Draft) => Draft) => void; err: (field: string) => string | undefined; invalidShown: boolean;
}) {
  const register = useQuery("sources", (sig) => api.sources(sig));
  const regById = useMemo(() => new Map((register.data?.sources ?? []).map((r) => [r.source_id, r])), [register.data]);
  const cited = new Set(draft.sources.map((x) => x.existing).filter(Boolean));
  const options = (register.data?.sources ?? [])
    .filter((r) => !cited.has(r.source_id) && r.status !== "SUPERSEDED" && r.status !== "UNAVAILABLE")
    .map((r) => ({ value: r.source_id, label: `${r.title} (${r.publisher}${r.year ? `, ${r.year}` : ""})` }));
  const setSrc = (i: number, patch: Partial<DraftSource>) => update((d) => ({ ...d, sources: d.sources.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const kindClass = (k: string) => tpl.source_kinds.find((x) => x.id === k)?.provenance_class ?? null;
  const top = err("sources");

  return (
    <section aria-label="Sources" className={s.stack}>
      <div className={s.head}>
        <h3 className={s.q}>Where do the figures come from?</h3>
        <p className={s.lede}>List each page, brochure or test you take figures from. What kind of document it is decides the provenance class of its figures; new sources wait for review before the car can join the team's list.</p>
      </div>
      {top && <Notice tone="fail">{top}</Notice>}
      <ol className={s.sources}>
        {draft.sources.map((src, i) => {
          const e = err(`sources[${i}]`);
          const reg = src.existing ? regById.get(src.existing) : undefined;
          const bad = (cond: boolean) => invalidShown && !!e && cond;
          return (
            <li key={src.ref} className={`${s.source} ${e ? s.sourceInvalid : ""}`} data-field={`sources[${i}]`} data-testid={`source-${src.ref}`}>
              <div className={s.sourceHead}>
                <span className={s.ref} aria-label={`Source ${src.ref}`}>{src.ref}</span>
                {src.existing ? <span className="muted small">From the source register</span> : <ProvenanceBadge value={kindClass(src.kind)} />}
                <Button variant="quiet" size="sm" onClick={() => update((d) => removeSource(d, src.ref))} ariaLabel={`Remove source ${src.ref}`}>Remove</Button>
              </div>
              {src.existing ? (
                <p className={s.existing}>{reg ? <><b>{reg.title}</b> ({reg.publisher}{reg.year ? `, ${reg.year}` : ""}) </> : null}<code>{src.existing}</code></p>
              ) : (
                <div className={s.sourceGrid}>
                  <div className={s.wide}><Field label="What it is">{(id, d) => <Select id={id} describedBy={d} value={src.kind} invalid={bad(!src.kind)}
                    onChange={(v) => setSrc(i, { kind: v as DraftSource["kind"] })} options={tpl.source_kinds.map((k) => ({ value: k.id, label: k.label }))}
                    placeholder="Choose the kind of document" testId={`src-${i}-kind`} />}</Field></div>
                  <div className={s.span2}><Field label="Title">{(id, d) => <TextInput id={id} describedBy={d} value={src.title} invalid={bad(src.title.trim().length < 3)}
                    onChange={(v) => setSrc(i, { title: v })} placeholder="For example Punch EV specifications" testId={`src-${i}-title`} />}</Field></div>
                  <Field label="Year">{(id, d) => <TextInput id={id} describedBy={d} value={src.year} type="number" min="1990" max="2100" invalid={bad(!/^\d{4}$/.test(src.year))}
                    onChange={(v) => setSrc(i, { year: v })} testId={`src-${i}-year`} />}</Field>
                  <Field label="Published by">{(id, d) => <TextInput id={id} describedBy={d} value={src.publisher} invalid={bad(src.publisher.trim().length < 2)}
                    onChange={(v) => setSrc(i, { publisher: v })} placeholder="For example Tata Motors" testId={`src-${i}-publisher`} />}</Field>
                  <div className={s.span2}><Field label="Link (optional)">{(id, d) => <TextInput id={id} describedBy={d} value={src.url}
                    onChange={(v) => setSrc(i, { url: v })} placeholder="https://" testId={`src-${i}-url`} />}</Field></div>
                </div>
              )}
              {e && <p className={s.rowError} role="alert">{e}</p>}
            </li>
          );
        })}
      </ol>
      <div className={s.addRow}>
        <Button variant="secondary" size="sm" onClick={() => update((d) => addSource(d))} disabled={draft.sources.length >= tpl.max_sources} testId="add-source">
          <Icon name="plus" size={14} />Add a source
        </Button>
        <Select value="" onChange={(id) => { if (id) update((d) => addSource(d, id)); }} options={options} placeholder="Or cite one already in the register…"
          ariaLabel="Cite a source already in the register" disabled={!options.length || draft.sources.length >= tpl.max_sources} testId="add-register-source" />
      </div>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------------------ figures
function FiguresStep({ draft, tpl, update, err }: {
  draft: Draft; tpl: VehicleCardTemplate; update: (fn: (d: Draft) => Draft) => void; err: (field: string) => string | undefined;
}) {
  const pt = draft.powertrain;
  const srcOptions = draft.sources.map((x) => ({ value: x.ref, label: x.existing ? `${x.ref}: register source` : `${x.ref}: ${x.title.trim() || "untitled"}` }));
  const setFig = (key: string, patch: Partial<DraftFigure>) => update((d) => ({ ...d, figures: { ...d.figures, [key]: { ...d.figures[key], ...patch } } }));
  const setRw = (i: number, patch: Partial<DraftFigure>) => update((d) => ({ ...d, real_world: d.real_world.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const [range, setRange] = useState(() => !!(draft.figures.kerb_kg?.low || draft.figures.kerb_kg?.high));
  const chems = tpl.chemistries[pt] ?? [];
  const usesDrivetrain = pt === "PETROL" || pt === "DIESEL" || pt === "CNG";

  return (
    <section aria-label="Figures" className={s.stack}>
      <div className={s.head}>
        <h3 className={s.q}>The figures, as each source gives them</h3>
        <p className={s.lede}>Type each figure in the unit its source uses; conversions are done for you and shown in the result. Say where in the source it appears so anyone can check it.</p>
      </div>
      <div className={s.figs} role="group" aria-label="Figures from the sources">
        <div className={s.figHead} aria-hidden="true"><span>Figure</span><span>Value</span><span>Unit</span><span>Source</span><span>Where in the source</span><span /></div>
        {figureKeys(tpl, pt).map((key) => {
          const def = figureDef(tpl, key)!;
          const f = draft.figures[key];
          const field = `figures.${key}`;
          return (
            <FigureRow key={key} field={field} name={def.label} fig={f} units={unitsFor(tpl, key, pt)} sources={srcOptions} error={err(field)}
              onChange={(p) => setFig(key, p)}
              more={<>
                <span>{rangeHint(tpl, key, pt)}</span>
                {key === "kerb_kg" && (range ? (
                  <span className={s.inline}>Range
                    <TextInput value={f.low} onChange={(v) => setFig(key, { low: v })} ariaLabel="Kerb weight, lowest" placeholder="lowest" testId="fig-kerb_kg-low" />
                    to <TextInput value={f.high} onChange={(v) => setFig(key, { high: v })} ariaLabel="Kerb weight, highest" placeholder="highest" testId="fig-kerb_kg-high" /> kg
                    <button type="button" className={s.linkBtn} onClick={() => { setRange(false); setFig(key, { low: "", high: "" }); }}>No range</button>
                  </span>
                ) : <button type="button" className={s.linkBtn} onClick={() => setRange(true)} data-testid="kerb-range">Add the range across variants</button>)}
                {key === "claimed" && (
                  <span className={`${s.inline} ${s.inlineWide}`}>Test cycle
                    <TextInput value={f.cycle} onChange={(v) => setFig(key, { cycle: v })} ariaLabel="Test cycle of the claimed figure" testId="fig-claimed-cycle" />
                  </span>
                )}
              </>} />
          );
        })}
      </div>

      <fieldset className={s.group} data-field="real_world">
        <legend>Real-world consumption</legend>
        <p className={s.note}>
          {draft.real_world.length
            ? "With two figures the model uses their mean and treats them as the range; with one, 10% either side."
            : `Add a road test or an owners' average if you have one (up to ${tpl.max_real_world}). Without one, the claimed figure is divided by the average gap between claimed and measured figures of the other ${pt === "BEV" ? "electric cars" : "hybrid and combustion cars"}, and the result is marked as an assumption.`}
        </p>
        {draft.real_world.length > 0 && (
          <div className={s.figs}>
            {draft.real_world.map((r, i) => (
              <FigureRow key={i} field={`real_world[${i}]`} name={`Real-world figure ${i + 1}`} fig={r} units={tpl.real_world_units[pt] ?? []} sources={srcOptions}
                error={err(`real_world[${i}]`)} onChange={(p) => setRw(i, p)}
                onRemove={() => update((d) => ({ ...d, real_world: d.real_world.filter((_, j) => j !== i) }))}
                more={<span className={`${s.inline} ${s.inlineWide}`}>What it is
                  <TextInput value={r.label} onChange={(v) => setRw(i, { label: v })} ariaLabel={`Real-world figure ${i + 1}: what it is`} placeholder="For example Road test" />
                </span>} />
            ))}
          </div>
        )}
        {draft.real_world.length < tpl.max_real_world && (
          <div><Button variant="secondary" size="sm" onClick={() => update((d) => addRealWorld(d, tpl))} testId="add-real-world"><Icon name="plus" size={14} />Add a real-world figure</Button></div>
        )}
      </fieldset>

      <fieldset className={s.group}>
        <legend>Parts taken from the assumptions register</legend>
        <div className={s.choices}>
          {chems.length > 0 && (
            <div className={s.choice} data-field="chemistry">
              <span className={s.choiceLabel}>Battery chemistry</span>
              <Segmented label="Battery chemistry" value={draft.chemistry} onChange={(v) => update((d) => ({ ...d, chemistry: v }))} options={chems.map((c) => ({ value: c, label: c }))} />
            </div>
          )}
          {usesDrivetrain && (
            <div className={s.choice}>
              <span className={s.choiceLabel}>Drivetrain</span>
              <Segmented label="Drivetrain" value={draft.drivetrain} onChange={(v) => update((d) => ({ ...d, drivetrain: v as Draft["drivetrain"] }))}
                options={tpl.drivetrains.map((x) => ({ value: x.id, label: x.id === "standard" ? "Front-wheel drive" : "SUV driveline" }))} />
            </div>
          )}
          <div className={s.tyre} data-field="tyre_size">
            <Field label="Tyre size" error={err("tyre_size")}>{(id, d) => <TextInput id={id} describedBy={d} value={draft.tyre_size} invalid={!!err("tyre_size")}
              onChange={(v) => update((x) => ({ ...x, tyre_size: v }))} placeholder="215/60 R16" testId="car-tyre" />}</Field>
          </div>
        </div>
        {err("chemistry") && <p className={s.rowError} role="alert">{err("chemistry")}</p>}
        <p className={s.note}>{tpl.defaults}</p>
      </fieldset>
    </section>
  );
}

function FigureRow({ field, name, fig, units, sources, error, onChange, onRemove, more }: {
  field: string; name: string; fig: DraftFigure; units: string[]; sources: { value: string; label: string }[]; error?: string;
  onChange: (p: Partial<DraftFigure>) => void; onRemove?: () => void; more?: ReactNode;
}) {
  const id = field.replace(/[^a-z0-9_]+/gi, "-").replace(/-$/, "");
  return (
    <div className={s.fig} data-field={field}>
      <span className={s.figName}>{name}</span>
      <TextInput value={fig.value} onChange={(v) => onChange({ value: v })} ariaLabel={`${name}: value`} invalid={!!error} type="text" testId={`fig-${id}-value`} />
      {units.length > 1
        ? <Select value={fig.unit} onChange={(v) => onChange({ unit: v })} options={units.map((u) => ({ value: u, label: u }))} ariaLabel={`${name}: unit`} testId={`fig-${id}-unit`} />
        : <span className="small">{units[0]}</span>}
      <Select value={fig.source} onChange={(v) => onChange({ source: v })} options={sources} placeholder="Source…" ariaLabel={`${name}: source`} invalid={!!error && !fig.source}
        testId={`fig-${id}-source`} />
      <TextInput value={fig.where} onChange={(v) => onChange({ where: v })} ariaLabel={`${name}: where in the source`} placeholder="For example Specifications table"
        invalid={!!error && fig.where.trim().length < 2} testId={`fig-${id}-where`} />
      {onRemove ? <button type="button" className={s.remove} onClick={onRemove} aria-label={`Remove ${name.toLowerCase()}`}><Icon name="close" size={14} /></button> : <span />}
      {(more || error) && <div className={s.figMore}>{more}{error && <p className={s.rowError} role="alert">{error}</p>}</div>}
    </div>
  );
}

// -------------------------------------------------------------------------------------------------------------- check
const STEP_LABEL: Record<CardStep, string> = { car: "The car", sources: "Sources", figures: "Figures" };

function Problems({ errors, onGo }: { errors: CardError[]; onGo: (step: CardStep, field?: string) => void }) {
  const groups = (Object.keys(STEP_LABEL) as CardStep[]).map((st) => ({ st, list: errors.filter((e) => e.step === st) })).filter((g) => g.list.length);
  return (
    <div className={s.problems} data-testid="add-car-problems">
      <p className={s.problemHead} role="alert">{errors.length === 1 ? "One thing to fix before the car can be added" : `${errors.length} things to fix before the car can be added`}</p>
      {groups.map((g) => (
        <div key={g.st} className={s.problemGroup}>
          <div><h4>{STEP_LABEL[g.st]}</h4><ul>{g.list.map((e) => <li key={`${e.field}-${e.message}`}>{e.message}</li>)}</ul></div>
          <Button variant="secondary" size="sm" onClick={() => onGo(g.st, g.list[0].field)} testId={`fix-${g.st}`}>Go to {STEP_LABEL[g.st].toLowerCase()}</Button>
        </div>
      ))}
    </div>
  );
}

/** Where the new car lands: its lifetime figure against the cars already in the comparison, its phase split and the
 * checks the model applies to every car. The other cars' figures come from the comparison on the page. */
function Landing({ check, rows, name, variant, ptLabel, lifetime, grid }: {
  check: VehicleCardCheck; rows: CarRow[]; name: string; variant: string; ptLabel: string; lifetime: number; grid: GridScenario;
}) {
  const pv = check.preview!;
  const v = pv.vehicle;
  const total = v.per_km.total;
  const others = rows.filter((r) => r.id !== v.id);
  const W = 640, H = 92, L = 14, R = 14, Y = 44;
  const totals = others.map((o) => o.per_km.total);
  const top = Math.max(total, ...totals);
  const step = top > 400 ? 100 : 50;
  const max = Math.ceil((top * 1.04) / step) * step;
  const x = (g: number) => L + (g / max) * (W - L - R);
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
  const nx = x(total);
  // Cars closer than a dot's width move to a lane below, then above, so none hides another; the new car keeps the line
  // and its label stem keeps the space above it.
  const lanes: number[][] = [[nx], [], [nx]];
  const placed = [...others].sort((a, b) => a.per_km.total - b.per_km.total).map((o) => {
    const ox = x(o.per_km.total);
    const lane = [0, 1, 2].find((l) => lanes[l].every((px) => Math.abs(px - ox) >= 11)) ?? 0;
    lanes[lane].push(ox);
    return { o, ox, oy: Y + [0, 11, -11][lane] };
  });
  const anchor = nx < 110 ? "start" : nx > W - 110 ? "end" : "middle";
  const gridLabel = GRID_OPTIONS.find((g) => g.value === grid)?.label ?? grid;
  return (
    <div className={s.result} data-testid="add-car-preview">
      <div className={s.resultHead}>
        <div className={s.resultName}><small>{ptLabel}{variant ? `, ${variant}` : v.battery_kwh ? `, ${fmtNum(v.battery_kwh, v.battery_kwh < 10 ? 1 : 0)} kWh` : ""}</small><span>{name}</span></div>
        <div className={s.big}>
          <div className={s.bigFig}><b data-testid="add-car-gkm">{Math.round(total)}</b><span>g CO₂e/km over {kmText(lifetime)}, {gridLabel.toLowerCase()}</span></div>
          <span className={s.rank} data-testid="add-car-rank">{rankText(pv.rank, pv.of)}</span>
        </div>
      </div>
      <svg className={s.landing} viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`${name}: ${Math.round(total)} g CO2e per km, ${rankText(pv.rank, pv.of).toLowerCase()} cars.${totals.length ? ` The others range from ${Math.round(Math.min(...totals))} to ${Math.round(Math.max(...totals))}.` : ""}`}>
        <line className={s.axis} x1={L} x2={W - R} y1={Y} y2={Y} />
        {ticks.map((t) => (
          <g key={t}>
            <line className={s.tickMark} x1={x(t)} x2={x(t)} y1={Y + 21} y2={Y + 25} />
            <text className={s.tick} x={x(t)} y={Y + 39} textAnchor={t === 0 ? "start" : t === max ? "end" : "middle"}>{t}{t === max ? " g/km" : ""}</text>
          </g>
        ))}
        {placed.map(({ o, ox, oy }) => (
          <circle key={o.id} className={s.dot} cx={ox} cy={oy} r={5}><title>{`${o.name}: ${Math.round(o.per_km.total)} g/km`}</title></circle>
        ))}
        <line className={s.newStem} x1={nx} x2={nx} y1={19} y2={Y - 8} />
        <circle className={s.dotNew} cx={nx} cy={Y} r={7.5}><title>{`${name}: ${Math.round(total)} g/km`}</title></circle>
        <text className={s.newLabel} x={nx} y={14} textAnchor={anchor}>{name}</text>
      </svg>
      <div>
        <div className={s.phaseBar} role="img" aria-label={`Split by phase: ${PHASES.map((p) => `${p.short} ${Math.round(v.per_km[p.key])}`).join(", ")} g CO2e per km`}>
          {PHASES.map((p) => v.per_km[p.key] > 0 && <span key={p.key} style={{ flexGrow: v.per_km[p.key], background: p.token }} title={`${p.label}: ${fmtNum(v.per_km[p.key], 1)} g/km`} />)}
        </div>
      </div>
      <ul className={s.phaseKey}>
        {PHASES.map((p) => <li key={p.key}><i style={{ background: p.token }} />{p.short}<b>{fmtNum(v.per_km[p.key], v.per_km[p.key] < 10 ? 1 : 0)}</b></li>)}
      </ul>
      <ul className={s.facts}>
        <li>Recyclability <b>{fmtNum(v.end_of_life.index, 1)}</b>/10</li>
        <li>Body and interior <b>{fmtPct(pv.glider_share, 0)}</b> of kerb weight (50–90% expected)</li>
        <li>Real-world use <b>{fmtNum(pv.consumption.real_world, 2)}</b> {pv.consumption.unit}{pv.consumption.data_status === "ASSUMPTION" ? " (estimated)" : ""}</li>
        {pv.lowest && pv.rank !== 1 && <li>Lowest is the {pv.lowest}</li>}
      </ul>
    </div>
  );
}

function Summary({ draft, res, ptLabel, goTo }: { draft: Draft; res: VehicleCardCheck; ptLabel: string; goTo: (s: CardStep) => void }) {
  const fresh = res.new_sources?.length ?? 0;
  const cited = new Set([...Object.values(draft.figures), ...draft.real_world].map((f) => f.source));
  const fromRegister = draft.sources.filter((x) => x.existing && cited.has(x.ref)).length;
  const figures = Object.keys(draft.figures).length + draft.real_world.length;
  return (
    <ul className={s.summary} aria-label="What will be saved">
      <li><Icon name={POWERTRAIN_ICON[draft.powertrain as Powertrain]} /><span><b>{[draft.brand, draft.model, draft.variant].filter((x) => x.trim()).join(" ")}</b>
        <span>{ptLabel}{draft.segment.trim() ? `, ${draft.segment.trim()}` : ""}</span></span>
        <Button variant="quiet" size="sm" onClick={() => goTo("car")} ariaLabel="Change the car">Change</Button></li>
      <li><Icon name="provenance" /><span><b>{fresh} new source{fresh === 1 ? "" : "s"}{fromRegister ? `, ${fromRegister} from the register` : ""}</b>
        <span>New sources are stored as Pending approval until someone reviews them.</span></span>
        <Button variant="quiet" size="sm" onClick={() => goTo("sources")} ariaLabel="Change the sources">Change</Button></li>
      <li><Icon name="inventory" /><span><b>{figures} figures, each with its source and where it appears</b>
        <span>{draft.real_world.length ? `Real-world use from ${draft.real_world.length === 1 ? "one measurement" : "two measurements"}` : "Real-world use estimated from the claimed figure"}</span></span>
        <Button variant="quiet" size="sm" onClick={() => goTo("figures")} ariaLabel="Change the figures">Change</Button></li>
    </ul>
  );
}

