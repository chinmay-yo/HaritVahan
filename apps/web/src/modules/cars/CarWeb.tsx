// One car as a connected web, drawn by the same renderer as the supply chain: every component adds its production
// emissions, driving and maintenance join at the lifetime total, and link width is the CO2e carried. Selecting a node
// opens its materials, end-of-life recovery and evidence beside the web.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, ChartFrame, EmptyState, ErrorState, Icon, ProvenanceBadge, Skeleton, SourceBadge } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { fmtNum, fmtPct, humanise } from "../../lib/format";
import { PROVENANCE } from "../../lib/provenance";
import { api } from "../../services/api";
import { useQuery } from "../../services/query";
import type { GridScenario, SupplyChainNode, VehicleDetail, VehicleNetwork } from "../../services/types";
import { buildLayout } from "../network/layout";
import type { LaidNode } from "../network/layout";
import { IconSymbols, NetworkSvg, fmtMass, useReducedMotion, useWidth } from "../network/SupplyChainWeb";
import net from "../network/network.module.css";
import { kmText } from "./carsData";
import s from "./cars.module.css";

const KIND_LABEL: Record<string, string> = { C: "Component", E: "Factory energy", U: "Driving", M: "Maintenance", HUB: "Group", GATE: "Lifetime total" };

export function CarWeb({ vehicleId, grid, lifetime, detail }: { vehicleId: string; grid: GridScenario; lifetime: number; detail?: VehicleDetail }) {
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState(true);
  const [picked, setPicked] = useState<string | null>(null);
  const [ref, width] = useWidth<HTMLDivElement>();
  const key = `cars:network:${vehicleId}:${grid}:${lifetime}`;
  const q = useQuery(key, (sig) => api.vehicleNetwork(vehicleId, grid, lifetime, sig));
  const data = q.data;
  const layout = useMemo(() => (data && width > 0 ? buildLayout(data, { width: Math.max(width, 320) }) : null), [data, width]);
  const byId = useMemo(() => Object.fromEntries((data?.nodes ?? []).map((n) => [n.id, n])), [data]);
  // Default to the largest production component, the usual first question ("what does the battery cost?").
  useEffect(() => {
    if (!data) return;
    setPicked((cur) => (cur && data.nodes.some((n) => n.id === cur) ? cur
      : [...data.nodes].filter((n) => n.id.startsWith("C:")).sort((a, b) => b.throughput - a.throughput)[0]?.id ?? "GATE"));
  }, [data]);
  const activate = useCallback((ln: LaidNode) => setPicked(ln.node.id), []);

  const rows = useMemo(() => (data ? [...data.nodes].sort((a, b) => b.throughput - a.throughput) : []), [data]);
  const cols: Column<SupplyChainNode>[] = [
    { key: "label", header: "Part of the life cycle", value: (n) => n.label },
    { key: "kind", header: "Type", value: (n) => KIND_LABEL[n.id.split(":")[0]] ?? humanise(n.kind) },
    { key: "value", header: "Own contribution", unit: "kg CO₂e", align: "right", value: (n) => (n.kind === "hub" || n.kind === "gate" ? null : n.value), render: (n) => (n.kind === "hub" || n.kind === "gate" ? "—" : fmtNum(n.value, 1)), nullHint: "Group: sums its inputs" },
    { key: "throughput", header: "Carried onward", unit: "kg CO₂e", align: "right", value: (n) => n.throughput, render: (n) => fmtNum(n.throughput, 1) },
    { key: "share", header: "Share of lifetime", align: "right", value: (n) => n.share, render: (n) => fmtPct(n.share) },
    { key: "provenance_class", header: "Provenance", value: (n) => (n.provenance_class ? PROVENANCE[n.provenance_class as "GLOBAL_PROXY"]?.label ?? n.provenance_class : null), nullHint: "Group: no own data" },
  ];

  const node = picked ? byId[picked] : undefined;
  return (
    <div className={s.splitWide}>
      <ChartFrame testId="car-web" title={data ? `Inside the ${data.subject.name}` : "Inside the car"}
        description={data ? `Component network of the ${data.subject.name} over ${kmText(lifetime)}: each component adds its production emissions, and driving and maintenance join at the lifetime total of ${fmtMass(data.total, "t")} CO2e.` : "Component network"}
        context={{ unit: "t CO₂e over the car's life", scenario: data?.scenario_name, boundary: "Cradle to grave, without end-of-life credit", method: "IPCC AR6 GWP100" }}
        actions={reduced ? undefined : (
          <Button variant="secondary" size="sm" onClick={() => setPlaying((p) => !p)} ariaPressed={!playing} testId="car-flow-toggle"
            ariaLabel={playing ? "Pause the flow animation" : "Play the flow animation"}>
            <Icon name={playing ? "pause" : "play"} size={13} />{playing ? "Pause flow" : "Play flow"}
          </Button>
        )}
        table={data ? { columns: cols, rows, rowKey: (n) => n.id, onRowClick: (n) => setPicked(n.id), exportName: `car_network_${vehicleId}_${grid}_${lifetime}` } : undefined}>
        <IconSymbols />
        <div ref={ref} className={net.scroller}>
          {q.error ? <ErrorState error={q.error} compact title="The car's network could not load" onRetry={q.refetch} />
            : !data || !layout ? <Skeleton lines={10} />
            : data.nodes.length <= 2 ? <EmptyState compact title="Nothing to draw">This car has no components in the dataset.</EmptyState>
            : <NetworkSvg key={key} data={data} layout={layout} playing={playing && !reduced} onActivate={activate} testId="car-web-svg" />}
        </div>
        {data && (
          <div className={net.legend}>
            <span className={net.legendItem}><span className={`${net.key} ${net.keyGP}`} />Global Proxy</span>
            <span className={net.legendItem}><span className={`${net.key} ${net.keyIA}`} />Indian Adapted</span>
            <span className={net.legendItem}><span className={`${net.key} ${net.keyIP}`} />Indian Primary</span>
            <span className={net.legendItem}><span className={net.keyLink} />Link width: t CO₂e carried</span>
            {!data.reconciles && <span className={net.legendWarn}>The parts do not add up to the lifetime total; report this.</span>}
          </div>
        )}
        <p className={s.webHint}>Select a part of the web, or a row in the table view, to see what it is made of and how much of it is recovered at end of life.</p>
      </ChartFrame>
      <div style={{ position: "sticky", top: "var(--s-4)" }}>
        {data && node ? <NodeDetail node={node} data={data} detail={detail} onPick={setPicked} /> : <Skeleton lines={8} />}
      </div>
    </div>
  );
}

