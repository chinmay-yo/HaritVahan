// Supply-chain network (ADR-0013): where emissions enter the chain and how they accumulate on the way to the factory gate.
// Nodes carry the provenance dye of their exchange; link width is the embodied CO2e carried; particles flow toward the gate.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Button, ChartFrame, EmptyState, ErrorState, Icon, Skeleton } from "../../components";
import type { Column } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { api } from "../../services/api";
import { useQuery } from "../../services/query";
import { fmtNum, fmtPct, humanise } from "../../lib/format";
import { PROVENANCE } from "../../lib/provenance";
import type { SupplyChainNode, SupplyChainResponse } from "../../services/types";
import { buildLayout, connected, particleCount, placeTip } from "./layout";
import { fitText, textWidth, wrapText } from "./measure";
import type { LaidNode, Layout } from "./layout";
import s from "./network.module.css";

const MODE_NAME: Record<string, string> = { sea: "Sea freight", road: "Road freight", rail: "Rail freight", air: "Air freight" };
const STAGE_OF_HUB: Record<string, string> = { "HUB:cell": "CELL_COMPONENT_MANUFACTURE", "HUB:pack": "PACK_POWERTRAIN_ASSEMBLY", "HUB:assembly": "PACK_POWERTRAIN_ASSEMBLY" };

export function useReducedMotion(): boolean {
  const q = "(prefers-reduced-motion: reduce)";
  const [r, setR] = useState(() => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(q).matches);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const m = window.matchMedia(q);
    const f = () => setR(m.matches);
    m.addEventListener?.("change", f);
    return () => m.removeEventListener?.("change", f);
  }, []);
  return r;
}

export function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [w, setW] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    ro.current?.disconnect();
    if (!el) return;
    setW(el.getBoundingClientRect().width);
    if (typeof ResizeObserver !== "undefined") {
      ro.current = new ResizeObserver((entries) => setW(entries[0].contentRect.width));
      ro.current.observe(el);
    }
  }, []);
  return [ref, w];
}

const SHORT_REGION: Record<string, string> = { CN: "China", IN: "India", "IN-TN": "India", INTL: "At sea", GLO: "Global" };

export type DisplayUnit = "kg" | "t";

/** A kg CO2e quantity in the network's display unit (tonnes for whole-car networks). */
export function fmtMass(kg: number, unit: DisplayUnit = "kg", digits?: number): string {
  if (unit === "t") {
    const t = kg / 1000;
    return `${fmtNum(t, digits ?? (Math.abs(t) >= 10 ? 1 : 2))} t`;
  }
  return `${fmtNum(kg, digits ?? 1)} kg`;
}

/** Title and second line of a node card. */
export function nodeTitle(n: SupplyChainNode, synthetic: LaidNode["synthetic"], total: number,
  opts: { gateLabel?: string; unit?: DisplayUnit } = {}): { title: string; line2: string } {
  const unit = opts.unit ?? "kg";
  const where = SHORT_REGION[n.region ?? ""] ?? n.region_label;
  if (synthetic === "group") return { title: n.label, line2: valueLine(n, total, unit) };
  if (synthetic === "ghosts") return { title: n.label, line2: "excluded, never zero" };
  if (n.kind === "gate") return { title: opts.gateLabel ?? "Factory gate", line2: n.region_label };
  if (n.title) return { title: n.title, line2: n.subtitle ?? valueLine(n, total, unit) };
  if (n.kind === "hub") return { title: n.label, line2: unit === "t" ? `${fmtMass(n.throughput, unit)} carried` : `${where}, ${fmtNum(n.throughput, 1)} kg` };
  // A no-break space after the arrow keeps "→ destination" together when a route wraps.
  if (n.kind === "freight") return { title: MODE_NAME[n.mode ?? "road"] ?? "Freight", line2: n.route ? n.route.replace(/ → /g, " →\u00a0") : valueLine(n, total, unit) };
  if (n.kind === "energy") return { title: `${where} grid power`, line2: valueLine(n, total, unit) };
  return { title: n.label.split(" (")[0].split(" — ")[0], line2: valueLine(n, total, unit) };
}

/** Rough height of the hover card (title plus one line per fact), used to keep it clear of other nodes. */
function tipHeight(n: SupplyChainNode): number {
  const ghost = n.status === "EXCLUDED" || n.status === "UNRESOLVED";
  const rows = [n.value !== null && n.kind !== "hub" && n.kind !== "gate", !ghost, !!n.provenance_class, true, !!n.data_status].filter(Boolean).length
    + (n.reason && n.status !== "HUB" ? Math.min(4, Math.ceil(n.reason.length / 38)) : 0);
  return 48 + rows * 21 + (n.label.length > 34 ? 18 : 0);
}

