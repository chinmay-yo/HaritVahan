// Monte Carlo distribution in miniature: the histogram of runs, the middle 90% shaded, the median as a line and the
// deterministic total as a diamond. Labels are HTML so they stay crisp while the bars stretch to the card width.
import { fmtNum } from "../../lib/format";
import s from "./common.module.css";

export function DistributionStrip({ counts, edges, p5, median, p95, deterministic, unit = "kg CO₂e", testId = "distribution-strip" }: {
  counts: number[];
  edges: number[];
  p5: number;
  median: number;
  p95: number;
  deterministic: number;
  unit?: string;
  testId?: string;
}) {
  const lo = edges[0];
  const hi = edges[edges.length - 1];
  const max = Math.max(1, ...counts);
  const span = hi - lo || 1;
  const x = (v: number) => Math.min(100, Math.max(0, ((v - lo) / span) * 100));
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <figure className={s.dist} data-testid={testId}
      aria-label={`Distribution of ${total.toLocaleString("en-IN")} runs from ${fmtNum(lo, 1)} to ${fmtNum(hi, 1)} ${unit}. Median ${fmtNum(median, 1)}, middle 90% from ${fmtNum(p5, 1)} to ${fmtNum(p95, 1)}, deterministic total ${fmtNum(deterministic, 1)}.`}
      role="img">
      <div className={s.distPlot}>
        <svg className={s.distSvg} viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
          {counts.map((c, i) => {
            const x0 = x(edges[i]);
            const x1 = x(edges[i + 1]);
            const mid = (edges[i] + edges[i + 1]) / 2;
            const h = (c / max) * 39;
            return <rect key={i} x={x0} width={Math.max(0, x1 - x0)} y={40 - h} height={h} className={mid >= p5 && mid <= p95 ? s.distIn : s.distOut} />;
          })}
        </svg>
        <span className={s.distMedian} style={{ left: `${x(median)}%` }} />
        <span className={s.distDet} style={{ left: `${x(deterministic)}%` }} />
      </div>
      <div className={s.distAxis} aria-hidden="true">
        <span style={{ left: `${x(p5)}%` }}>{fmtNum(p5, 1)}</span>
        <span style={{ left: `${x(p95)}%` }}>{fmtNum(p95, 1)}</span>
      </div>
      <figcaption className={s.distKey}>
        <span><i className={s.keyBand} />Middle 90% of runs</span>
        <span><i className={s.keyMedian} />Median</span>
        <span><i className={s.keyDet} />Deterministic {fmtNum(deterministic, 1)}</span>
      </figcaption>
    </figure>
  );
}