function NodeDetail({ node, data, detail, onPick }: { node: SupplyChainNode; data: VehicleNetwork; detail?: VehicleDetail; onPick: (id: string) => void }) {
  const wb = useWorkbench();
  const prefix = node.id.split(":")[0];
  const comp = prefix === "C" ? detail?.components.find((c) => c.component === node.id.slice(2)) : undefined;
  const eol = prefix === "C" ? detail?.end_of_life.by_component?.find((c) => c.component === node.id.slice(2)) : undefined;
  const children = data.nodes.filter((n) => n.target === node.id).sort((a, b) => b.throughput - a.throughput);
  const title = node.kind === "gate" ? "Lifetime total" : node.title ?? node.label;
  const value = node.kind === "hub" || node.kind === "gate" ? node.throughput : node.value ?? 0;
  const perKm = data.settings.lifetime_km ? (value * 1000) / data.settings.lifetime_km : 0;
  const isBattery = node.id === "C:traction_battery";
  const bf = detail?.battery_factor;
  const matMax = Math.max(1, ...(comp?.materials ?? []).map((m) => m.mass_kg));
  return (
    <section className={`${s.detail}`} aria-live="polite" data-testid="car-node-detail"
      style={{ background: "var(--sheet)", border: "1px solid var(--rule)", borderRadius: "var(--r-card)", padding: "var(--s-4)" }}>
      <div className={s.detailHead}>
        <small>{KIND_LABEL[prefix] ?? humanise(node.kind)}{node.stage ? ` in ${humanise(node.stage).toLowerCase()}` : ""}</small>
        <b>{title}</b>
      </div>
      <div className={s.bigFig}><b>{fmtNum(value / 1000, value >= 10000 ? 1 : 2)}</b><span>t CO₂e, {fmtPct(node.share ?? 0, node.share && node.share < 0.01 ? 1 : 0)} of the lifetime total</span></div>
      <div className={s.muted} style={{ fontSize: "var(--fs-12)" }}>{fmtNum(perKm, perKm < 10 ? 1 : 0)} g CO₂e per km over {kmText(data.settings.lifetime_km)}</div>

      {comp && (
        <>
          <div style={{ fontSize: "var(--fs-13)" }}><b>{fmtNum(comp.mass_kg, 0)} kg</b> <span className={s.muted}>of the car's {fmtNum(detail?.kerb_kg ?? 0, 0)} kg kerb weight</span></div>
          {isBattery && bf ? (
            <p className={s.note} style={{ color: "var(--ink-2)" }}>
              {bf.basis === "per kWh"
                ? <>{fmtNum(detail?.battery_kwh ?? 0, 1)} kWh × {fmtNum(bf.value, 1)} kg CO₂e per kWh{bf.low != null && bf.high != null ? <> (90% range {fmtNum(bf.low, 0)}–{fmtNum(bf.high, 0)})</> : null}. </>
                : <>{fmtNum(comp.mass_kg, 0)} kg × {fmtNum(bf.value, 1)} kg CO₂e per kg. </>}
              {bf.note}
              {bf.provenance_shares?.GLOBAL_PROXY != null && <> By contribution, {fmtPct(bf.provenance_shares.GLOBAL_PROXY, 1)} of the pack result rests on global-proxy data.</>}
            </p>
          ) : comp.materials && comp.materials.length > 0 ? (
            <ul className={s.matList} aria-label="Materials in this component">
              {comp.materials.map((m) => (
                <li key={m.material} className={s.matRow}>
                  <span>{m.label}</span>
                  <span className={s.matBar}><span style={{ width: `${(m.mass_kg / matMax) * 100}%` }} /></span>
                  <span className={s.matVal}>{fmtNum(m.mass_kg, m.mass_kg < 10 ? 1 : 0)} kg{m.kg_co2e != null ? <><br /><small className={s.muted}>{fmtNum(m.kg_co2e, 0)} kg CO₂e</small></> : null}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {eol && (
            <div style={{ fontSize: "var(--fs-13)" }}>
              At end of life <b>{fmtNum(eol.recovered_kg, 0)} of {fmtNum(eol.mass_kg, 0)} kg</b> is recovered as material: <b>{fmtNum(eol.index, 1)}</b> out of 10.
            </div>
          )}
        </>
      )}

      {children.length > 0 && (
        <ul className={s.matList} aria-label="What flows into this">
          {children.map((c) => (
            <li key={c.id} className={s.matRow} style={{ gridTemplateColumns: "1fr auto" }}>
              <button type="button" onClick={() => onPick(c.id)} style={{ all: "unset", cursor: "pointer", color: "var(--harit)", textDecoration: "underline", textUnderlineOffset: 2 }}>
                {c.title ?? c.label.split(" (")[0]}
              </button>
              <span className={s.matVal}>{fmtNum(c.throughput / 1000, 2)} t</span>
            </li>
          ))}
        </ul>
      )}

      {node.reason && !(isBattery && bf) && <p className={s.note}>{node.reason}</p>}
      {(node.provenance_class || node.source_ids.length > 0) && (
        <div className={s.chips}>
          {node.provenance_class && <ProvenanceBadge value={node.provenance_class} />}
          {node.data_status === "ASSUMPTION" && <span className={s.muted} style={{ fontSize: "var(--fs-12)" }}>Assumption</span>}
          {node.source_ids.map((id) => <SourceBadge key={id} id={id} onOpen={(sid) => wb.openDrill({ kind: "source", id: sid })} />)}
        </div>
      )}
    </section>
  );
}