function valueLine(n: SupplyChainNode, total: number, unit: DisplayUnit = "kg"): string {
  if (n.status === "EXCLUDED") return "excluded";
  if (n.status === "UNRESOLVED") return "unresolved";
  if (unit === "t") {
    if (n.kind === "gate") return `${fmtMass(n.throughput, unit)} CO₂e`;
    if (n.kind === "hub") return `${fmtMass(n.throughput, unit)} carried`;
    return `${fmtMass(n.value ?? n.throughput, unit)}, ${fmtPct(total ? n.throughput / total : 0, 0)}`;
  }
  if (n.kind === "gate") return `${fmtNum(n.throughput, 1)} kg CO₂e`;
  if (n.kind === "hub") return `${fmtNum(n.throughput, 1)} kg carried`;
  if (n.kind === "freight") return `+${fmtNum(n.value ?? 0, 2)} kg`;
  return `${fmtNum(n.value ?? n.throughput, n.throughput >= 10 ? 1 : 2)} kg, ${fmtPct(total ? n.throughput / total : 0, 0)}`;
}

const truncate = (t: string, max: number) => (t.length > max ? `${t.slice(0, Math.max(1, max - 1)).trimEnd()}…` : t);

function provCode(cls: string | null): string {
  return (cls && PROVENANCE[cls as "GLOBAL_PROXY"]?.code) || (cls === null ? "mix" : "");
}

