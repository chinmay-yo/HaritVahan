// Exchange evidence drawer: quantity with original units, factor components, contribution, provenance, pedigree, sources, notes.
import { useState } from "react";
import { Button, DetailDrawer, DrawerSection, ErrorState, Field, KeyValue, Notice, ProvenanceBadge, Skeleton, StatusLabel, TextArea } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { navigate } from "../../app/router";
import { api } from "../../services/api";
import { invalidate, useMutation, useQuery } from "../../services/query";
import { fmtNum, fmtPct, fmtSig, humanise, stageLabel, fmtDate } from "../../lib/format";
import type { ExchangeDetail, PedigreeDescription, Pedigree, UncertaintySpec } from "../../services/types";
import { settingValue, SourceList } from "../common/domain";
import s from "./inventory.module.css";

const DIMS = ["reliability", "completeness", "temporal", "geographical", "technological"] as const;

export function PedigreeBlock({ pedigree, description }: { pedigree: Pedigree | null; description: PedigreeDescription | null }) {
  const ref = useQuery("pedigree", (sig) => api.pedigree(sig));
  if (!pedigree) return <p className={s.note}>No pedigree scores recorded for this input.</p>;
  return (
    <div className={s.ped} data-testid="pedigree-block">
      {DIMS.map((d) => {
        const score = pedigree[d];
        return (
          <div key={d} className={s.pedRow}>
            <span>{humanise(d)}</span>
            <span className={`${s.pedScore} ${s[`s${score}`]}`} aria-label={`score ${score} of 5`}>{score}</span>
            <span className="muted">{ref.data?.criteria?.[d]?.[score - 1] ?? ""}</span>
          </div>
        );
      })}
      {pedigree.geographical_override_reason && <p className={s.note}>Geographical score override: {pedigree.geographical_override_reason}</p>}
      {pedigree.notes && <p className={s.note}>{pedigree.notes}</p>}
      {description && (
        <KeyValue compact items={[
          ["Basic variance", fmtSig(description.basic_variance, 3)],
          ["Total variance (ln)", fmtSig(description.total_variance, 4)],
          ["σ ln", fmtSig(description.sigma_ln, 4)],
          ["GSD", fmtSig(description.gsd, 4)],
          ["GSD² (95% range factor)", fmtSig(description.gsd2_95pct, 4)],
          ["Matrix", description.version],
        ]} />
      )}
    </div>
  );
}

export function UncertaintyText({ u }: { u: UncertaintySpec | undefined }) {
  if (!u) return <span className="muted">Not specified</span>;
  if (u.kind === "NOT_QUANTIFIED") return <span>Not quantified: {u.reason_not_quantified ?? "no evidence-backed distribution"}. Held fixed in Monte Carlo.</span>;
  if (u.kind === "FIXED") return <span>Fixed value (uncertainty carried elsewhere, e.g. by a parameter or factor).</span>;
  const parts = [humanise(u.kind)];
  if (u.low !== undefined && u.low !== null) parts.push(`low ${fmtSig(u.low, 4)}`);
  if (u.mode !== undefined && u.mode !== null) parts.push(`mode ${fmtSig(u.mode, 4)}`);
  if (u.high !== undefined && u.high !== null) parts.push(`high ${fmtSig(u.high, 4)}`);
  if (u.sigma_ln) parts.push(`σ ln ${fmtSig(u.sigma_ln, 3)}`);
  return <span>{parts.join(", ")}{u.justification ? `. ${u.justification}` : ""}</span>;
}

export function exchangeDrawerTitle(d: ExchangeDetail | undefined, id: string) {
  return { kind: `Exchange ${id}`, title: d?.exchange.flow_name ?? id, subtitle: d ? `${d.exchange.process_name}, ${stageLabel(d.exchange.stage)}` : undefined };
}

