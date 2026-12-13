// Compact P5–P95 strip with median (dot) and deterministic total (diamond).
import { fmtNum } from "../../lib/format";
import { niceDomain } from "../../lib/scale";
import s from "./common.module.css";

export function IntervalStrip({ p5, median, p95, deterministic, domain }: { p5: number; median: number; p95: number; deterministic: number; domain?: [number, number] }) {
  const [lo, hi] = domain ?? niceDomain(Math.min(p5, deterministic) * 0.97, Math.max(p95, deterministic) * 1.03, 4);
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <div className={s.interval} role="img" aria-label={`Median ${fmtNum(median, 1)}, 5th percentile ${fmtNum(p5, 1)}, 95th percentile ${fmtNum(p95, 1)}, deterministic ${fmtNum(deterministic, 1)}`} data-testid="interval-strip">
      <span className={s.ivTrack} />
      <span className={s.ivWhisker} style={{ left: x(p5), width: `calc(${x(p95)} - ${x(p5)})` }} />
      <span className={s.ivDet} style={{ left: x(deterministic) }} title={`Deterministic ${fmtNum(deterministic, 2)}`} />
      <span className={s.ivMedian} style={{ left: x(median) }} title={`Median ${fmtNum(median, 2)}`} />
      <span className={s.ivLabel} style={{ left: x(p5) }}>P5 {fmtNum(p5, 1)}</span>
      <span className={s.ivLabel} style={{ left: x(p95) }}>P95 {fmtNum(p95, 1)}</span>
    </div>
  );
}