/** Presentational network. */
export function NetworkSvg({ data, layout, playing, onActivate, match, testId }: {
  data: SupplyChainResponse;
  layout: Layout;
  playing: boolean;
  onActivate: (n: LaidNode) => void;
  /** Exchange ids that match the shared filters; others are dimmed. Null when no filter is active. */
  match?: ReadonlySet<string> | null;
  testId?: string;
}) {
  const uid = useId().replace(/[:]/g, "");
  const [hover, setHover] = useState<string | null>(null);
  // Re-measure labels once the web fonts have loaded (the first pass may measure the fallback face).
  const [, setFontsReady] = useState(false);
  useEffect(() => { let live = true; document.fonts?.ready.then(() => { if (live) setFontsReady(true); }); return () => { live = false; }; }, []);
  const fs = layout.compact ? { title: 12, sub: 11 } : { title: 12.5, sub: 11.5 };
  const fontTitle = `600 ${fs.title}px "Fira Sans", system-ui, sans-serif`;
  const fontSub = `400 ${fs.sub}px "Fira Sans", system-ui, sans-serif`;
  const fontCode = `600 9.5px "Fira Sans", system-ui, sans-serif`;
  const lit = useMemo(() => (hover ? connected(layout, hover) : null), [layout, hover]);
  const hovered = hover ? layout.byId[hover] : null;
  const total = data.total;
  const unit: DisplayUnit = data.display_unit ?? "kg";
  const gateName = data.gate_label ?? "Factory gate";
  const out = (ln: LaidNode) => !!match && ln.node.kind !== "hub" && ln.node.kind !== "gate" && !ln.members.some((m) => match.has(m));
  const pat = (cls: string | null, synthetic: boolean) => {
    if (synthetic) return `url(#${uid}-SYN)`;
    if (cls === "INDIAN_PRIMARY") return "var(--dye-ip)";
    if (cls === "INDIAN_ADAPTED") return `url(#${uid}-IA)`;
    if (cls === "GLOBAL_PROXY") return `url(#${uid}-GP)`;
    return "var(--chart-bar-2)";
  };
  return (
    <div className={s.canvas} style={{ width: layout.width, height: layout.height }} data-testid={testId}>
      <svg width={layout.width} height={layout.height} viewBox={`0 0 ${layout.width} ${layout.height}`} className={s.svg}
        role="group" aria-label={`${data.network_kind ?? "Supply-chain network"} for ${data.scenario_name}. ${layout.nodes.length} steps; link width is the CO2e carried.`}>
        <defs>
          <pattern id={`${uid}-IA`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(135)">
            <rect width="6" height="6" fill="var(--dye-ia-tint)" /><rect width="3" height="6" fill="var(--dye-ia)" />
          </pattern>
          <pattern id={`${uid}-GP`} width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="4" height="4" fill="var(--dye-gp-tint)" /><circle cx="2" cy="2" r="1.25" fill="var(--dye-gp)" />
          </pattern>
          <pattern id={`${uid}-SYN`} width="5" height="5" patternUnits="userSpaceOnUse">
            <rect width="5" height="5" fill="var(--dye-syn-tint)" /><path d="M0 5L5 0M0 0L5 5" stroke="var(--dye-syn)" strokeWidth="1.2" />
          </pattern>
        </defs>
        <g className={s.links}>
          {layout.links.map((l) => {
            const on = (!lit || (lit.has(l.source) && lit.has(l.target))) && !(layout.byId[l.source] && out(layout.byId[l.source]));
            return (
              <path key={l.id} d={l.path} className={`${s.link} ${l.ghost ? s.linkGhost : ""} ${on ? "" : s.dim} ${lit && on ? s.linkLit : ""}`}
                strokeWidth={l.width} pathLength={l.ghost ? undefined : 1} style={{ animationDelay: `${l.col * 90}ms` }} />
            );
          })}
        </g>
        {playing && (
          <g className={s.particles} aria-hidden="true">
            {layout.links.flatMap((l) => {
              const n = particleCount(l, total);
              const dur = Math.min(6, Math.max(2.4, l.length / 70));
              const on = !lit || (lit.has(l.source) && lit.has(l.target));
              const r = Math.min(2.8, Math.max(1.5, l.width * 0.26));
              return Array.from({ length: n }, (_, i) => (
                <circle key={`${l.id}-${i}`} r={r} className={`${l.width >= 5 ? s.dotLight : s.dotDark} ${on ? "" : s.dim}`}>
                  <animateMotion dur={`${dur.toFixed(2)}s`} repeatCount="indefinite" begin={`${(-(i * dur) / n).toFixed(2)}s`} path={l.path} />
                </circle>
              ));
            })}
          </g>
        )}
        <g>
          {layout.nodes.map((ln) => {
            const n = ln.node;
            const ghost = n.status === "EXCLUDED" || n.status === "UNRESOLVED" || ln.synthetic === "ghosts";
            const on = (!lit || lit.has(ln.id)) && !out(ln);
            const { title, line2 } = nodeTitle(n, ln.synthetic, total, { gateLabel: gateName, unit });
            const isHub = n.kind === "hub" || n.kind === "gate";
            const code = !isHub && !ghost ? provCode(n.provenance_class) : "";
            // Narrow nodes drop the kind icon (the title already says "Sea freight" or names the material) to keep text room.
            const showIcon = ln.w >= 160 || n.kind === "gate";
            const textX = showIcon ? (isHub ? 34 : 46) : (isHub ? 12 : 24);
            const rowW = ln.w - textX - 10;
            // The provenance code joins the title line only when the title still fits beside it; otherwise the second line.
            const codeW = code ? textWidth(code, fontCode, 0.3) + 8 : 0;
            const codeOnTitle = !!code && textWidth(title, fontTitle) + codeW <= rowW;
            const titleW = rowW - (codeOnTitle ? codeW : 0);
            const subW = rowW - (code && !codeOnTitle ? codeW : 0);
            // Compact: one line each. Full size: whichever line overflows (title first) may take a second line.
            const tLines = layout.compact ? [fitText(title, titleW, fontTitle)] : wrapText(title, titleW, fontTitle, 2);
            const sLines = layout.compact || tLines.length > 1 ? [fitText(line2, subW, fontSub)] : wrapText(line2, subW, fontSub, 2);
            const lineT = fs.title + 2.5;
            const lineS = fs.sub + 2.5;
            const top = (ln.h - (tLines.length * lineT + sLines.length * lineS)) / 2;
            const yT = (i: number) => top + i * lineT + fs.title * 0.86;
            const yS = (i: number) => top + tLines.length * lineT + i * lineS + fs.sub * 0.9;
            const v = valueLine(n, total, unit);
            const label = `${n.kind === "gate" ? gateName : n.label}: ${v}${n.provenance_class ? `, ${PROVENANCE[n.provenance_class as "GLOBAL_PROXY"]?.label ?? n.provenance_class}` : ""}${n.region_label ? `, ${n.region_label}` : ""}. ${ln.synthetic === "group" ? "Press Enter to show these inputs." : "Press Enter for the evidence."}`;
            const icon = n.kind === "freight" ? (n.mode ?? "road") : n.kind === "gate" ? "gate" : n.kind === "hub" ? "hub" : n.kind === "energy" ? "energy" : n.kind === "component" ? "component" : "material";
            return (
              <g key={ln.id} transform={`translate(${(ln.x - ln.w / 2).toFixed(1)},${(ln.y - ln.h / 2).toFixed(1)})`}
                className={`${s.node} ${s[`k_${n.kind}`] ?? ""} ${ghost ? s.ghost : ""} ${n.status === "UNRESOLVED" ? s.unresolved : ""} ${on ? "" : s.dim} ${hover === ln.id ? s.nodeHover : ""}`}
                tabIndex={0} role="button" aria-label={label} data-node={ln.id}
                onMouseEnter={() => setHover(ln.id)} onMouseLeave={() => setHover((h) => (h === ln.id ? null : h))}
                onFocus={() => setHover(ln.id)} onBlur={() => setHover((h) => (h === ln.id ? null : h))}
                onClick={() => onActivate(ln)}
                onKeyDown={(e: { key: string; preventDefault(): void }) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onActivate(ln); } }}>
                <g className={s.enter} style={{ animationDelay: `${ln.col * 90 + 60}ms` }}>
                <rect className={s.box} width={ln.w} height={ln.h} rx={n.kind === "gate" ? 14 : 10} />
                {!isHub && !ghost && <rect className={s.swatch} x={8} y={8} width={8} height={ln.h - 16} rx={2.5} fill={pat(n.provenance_class, data.synthetic)} />}
                {!isHub && ghost && <rect className={s.swatchGhost} x={8} y={8} width={8} height={ln.h - 16} rx={2.5} />}
                {showIcon && (
                  <g transform={`translate(${isHub ? 12 : 24},${n.kind === "gate" ? 12 : (ln.h - 16) / 2})`} className={s.icon}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <use href={`#hv-icon-${icon}`} />
                    </svg>
                  </g>
                )}
                {n.kind === "gate" ? (
                  <>
                    <text x={34} y={25} className={s.title}>{fitText(title, ln.w - 44, fontTitle)}</text>
                    <text x={12} y={ln.h - 13} className={s.gateValue}>{unit === "t" ? fmtNum(n.throughput / 1000, n.throughput >= 10000 ? 1 : 2) : fmtNum(n.throughput, 1)}<tspan className={s.gateUnit} dx={4}>{unit === "t" ? "t CO₂e" : "kg CO₂e"}</tspan></text>
                  </>
                ) : (
                  <>
                    <text className={s.title}>{tLines.map((t, i) => <tspan key={i} x={textX} y={yT(i)}>{t}</tspan>)}</text>
                    <text className={s.sub}>{sLines.map((t, i) => <tspan key={i} x={textX} y={yS(i)}>{t}</tspan>)}</text>
                  </>
                )}
                {code && <text x={ln.w - 9} y={codeOnTitle ? yT(0) : yS(0)} textAnchor="end" className={s.code}>{code}</text>}
                </g>
              </g>
            );
          })}
        </g>
      </svg>
      {hovered && (
        <div className={s.tip} role="presentation" style={placeTip(layout, hovered.id, 280, tipHeight(hovered.node))}>
          <b>{hovered.node.kind === "gate" ? gateName : hovered.node.label}</b>
          <dl>
            {hovered.node.value !== null && hovered.node.kind !== "hub" && hovered.node.kind !== "gate" && <><dt>Own contribution</dt><dd>{unit === "t" ? `${fmtMass(hovered.node.value, unit)} CO₂e` : `${fmtNum(hovered.node.value, 3)} kg CO₂e`}</dd></>}
            {hovered.node.status !== "EXCLUDED" && hovered.node.status !== "UNRESOLVED" && <><dt>{hovered.node.kind === "gate" ? (data.gate_label ? "Total" : "Core total") : "Carried onward"}</dt><dd>{unit === "t" ? fmtMass(hovered.node.throughput, unit) : `${fmtNum(hovered.node.throughput, 2)} kg`} ({fmtPct(total ? hovered.node.throughput / total : 0)})</dd></>}
            {hovered.node.provenance_class && <><dt>Provenance</dt><dd>{PROVENANCE[hovered.node.provenance_class as "GLOBAL_PROXY"]?.label ?? hovered.node.provenance_class}</dd></>}
            <dt>Where</dt><dd>{hovered.node.region_label}</dd>
            {hovered.node.data_status && <><dt>Data</dt><dd>{humanise(hovered.node.data_status)}</dd></>}
            {hovered.node.reason && (hovered.node.status !== "HUB") && <><dt>Note</dt><dd>{truncate(hovered.node.reason, 220)}</dd></>}
          </dl>
        </div>
      )}
    </div>
  );
}