export function ExchangeDrawerBody({ id }: { id: string }) {
  const wb = useWorkbench();
  const key = `exchange:${wb.studyId}:${wb.versionId}:${wb.scenarioId}:${id}`;
  const q = useQuery(wb.studyId ? key : null, (sig) => api.exchange(wb.studyId!, id, { version_id: wb.versionId, scenario_id: wb.scenarioId }, sig));
  const [note, setNote] = useState("");
  const add = useMutation(async () => {
    const a = await api.addAnnotation(wb.studyId!, { body: note, target_type: "exchange", target_id: id });
    setNote("");
    invalidate(key, `annotations:${wb.studyId}`);
    return a;
  });
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!q.data) return <Skeleton lines={10} />;
  const d = q.data;
  const e = d.exchange;
  const c = d.contribution;
  const comps = c?.components ?? [];

  return (
    <>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <StatusLabel status={d.status} />
        <ProvenanceBadge value={e.provenance_class} />
        <StatusLabel status={e.data_status} />
      </div>
      {d.status_reason && <Notice tone={d.status === "UNRESOLVED" ? "warn" : "info"}>{d.status_reason}</Notice>}
      {e.exclusion && <Notice tone="info"><strong>{humanise(e.exclusion.type)} exclusion.</strong> {e.exclusion.reason} <SourceList ids={e.exclusion.evidence_source_ids} /></Notice>}

      <DrawerSection title="Quantity per functional unit" testId="drawer-quantity">
        <KeyValue items={[
          ["Resolved quantity", d.resolved_quantity !== null ? `${fmtSig(d.resolved_quantity, 6)} ${d.resolved_unit}` : `Not resolved in this scenario (${d.resolved_unit ?? "unit unknown"})`],
          ["Quantity mode", humanise(e.quantity.mode)],
          ["Original source value", e.quantity.original_value !== null ? `${e.quantity.original_value} ${e.quantity.original_unit}` : null],
          ["Canonical value", e.quantity.canonical_value !== null ? `${fmtSig(e.quantity.canonical_value, 8)} ${e.quantity.canonical_unit}` : null],
          ["Conversion", e.quantity.conversion_method ? `${e.quantity.conversion_method}${e.quantity.conversion_factor ? ` (factor ${e.quantity.conversion_factor})` : ""}` : null],
          ["Quantity uncertainty", <UncertaintyText key="u" u={e.quantity.uncertainty} />],
          ["Geography", `${e.geography}${e.data_geography && e.data_geography !== e.geography ? ` (data from ${e.data_geography})` : ""}`],
          ["Reference year", e.reference_year ? String(e.reference_year) : null],
          ["Active when", e.active_when ? Object.entries(e.active_when).map(([k, v]) => `${humanise(k)}: ${settingValue(v)}`).join("; ") : "Always"],
        ]} />
        {d.parameters.length > 0 && (
          <div style={{ marginTop: 10 }}>
            {d.parameters.map((p) => (
              <div key={p.param_id} className={s.comp}>
                <span><b>{p.label}</b> <span className="muted">({p.param_id})</span></span>
                <span className={s.num}>{fmtSig(p.value, 5)} {p.unit}</span>
                <span className={s.compMeta}><StatusLabel status={p.data_status} /> <UncertaintyText u={p.uncertainty} /> <SourceList ids={p.source_ids} /></span>
              </div>
            ))}
          </div>
        )}
      </DrawerSection>

      <DrawerSection title={d.factor ? `Emission factor ${d.factor.factor_id}` : "Emission factor"} testId="drawer-factor">
        {d.factor ? (
          <>
            <p className={s.note}>{d.factor.name}, {d.factor.unit}.</p>
            <div className={s.compGrid}>
              {(comps.length ? comps : d.factor.components).map((k) => {
                const ck = k as typeof comps[number];
                return (
                  <div key={k.component_id} className={s.comp}>
                    <span>{k.label} <span className="muted">({k.gas.replace("_", " ")})</span></span>
                    <span className={s.num}>{ck.ef_kgco2e_per_unit !== undefined ? `${fmtSig(ck.ef_kgco2e_per_unit, 4)} kg CO₂e/${d.resolved_unit}` : "see definition"}</span>
                    <span className={s.compMeta}>
                      <ProvenanceBadge value={k.provenance_class} compact />
                      <span>{k.characterisation_basis}</span>
                      {ck.value !== undefined && c && <span>contributes {fmtNum(ck.value, 4)} kg CO₂e</span>}
                      <SourceList ids={k.source_ids} />
                    </span>
                  </div>
                );
              })}
            </div>
            {d.factor.limitations && <p className={s.note}>Limitation: {d.factor.limitations}</p>}
          </>
        ) : <p className={s.note}>{e.factor_id ? `Factor ${e.factor_id} is not applied in this scenario.` : "No factor assigned; the exchange cannot contribute until one is sourced."}</p>}
      </DrawerSection>

      <DrawerSection title="Contribution to the result" testId="drawer-contribution">
        {c ? (
          <KeyValue items={[
            ["Contribution", `${fmtNum(c.value, 4)} kg CO₂e per FU`],
            ["Share of total", fmtPct(c.value / d.total, 2)],
            ["Quantity × factor", `${fmtSig(c.quantity, 6)} ${c.unit} × ${fmtSig(c.ef_total_kgco2e_per_unit, 5)} kg CO₂e/${c.unit}`],
            ["Also covers stages", c.aggregates_stages.length ? c.aggregates_stages.map(stageLabel).join(", ") : null],
          ]} />
        ) : <p className={s.note}>This exchange does not contribute in the current scenario ({humanise(d.status).toLowerCase()}). It is listed so the gap stays visible.</p>}
      </DrawerSection>

      <DrawerSection title="Provenance" testId="drawer-provenance">
        {d.provenance_definition && <p className={s.note}><b>{d.provenance_definition.label}.</b> {d.provenance_definition.definition}</p>}
        {e.adaptation && (
          <KeyValue items={[
            ["Adaptation method", e.adaptation.method],
            ["Equation", e.adaptation.equation ? <code key="eq">{e.adaptation.equation}</code> : null],
            ["Indian parameters", Object.entries(e.adaptation.parameters ?? {}).map(([k, v]) => `${humanise(k)}: ${String(v)}`).join("; ")],
            ["Original value note", e.adaptation.original_value_note ?? null],
            ["References", <SourceList key="r" ids={e.adaptation.references} />],
          ]} />
        )}
        {e.global_proxy && (
          <KeyValue items={[["Why a global proxy", e.global_proxy.reason], ["Evidence that would replace it", e.global_proxy.future_data_target]]} />
        )}
      </DrawerSection>

      <DrawerSection title="Pedigree scores (1 best, 5 worst)">
        <PedigreeBlock pedigree={e.pedigree} description={d.pedigree_description} />
      </DrawerSection>

      <DrawerSection title={`Sources (${d.sources.length})`} testId="drawer-sources">
        {d.sources.length === 0 ? <p className={s.note}>No source records linked.</p> : (
          <div className={s.compGrid}>
            {d.sources.map((src) => (
              <div key={src.source_id} className={s.comp}>
                <span><b>{src.title}</b><br /><span className="muted">{src.publisher}{src.year ? `, ${src.year}` : ""}</span></span>
                <span><SourceList ids={[src.source_id]} /></span>
                <span className={s.compMeta}>Licence: {src.licence}{src.redistribution_allowed ? "" : " (cite only, not redistributed)"}. Retrieved {src.retrieved_at}.</span>
              </div>
            ))}
          </div>
        )}
      </DrawerSection>

      {(e.limitations || e.licence_note || e.notes) && (
        <DrawerSection title="Limitations and notes">
          {e.limitations && <p className={s.note}>{e.limitations}</p>}
          {e.licence_note && <p className={s.note}>Licence: {e.licence_note}</p>}
          {e.notes && <p className={s.note}>{e.notes}</p>}
        </DrawerSection>
      )}

      <DrawerSection title={`Reviewer notes (${d.annotations.length})`} testId="drawer-notes">
        <ul className={s.annList}>
          {d.annotations.map((a) => (
            <li key={a.annotation_id} className={s.ann}>
              <span>{a.body}</span>
              <span className={s.annMeta}><StatusLabel status={a.status} /> {a.author}, {fmtDate(a.created_at)}</span>
            </li>
          ))}
        </ul>
        <Field label="Add a note on this exchange">{(fid) => <TextArea id={fid} value={note} onChange={setNote} rows={2} placeholder="Question, evidence request or review comment" testId="exchange-note" />}</Field>
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <Button size="sm" onClick={() => add.run()} pending={add.pending} disabled={!note.trim() || wb.readOnly} title={wb.readOnly ? "Read-only demo: notes are disabled" : undefined}>Add note</Button>
          <Button size="sm" variant="quiet" onClick={() => navigate("provenance", { tab: "pedigree", drill: null })}>Open pedigree matrix</Button>
        </div>
        {add.error && <ErrorState error={add.error} compact />}
      </DrawerSection>
    </>
  );
}

/** Full drawer for an exchange target (title comes from the same cached request as the body). */
export function ExchangeDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const wb = useWorkbench();
  const key = `exchange:${wb.studyId}:${wb.versionId}:${wb.scenarioId}:${id}`;
  const q = useQuery(wb.studyId ? key : null, (sig) => api.exchange(wb.studyId!, id, { version_id: wb.versionId, scenario_id: wb.scenarioId }, sig));
  const t = exchangeDrawerTitle(q.data, id);
  return (
    <DetailDrawer open kind={t.kind} title={t.title} subtitle={t.subtitle} onClose={onClose} wide testId="exchange-drawer">
      <ExchangeDrawerBody id={id} />
    </DetailDrawer>
  );
}
