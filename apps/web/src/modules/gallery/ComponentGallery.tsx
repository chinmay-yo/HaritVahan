// Living examples of every shared primitive with typical, empty, loading and error states (agents.md §7.3 "story/example").
// Reachable at #/components; also used by the visual end-to-end test.
import { useState } from "react";
import {
  BarList, Button, ChartFrame, ConfirmDialog, DataTable, Diverging, EmptyState, ErrorState, Field, FilterBar, Heatmap, Histogram, KpiTile, Notice,
  PageHeader, Panel, ProvenanceBadge, RangePlot, Segmented, Select, ShareBar, Skeleton, SourceBadge, StatusLabel, Tabs, TextInput, Toggle, TrendLine, Waterfall,
} from "../../components";
import type { Column } from "../../components";

interface Row { id: string; name: string; value: number | null; prov: string }
const rows: Row[] = [
  { id: "A1", name: "Example material", value: 12.5, prov: "GLOBAL_PROXY" },
  { id: "A2", name: "Example electricity", value: 8.25, prov: "INDIAN_ADAPTED" },
  { id: "A3", name: "Example unresolved flow", value: null, prov: "" },
];
const cols: Column<Row>[] = [
  { key: "id", header: "ID" },
  { key: "name", header: "Name" },
  { key: "prov", header: "Provenance", render: (r) => <ProvenanceBadge value={r.prov || null} compact /> },
  { key: "value", header: "Value", unit: "example unit", align: "right", nullHint: "Unresolved: excluded, not zero" },
];