/** Hidden icon symbols referenced by the network nodes (one copy per page). */
export function IconSymbols() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        {["material", "component", "energy", "sea", "road", "rail", "hub", "gate"].map((k) => (
          <symbol key={k} id={`hv-icon-${k}`} viewBox="0 0 16 16">
            <g>{iconPath(k)}</g>
          </symbol>
        ))}
      </defs>
    </svg>
  );
}

function iconPath(k: string) {
  // Same drawings as the shared Icon set, inlined so the network SVG can reference them with <use>.
  switch (k) {
    case "material": return <><path d="M8 1.9l5.4 3v6.2L8 14.1l-5.4-3V4.9z" /><path d="M2.6 4.9L8 8l5.4-3.1M8 8v6.1" /></>;
    case "component": return <><rect x="4" y="4" width="8" height="8" rx="1.5" /><path d="M6.2 2v2M9.8 2v2M6.2 12v2M9.8 12v2M2 6.2h2M2 9.8h2M12 6.2h2M12 9.8h2" /></>;
    case "energy": return <path d="M9.2 1.8L3.8 9.1h3.6l-.9 5.1 5.6-7.4H8.4z" />;
    case "sea": return <><path d="M2 10.4h12l-1.7 3.2H3.7z" /><path d="M4.2 10.4V7.2h7.6v3.2M7 7.2V4.6h2v2.6" /></>;
    case "road": return <><path d="M1.8 4.4h7.6v6.7H1.8zM9.4 7h2.7l2.1 2.4v1.7H9.4" /><circle cx="4.6" cy="12.2" r="1.3" /><circle cx="11.6" cy="12.2" r="1.3" /></>;
    case "rail": return <><rect x="3.2" y="2.4" width="9.6" height="9.4" rx="1.6" /><path d="M3.2 7.4h9.6M5.2 14l1.4-2.2M10.8 14l-1.4-2.2" /></>;
    case "hub": return <path d="M2 14V7.6l3.8 2.4V7.6l3.8 2.4V3h4.4v11zM2 14h12" />;
    default: return <><path d="M4 14.2V2.2" /><path d="M4 2.8h7.6l-1.9 2.9 1.9 2.8H4" /></>;
  }
}

