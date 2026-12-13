// Renders validation-check details: specialised views for benchmark reproduction, generic tables for everything else.
import { BarList, DataTable, DetailDrawer, KeyValue, Notice, StatusLabel } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { fmtNum, fmtPct, fmtSigned, humanise } from "../../lib/format";
import type { CheckResult, ReproduceResult } from "../../services/types";
import { ExchangeLink, SourceList } from "../common/domain";
import { NotesForTarget } from "../common/Notes";
import s from "./validation.module.css";

function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Math.abs(v) >= 1000 || Number.isInteger(v) ? String(v) : fmtNum(v, Math.abs(v) < 1 ? 4 : 2);
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (Array.isArray(v)) return v.map(cell).join("; ");
  if (typeof v === "object") return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}: ${cell(x)}`).join(", ");
  return String(v);
}

export function GenericDetails({ details }: { details: unknown }) {
  if (details === null || details === undefined || (Array.isArray(details) && details.length === 0)) return <p className="small muted" style={{ margin: 0 }}>No further detail: the check found nothing to report.</p>;
  if (Array.isArray(details)) {
    if (details.every((d) => typeof d !== "object" || d === null)) return <ul className={s.explain}>{details.map((d, i) => <li key={i}>{cell(d)}</li>)}</ul>;
    const keys = [...new Set(details.flatMap((d) => Object.keys(d as object)))].filter((k) => !["matching", "investigation"].includes(k)).slice(0, 9);
    const cols: Column<Record<string, unknown>>[] = keys.map((k) => ({
      key: k, header: humanise(k), value: (r) => cell(r[k]),
      render: (r) => (k === "exchange_id" && typeof r[k] === "string" ? <ExchangeLink id={r[k] as string} /> : k.endsWith("source_ids") && Array.isArray(r[k]) ? <SourceList ids={r[k] as string[]} /> : typeof r[k] === "boolean" ? <StatusLabel status={r[k] ? "PASS" : "FAIL"} label={r[k] ? "yes" : "no"} /> : cell(r[k])),
    }));
    const investigations = details.map((d) => (d as Record<string, unknown>).investigation).filter(Boolean) as string[];
    return (
      <>
        <DataTable columns={cols} rows={details as Record<string, unknown>[]} rowKey={(r) => JSON.stringify(r).slice(0, 120)} caption="Check details" pageSize={0} dense />
        {investigations.length > 0 && <Notice tone="warn"><b>Investigate, do not tune.</b> {[...new Set(investigations)].join(" ")}</Notice>}
      </>
    );
  }
  if (typeof details === "object") {
    return <KeyValue compact items={Object.entries(details as Record<string, unknown>).map(([k, v]) => [humanise(k), cell(v)] as [string, string])} />;
  }
  return <p className="small" style={{ margin: 0 }}>{String(details)}</p>;
}

export function ReproductionView({ data }: { data: ReproduceResult }) {
  const cols: Column<ReproduceResult["components"][number]>[] = [
    { key: "component", header: "Component", value: (x) => humanise(x.component) },
    { key: "benchmark", header: "Published", unit: "kgCO₂e/kWh", align: "right", value: (x) => x.benchmark, render: (x) => fmtNum(x.benchmark, 2) },
    { key: "ours", header: "Reproduced", unit: "kgCO₂e/kWh", align: "right", value: (x) => x.ours, render: (x) => fmtNum(x.ours, 2) },
    { key: "gap", header: "Gap", align: "right", value: (x) => x.gap, render: (x) => fmtSigned(x.gap, 2) },
    { key: "relative_gap", header: "Gap %", align: "right", value: (x) => x.relative_gap, render: (x) => `${x.relative_gap >= 0 ? "+" : "−"}${fmtPct(Math.abs(x.relative_gap), 1)}` },
    { key: "note", header: "Note", nullHint: "No note" },
  ];
  const mcols: Column<ReproduceResult["matching"]["checks"][number]>[] = [
    { key: "dimension", header: "Dimension", value: (x) => humanise(x.dimension) },
    { key: "ours", header: "This model", value: (x) => cell(x.ours) },
    { key: "benchmark", header: "Benchmark", value: (x) => cell(x.benchmark) },
    { key: "match", header: "Match", value: (x) => (x.match ? "yes" : "no"), render: (x) => <StatusLabel status={x.match ? "PASS" : "WARN"} label={x.match ? "Aligned" : "Differs"} /> },
    { key: "note", header: "Note", nullHint: "No note" },
  ];
  return (
    <div className={s.stack} data-testid="reproduction">
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <StatusLabel status={data.status} size="lg" />
        <StatusLabel status={data.matching.status} label={`Scope ${humanise(data.matching.status).toLowerCase()}`} />
        <span className="small">Published {fmtNum(data.benchmark_total, 1)}, reproduced {fmtNum(data.our_total, 2)} kgCO₂e/kWh cell ({fmtSigned(data.gap, 2)}, {data.relative_gap >= 0 ? "+" : "−"}{fmtPct(Math.abs(data.relative_gap), 1)}).</span>
      </div>
      <BarList showAxis={false} items={data.components.flatMap((c) => [
        { key: `${c.component}-b`, label: humanise(c.component), sublabel: "Published", value: c.benchmark, valueLabel: fmtNum(c.benchmark, 1), tone: "muted" as const, ariaLabel: `${humanise(c.component)} published ${fmtNum(c.benchmark, 1)}` },
        { key: `${c.component}-o`, label: "", sublabel: "Reproduced here", value: c.ours, valueLabel: fmtNum(c.ours, 1), tone: "neutral" as const, ariaLabel: `${humanise(c.component)} reproduced ${fmtNum(c.ours, 1)}` },
      ])} />
      <DataTable columns={cols} rows={data.components} rowKey={(x) => x.component} caption="Component-level reproduction" showCaption pageSize={0} dense />
      <div>
        <h3 style={{ fontSize: 13, marginBottom: 6 }}>Gap explanation</h3>
        <ul className={s.explain}>{data.explanation.map((e) => <li key={e}>{e}</li>)}</ul>
      </div>
      <DataTable columns={mcols} rows={data.matching.checks} rowKey={(x) => x.dimension} caption="Scope alignment (functional unit, chemistry, boundary, geography, method)" showCaption pageSize={0} dense />
      <p className="small muted" style={{ margin: 0 }}>Reproduction scenario: {data.scenario_used.name}. Inputs are not tuned to match the benchmark. Source: <SourceList ids={data.source_ids} /></p>
    </div>
  );
}

export function CheckBody({ c }: { c: CheckResult }) {
  return (
    <div className={s.stack}>
      {c.check_id === "BENCHMARK" && c.details && typeof c.details === "object" && !Array.isArray(c.details)
        ? <ReproductionView data={c.details as ReproduceResult} />
        : <GenericDetails details={c.details} />}
      {c.affected.length > 0 && (
        <div className={s.affected}>
          <span className="muted">Affected inputs:</span>
          {c.affected.map((a) => (/^[A-Z]{1,3}\d+$/.test(a) ? <ExchangeLink key={a} id={a} /> : <span key={a}>{a}</span>))}
        </div>
      )}
    </div>
  );
}

export function CheckDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const wb = useWorkbench();
  const c = wb.validation.data?.checks.find((x) => x.check_id === id);
  return (
    <DetailDrawer open kind={`Validation check ${id}`} title={c?.name ?? id} subtitle={c?.summary} onClose={onClose} wide testId="check-drawer">
      {c ? <><div><StatusLabel status={c.status} size="lg" /></div><CheckBody c={c} />
        {c.status !== "PASS" && <section><h3 style={{ fontSize: 13, marginBottom: 6 }}>Document how this warning is handled</h3><NotesForTarget targetType="result" targetId={c.check_id} label="Reviewer note on this check" /></section>}
      </> : <p className="muted">This check is not in the current validation report.</p>}
    </DetailDrawer>
  );
}