export function ComponentGallery() {
  const [tab, setTab] = useState("a");
  const [seg, setSeg] = useState("x");
  const [sel, setSel] = useState("");
  const [txt, setTxt] = useState("");
  const [on, setOn] = useState(true);
  const [dlg, setDlg] = useState(false);
  return (
    <>
      <PageHeader title="Component examples" description="Shared, domain-neutral primitives with documented states. Feature modules compose these; they never re-implement them."
        actions={<Button variant="secondary" onClick={() => setDlg(true)}>Open ConfirmDialog</Button>} />
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fill, minmax(420px, 1fr))" }} data-testid="gallery">
        <Panel title="StatusLabel" subtitle="Glyph, border style and word: never colour alone">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {["PASS", "WARN", "FAIL", "INFO", "STALE", "RUNNING", "SUCCEEDED", "PARTIAL", "FAILED", "DRAFT", "IN_REVIEW", "FINAL", "INCLUDED", "EXCLUDED", "UNRESOLVED", "INACTIVE", "SYNTHETIC", "ASSUMPTION"].map((x) => <StatusLabel key={x} status={x} />)}
          </div>
        </Panel>
        <Panel title="ProvenanceBadge and SourceBadge" subtitle="Solid IP, hatched IA, dotted GP, cross-hatched SYN">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {["INDIAN_PRIMARY", "INDIAN_ADAPTED", "GLOBAL_PROXY", "SYNTHETIC", null].map((x) => <ProvenanceBadge key={String(x)} value={x} />)}
            <SourceBadge id="SRC-EXAMPLE-1" onOpen={() => undefined} />
          </div>
        </Panel>
        <Panel title="KpiTile">
          <div style={{ display: "grid", gap: 8, gridTemplateColumns: "1fr 1fr" }}>
            <KpiTile label="Reading" value="90.1" unit="kg CO₂e" detail="With context line" onDrill={() => undefined} />
            <KpiTile label="Warning state" value="5" unit="checks" status="warn" />
          </div>
        </Panel>
        <Panel title="Controls">
          <div style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><Button>Primary</Button><Button variant="secondary">Secondary</Button><Button variant="quiet">Quiet</Button><Button variant="danger">Danger</Button><Button pending>Pending</Button><Button disabled>Disabled</Button></div>
            <Field label="Text field" hint="Hint text" error={txt === "bad" ? "Example error" : null}>{(id, d) => <TextInput id={id} describedBy={d} value={txt} onChange={setTxt} />}</Field>
            <Field label="Select">{(id) => <Select id={id} value={sel} onChange={setSel} options={[{ value: "a", label: "Option A" }, { value: "b", label: "Option B" }]} placeholder="Choose" />}</Field>
            <Toggle checked={on} onChange={setOn} label="Toggle" />
            <Segmented label="Segmented" value={seg} onChange={setSeg} options={[{ value: "x", label: "One" }, { value: "y", label: "Two" }]} />
            <Tabs tabs={[{ key: "a", label: "Tab A", count: 3 }, { key: "b", label: "Tab B" }]} active={tab} onChange={setTab} label="Example tabs" idPrefix="gal" />
          </div>
        </Panel>
        <Panel title="FilterBar">
          <FilterBar search={{ value: txt, label: "Search" }} filters={[{ key: "f", label: "Filter", value: sel, options: [{ value: "a", label: "Option A" }] }]}
            onChange={(k, v) => (k === "q" ? setTxt(v) : setSel(v))} onClear={() => { setTxt(""); setSel(""); }} />
        </Panel>
        <Panel title="States">
          <div style={{ display: "grid", gap: 8 }}>
            <EmptyState compact title="Empty state" action={<Button size="sm">Next action</Button>}>Explain why it is empty and what to do.</EmptyState>
            <ErrorState compact error={Object.assign(new Error("Example failure message from the API."), { code: "EXAMPLE_CODE" })} onRetry={() => undefined} />
            <Skeleton lines={2} />
            <Notice tone="warn">Warning notice</Notice>
            <Notice tone="syn">Synthetic data notice</Notice>
          </div>
        </Panel>
        <Panel title="DataTable" subtitle="Search, sort, units, null explanation, CSV export">
          <DataTable columns={cols} rows={rows} rowKey={(r) => r.id} caption="Example table" search exportName="example" onRowClick={() => undefined} dense />
        </Panel>
        <Panel title="DataTable (empty and loading)">
          <div style={{ display: "grid", gap: 8 }}>
            <DataTable columns={cols} rows={[]} rowKey={(r) => r.id} caption="Empty example" empty={<span className="muted">No rows yet: import a file to start.</span>} />
            <DataTable columns={cols} rows={undefined} loading rowKey={(r) => r.id} caption="Loading example" />
          </div>
        </Panel>
        <Panel title="ChartFrame + BarList">
          <ChartFrame title="Example bars" context={{ unit: "example unit", scenario: "Example", boundary: "Example boundary", method: "Example method" }} description="Example bar chart"
            basis="Example basis statement." table={{ columns: cols, rows, rowKey: (r) => r.id }}>
            <BarList items={[{ key: "a", label: "Proxy", value: 12.5, valueLabel: "12.5", tone: "GP", ariaLabel: "a" }, { key: "b", label: "Adapted", value: 8.25, valueLabel: "8.25", tone: "IA", ariaLabel: "b" }, { key: "c", label: "Primary", value: 3, valueLabel: "3.0", tone: "IP", ariaLabel: "c" }, { key: "d", label: "Credit", value: -4, valueLabel: "−4.0", tone: "neg", ariaLabel: "d" }]} />
          </ChartFrame>
        </Panel>
        <Panel title="ShareBar">
          <ShareBar tall segments={[{ key: "ip", label: "Indian Primary", code: "IP", share: 0.2, tone: "IP", ariaLabel: "ip" }, { key: "ia", label: "Indian Adapted", code: "IA", share: 0.3, tone: "IA", ariaLabel: "ia" }, { key: "gp", label: "Global Proxy", code: "GP", share: 0.45, tone: "GP", ariaLabel: "gp" }, { key: "syn", label: "Synthetic", code: "SYN", share: 0.05, tone: "SYN", ariaLabel: "syn" }]} />
        </Panel>
        <Panel title="Histogram"><Histogram counts={[1, 3, 8, 14, 9, 4, 1]} edges={[80, 83, 86, 89, 92, 95, 98, 101]} markers={[{ value: 84, label: "P5" }, { value: 90, label: "Median" }, { value: 97, label: "P95" }]} highlight={[84, 97]} axisTitle="example unit" /></Panel>
        <Panel title="Diverging (tornado)"><Diverging leftLabel="lowers" rightLabel="raises" items={[{ key: "a", label: "Driver A", value: 0.7, valueLabel: "+0.70", ariaLabel: "a" }, { key: "b", label: "Driver B", value: -0.3, valueLabel: "−0.30", ariaLabel: "b" }]} /></Panel>
        <Panel title="RangePlot"><RangePlot band={{ low: 50, high: 70, label: "Corridor" }} rows={[{ key: "a", label: "Row A", value: 60, low: 55, high: 66, valueLabel: "60", ariaLabel: "a" }, { key: "b", label: "Row B", value: 82, valueLabel: "82", ariaLabel: "b", marker: "diamond" }]} /></Panel>
        <Panel title="Waterfall"><Waterfall start={{ label: "A", value: 90, valueLabel: "90" }} steps={[{ key: "x", label: "Step up", delta: 12, valueLabel: "+12", ariaLabel: "x" }, { key: "y", label: "Step down", delta: -4, valueLabel: "−4", ariaLabel: "y" }]} end={{ label: "B", value: 98, valueLabel: "98" }} /></Panel>
        <Panel title="TrendLine"><TrendLine points={[{ x: "FY1", y: 0.77 }, { x: "FY2", y: 0.73 }, { x: "FY3", y: 0.71 }, { x: "FY4", y: 0.675, highlight: true, label: "latest" }]} axisTitle="example unit" /></Panel>
        <Panel title="Heatmap"><Heatmap caption="Example scores" rowHeader="Item" cols={[{ key: "r", label: "R" }, { key: "c", label: "C" }, { key: "t", label: "T" }]} rows={[{ key: "1", label: "Item 1" }, { key: "2", label: "Item 2" }]} value={(r, c) => (r === "1" ? { r: 1, c: 3, t: 5 }[c] ?? null : { r: 2, c: null, t: 4 }[c] ?? null)} /></Panel>
      </div>
      <ConfirmDialog open={dlg} title="Example confirmation" confirmLabel="Confirm" onCancel={() => setDlg(false)} onConfirm={() => setDlg(false)}>
        <p>Dialogs say exactly what will happen and what is kept.</p>
      </ConfirmDialog>
    </>
  );
}
