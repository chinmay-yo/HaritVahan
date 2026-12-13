// Boundary ribbon (compact) and boundary diagram (methodology). Shows included core stages, the gate, and what stays outside.
import { stageLabel } from "../../lib/format";
import { fmtNum } from "../../lib/format";
import type { Boundary as B, Bucket } from "../../services/types";
import { EXTENSION_STAGES, STAGE_ORDER, stageZeroLabel } from "./domain";
import s from "./common.module.css";

export function BoundaryRibbon({ boundary, stageValues, onStage }: { boundary: B; stageValues?: Bucket[]; onStage?: (key: string) => void }) {
  const val = (k: string) => stageValues?.find((b) => b.key === k);
  return (
    <div className={s.ribbon} data-testid="boundary-ribbon">
      <ol className={s.ribbonStages} aria-label="Core cradle-to-gate stages, in order">
        {STAGE_ORDER.filter((k) => boundary.included_stages.includes(k)).map((k, i) => {
          const b = val(k);
          const zero = b && b.value === 0 ? stageZeroLabel(b.note) : null;
          const inner = (
            <>
              <span className={s.ribbonNo}>{i + 1}</span>
              <span className={s.ribbonName}>{stageLabel(k)}</span>
              {b && <span className={`${s.ribbonVal} ${zero ? s.ribbonValNote : ""}`}>{zero ?? fmtNum(b.value, 1)}</span>}
            </>
          );
          return (
            <li key={k}>
              {onStage ? <button type="button" className={s.ribbonStage} onClick={() => onStage(k)} title={b?.note ?? undefined}>{inner}</button>
                : <span className={s.ribbonStage} title={b?.note ?? undefined}>{inner}</span>}
            </li>
          );
        })}
      </ol>
      <div className={s.ribbonGate} aria-label="Factory gate"><span className={s.gateLabel}>Factory gate</span></div>
      <ul className={s.ribbonOut} aria-label="Outside the core boundary">
        {EXTENSION_STAGES.map((k) => (
          <li key={k} className={s.outStage}>
            {stageLabel(k)}
            {k === "END_OF_LIFE" && boundary.eol_extension_available && <span className={s.outNote}> (separate extension)</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Larger diagram for the methodology page: flows from extraction to gate, with excluded phases drawn outside a dashed line. */
export function BoundaryDiagram({ boundary }: { boundary: B }) {
  const core = STAGE_ORDER.filter((k) => boundary.included_stages.includes(k));
  const W = 1100, H = 206, x0 = 20, boxW = 132, gap = 26, y = 76, h = 58;
  const gateX = x0 + core.length * (boxW + gap) - gap / 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="bd-title bd-desc" className={s.diagram} data-testid="boundary-diagram">
      <title id="bd-title">System boundary: cradle-to-gate</title>
      <desc id="bd-desc">{`Included: ${core.map(stageLabel).join(", ")}. Outside the core result: use phase, maintenance and end of life (end of life is available as a separate extension). Gate: ${boundary.gate_description}.`}</desc>
      <rect x={x0 - 10} y={y - 34} width={gateX - x0 + 10} height={h + 68} rx="4" className={s.dgCore} />
      <text x={x0} y={y - 16} className={s.dgCaption}>Core result: cradle-to-gate GWP100</text>
      {core.map((k, i) => {
        const bx = x0 + i * (boxW + gap);
        return (
          <g key={k}>
            <rect x={bx} y={y} width={boxW} height={h} rx="3" className={s.dgBox} />
            <text x={bx + 10} y={y + 22} className={s.dgNo}>{i + 1}</text>
            <foreignObject x={bx + 24} y={y + 8} width={boxW - 30} height={h - 12}>
              <div className={s.dgLabel}>{stageLabel(k)}</div>
            </foreignObject>
            {i < core.length - 1 && <path d={`M${bx + boxW + 3},${y + h / 2} h${gap - 8}`} className={s.dgArrow} markerEnd="url(#bd-arrow)" />}
          </g>
        );
      })}
      <line x1={gateX} x2={gateX} y1={18} y2={H - 6} className={s.dgGate} />
      <text x={gateX - 8} y={14} textAnchor="end" className={s.dgCaption}>Factory gate</text>
      {EXTENSION_STAGES.map((k, i) => {
        const bx = gateX + 22 + i * 0;
        const by = 22 + i * 60;
        return (
          <g key={k}>
            <rect x={bx} y={by} width={W - bx - 10} height={42} rx="3" className={s.dgOut} />
            <text x={bx + 12} y={by + 18} className={s.dgOutLabel}>{stageLabel(k)}</text>
            <text x={bx + 12} y={by + 33} className={s.dgOutNote}>{k === "END_OF_LIFE" && boundary.eol_extension_available ? "Separate extension, never added to the core total" : "Outside the core boundary"}</text>
          </g>
        );
      })}
      <defs>
        <marker id="bd-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" className={s.dgArrowHead} /></marker>
      </defs>
    </svg>
  );
}