/** Container: fetches the network for the current study and scenario, frames it, and wires drill-downs. */
export function SupplyChainWeb({ compact = false, match = null, testId = "supply-chain" }: { compact?: boolean; match?: ReadonlySet<string> | null; testId?: string }) {
  const wb = useWorkbench();
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [ref, width] = useWidth<HTMLDivElement>();
  const key = wb.studyId && wb.scenarioId ? `supplychain:${wb.studyId}:${wb.scenarioId}:${wb.versionId ?? ""}` : null;
  const q = useQuery(key, (sig) => api.supplyChain(wb.studyId!, wb.scenarioId!, wb.versionId ?? undefined, sig));
  const data = q.data;
  useEffect(() => setExpanded(new Set()), [key]);
  const layout = useMemo(() => (data && width > 0 ? buildLayout(data, { width: Math.max(width, 320), compact, expanded }) : null), [data, width, compact, expanded]);

  const activate = useCallback((ln: LaidNode) => {
    const n = ln.node;
    if (ln.synthetic) { setExpanded((cur) => new Set([...cur, n.target ?? ""])); return; }
    if (n.exchange_id) { wb.openDrill({ kind: "exchange", id: n.exchange_id }); return; }
    if (n.kind === "gate" && wb.calc.data) { wb.openDrill({ kind: "total", id: wb.calc.data.run_id }); return; }
    if (STAGE_OF_HUB[n.id]) { wb.openDrill({ kind: "stage", id: STAGE_OF_HUB[n.id] }); return; }
    if (n.id.startsWith("HUB:")) wb.openDrill({ kind: "group", id: n.id.slice(4) });
  }, [wb]);

  const rows = useMemo(() => (data ? [...data.nodes].sort((a, b) => b.throughput - a.throughput) : []), [data]);
  const byId = useMemo(() => Object.fromEntries((data?.nodes ?? []).map((n) => [n.id, n])), [data]);
  const cols: Column<SupplyChainNode>[] = [
    { key: "label", header: "Step", value: (n) => (n.kind === "gate" ? "Factory gate" : n.label) },
    { key: "kind", header: "Type", value: (n) => (n.kind === "freight" ? MODE_NAME[n.mode ?? "road"] : humanise(n.kind)) },
    { key: "region_label", header: "Where" },
    { key: "value", header: "Own contribution", unit: "kg CO₂e", align: "right", value: (n) => n.value, render: (n) => (n.value === null ? (n.status === "HUB" ? "—" : humanise(n.status).toLowerCase()) : fmtNum(n.value, 3)), nullHint: "Excluded or unresolved: not counted, never zero" },
    { key: "throughput", header: "Carried onward", unit: "kg CO₂e", align: "right", value: (n) => n.throughput, render: (n) => fmtNum(n.throughput, 3) },
    { key: "share", header: "Share of total", align: "right", value: (n) => n.share, render: (n) => fmtPct(n.share) },
    { key: "provenance_class", header: "Provenance", value: (n) => (n.provenance_class ? PROVENANCE[n.provenance_class as "GLOBAL_PROXY"]?.label ?? n.provenance_class : null), nullHint: "Process step: no own data" },
    { key: "target", header: "Feeds into", value: (n) => (n.target ? (byId[n.target]?.kind === "gate" ? "Factory gate" : byId[n.target]?.label ?? n.target) : null), nullHint: "End of the chain" },
  ];

  if (!wb.studyId) return null;
  const synthetic = data?.synthetic;
  const activeMotion = playing && !reduced;
  return (
    <ChartFrame testId={testId} title={compact ? "Supply chain" : "Supply-chain network"}
      description={data ? `Supply-chain network, ${data.scenario_name}. Each step adds its own contribution; links carry the accumulated kg CO2e to the factory gate.` : "Supply-chain network"}
      context={{ unit: data?.unit ?? "kg CO₂e per functional unit", scenario: data?.scenario_name, boundary: "Cradle-to-gate", method: "IPCC AR6 GWP100" }}
      actions={reduced ? undefined : (
        <Button variant="secondary" size="sm" onClick={() => setPlaying((p) => !p)} ariaPressed={!playing} testId="flow-toggle"
          ariaLabel={playing ? "Pause the flow animation" : "Play the flow animation"}>
          <Icon name={playing ? "pause" : "play"} size={13} />{playing ? "Pause flow" : "Play flow"}
        </Button>
      )}
      table={data ? { columns: cols, rows, rowKey: (n) => n.id, exportName: `supply_chain_${data.study_id}_${data.scenario_id}`,
        onRowClick: (n) => { const ln = layout?.byId[n.id]; if (ln) activate(ln); else if (n.exchange_id) wb.openDrill({ kind: "exchange", id: n.exchange_id }); } } : undefined}>
      <IconSymbols />
      <div ref={ref} className={`${s.scroller} ${compact ? s.compact : ""}`}>
        {q.error ? <ErrorState error={q.error} compact title="The supply chain could not load" onRetry={q.refetch} />
          : !data || !layout ? <Skeleton lines={compact ? 6 : 10} />
          : data.nodes.length <= 2 ? <EmptyState compact title="No exchanges to draw">Add inventory exchanges to see the supply chain.</EmptyState>
          : <NetworkSvg key={`${data.scenario_id}:${data.version_id}:${compact}`} data={data} layout={layout} playing={activeMotion} onActivate={activate} match={match} testId={`${testId}-svg`} />}
      </div>
      {data && (
        <div className={s.legend}>
          <span className={s.legendItem}><span className={`${s.key} ${s.keyGP}`} />Global Proxy</span>
          <span className={s.legendItem}><span className={`${s.key} ${s.keyIA}`} />Indian Adapted</span>
          <span className={s.legendItem}><span className={`${s.key} ${s.keyIP}`} />Indian Primary</span>
          {synthetic && <span className={s.legendItem}><span className={`${s.key} ${s.keySYN}`} />Synthetic</span>}
          <span className={s.legendItem}><span className={`${s.key} ${s.keyGhost}`} />Excluded or unresolved (no value)</span>
          <span className={s.legendItem}><span className={s.keyLink} />Link width: kg CO₂e carried</span>
          {data.inactive.length > 0 && !compact && (
            <span className={s.legendNote} title={data.inactive.map((i) => `${i.exchange_id} ${i.label}`).join("\n")}>
              Not in this scenario: {data.inactive.map((i) => i.exchange_id).join(", ")}
            </span>
          )}
          {!data.reconciles && <span className={s.legendWarn}>The gate does not reconcile to the total; report this.</span>}
        </div>
      )}
    </ChartFrame>
  );
}
