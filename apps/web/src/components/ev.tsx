// EV moments (decorative, hand-built, no libraries): a charging splash on first load, a 3D battery pack whose cells are
// dyed by the result's provenance mix, and a road scene for the Cars section that shows where the charge comes from.
// Everything here only displays values it is given; nothing calculates. All motion stops under prefers-reduced-motion.
import { useEffect, useState } from "react";
import s from "./ev.module.css";

function splashWanted(): boolean {
  try {
    if (typeof window === "undefined" || navigator.webdriver) return false;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    if (window.sessionStorage.getItem("hv-splash")) return false;
    window.sessionStorage.setItem("hv-splash", "1");
    return true;
  } catch {
    return false;
  }
}

/** A short charging animation the first time the workbench opens in a tab. It never blocks clicks. */
export function ChargeSplash() {
  const [show, setShow] = useState(splashWanted);
  useEffect(() => {
    if (!show) return undefined;
    const t = window.setTimeout(() => setShow(false), 2300);
    return () => window.clearTimeout(t);
  }, [show]);
  if (!show) return null;
  return (
    <div className={s.splash} aria-hidden="true" data-testid="charge-splash">
      <div className={s.splashInner}>
        <svg className={s.splashBattery} viewBox="0 0 220 104" width="220" height="104">
          <defs>
            <linearGradient id="hv-splash-charge" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="var(--energy)" />
              <stop offset="1" stopColor="var(--energy-2)" />
            </linearGradient>
          </defs>
          <rect x="4" y="4" width="196" height="96" rx="18" fill="none" stroke="var(--ink)" strokeWidth="5" />
          <rect x="203" y="34" width="13" height="36" rx="4" fill="var(--ink)" />
          <rect className={s.splashFill} x="14" y="14" width="176" height="76" rx="10" fill="url(#hv-splash-charge)" />
          <path className={s.splashBolt} d="M116 18 L84 58 H106 L98 88 L134 44 H110 Z" fill="var(--sheet)" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" />
        </svg>
        <div className={s.splashWord}>HaritVahan</div>
        <div className={s.splashDeva} lang="hi">हरित वाहन</div>
        <div className={s.splashSub}>Charging the workbench</div>
      </div>
    </div>
  );
}

export interface PackMix { ip: number; ia: number; gp: number; syn: number }

const CELLS = 24;

function cellClasses(mix: PackMix): string[] {
  const order: [keyof PackMix, string][] = [["ip", s.cIP], ["ia", s.cIA], ["syn", s.cSYN], ["gp", s.cGP]];
  const total = order.reduce((a, [k]) => a + Math.max(0, mix[k]), 0) || 1;
  const counts = order.map(([k]) => (mix[k] > 0 ? Math.max(1, Math.round((mix[k] / total) * CELLS)) : 0));
  // the largest class absorbs rounding so the pack always holds exactly CELLS cells
  const big = counts.indexOf(Math.max(...counts));
  counts[big] += CELLS - counts.reduce((a, b) => a + b, 0);
  return order.flatMap(([, cls], i) => Array.from({ length: Math.max(0, counts.at(i) ?? 0) }, () => cls));
}

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

/** A slowly turning battery pack in CSS 3D; its 24 cells are dyed by the provenance shares of the result shown beside it. */
export function BatteryPack3D({ mix, testId }: { mix: PackMix; testId?: string }) {
  const cells = cellClasses(mix);
  const label = `Battery pack whose cells are dyed by where the data comes from: ${pct(mix.ip)} Indian Primary, ${pct(mix.ia)} Indian Adapted, ${pct(mix.gp)} Global Proxy${mix.syn > 0 ? `, ${pct(mix.syn)} Synthetic` : ""}.`;
  return (
    <figure className={s.packFigure} data-testid={testId}>
      <div className={s.packScene} role="img" aria-label={label}>
        <div className={s.packShadow} />
        <div className={s.pack}>
          <div className={`${s.face} ${s.top}`}>
            <div className={s.cells}>{cells.map((c, i) => <span key={i} className={`${s.cell} ${c}`} />)}</div>
            <div className={s.sweep} />
          </div>
          <div className={`${s.face} ${s.front}`}><span className={s.level} /></div>
          <div className={`${s.face} ${s.back}`} />
          <div className={`${s.face} ${s.left}`} />
          <div className={`${s.face} ${s.right}`} />
          <div className={`${s.face} ${s.bottom}`} />
        </div>
      </div>
      <figcaption className={s.packCaption}>Cells dyed by data origin</figcaption>
    </figure>
  );
}

export type ChargeSource = "today" | "decarbonising" | "solar";

/** The Cars banner: an EV on a road in perspective, charged from the grid, a greening grid or rooftop solar. */
export function EvRoadScene({ source, title, detail, testId }: { source: ChargeSource; title: string; detail?: string; testId?: string }) {
  return (
    <section className={`${s.road} ${s[`src_${source}`] ?? ""}`} data-testid={testId} aria-label={`Charging from ${title}`}>
      <div className={s.sky} aria-hidden="true">
        {source === "solar" && (
          <svg className={s.sun} viewBox="0 0 120 120" width="96" height="96">
            <g className={s.sunRays} stroke="var(--dye-ia)" strokeWidth="5" strokeLinecap="round">
              <path d="M60 6v16M60 98v16M6 60h16M98 60h16M22 22l11 11M87 87l11 11M98 22 87 33M33 87 22 98" />
            </g>
            <circle cx="60" cy="60" r="26" fill="var(--dye-ia)" />
          </svg>
        )}
        {source !== "solar" && (
          <svg className={s.pylon} viewBox="0 0 90 150" width="70" height="118">
            <g fill="none" stroke="var(--ink-2)" strokeWidth="3" strokeLinejoin="round">
              <path d="M45 6 L20 144 M45 6 L70 144 M27 104 L63 104 M32 70 L58 70 M36 40 L54 40 M27 104 L58 70 M63 104 L32 70 M32 70 L54 40 M58 70 L36 40" />
              <path d="M8 40 H82 M14 70 H76" />
            </g>
          </svg>
        )}
        {source === "decarbonising" && (
          <svg className={s.turbine} viewBox="0 0 100 160" width="74" height="118">
            <path d="M50 52 L46 156 H54 Z" fill="var(--ink-2)" />
            <g className={s.blades}>
              <path d="M50 52 L50 6 L56 48 Z M50 52 L90 76 L50 60 Z M50 52 L10 76 L46 58 Z" fill="var(--ink-2)" />
            </g>
            <circle cx="50" cy="52" r="5" fill="var(--energy)" />
          </svg>
        )}
        <svg className={s.beam} viewBox="0 0 600 120" preserveAspectRatio="none">
          <path className={s.beamPath} d="M6 56 C 200 8, 380 124, 596 117" />
          <path className={s.beamPulse} d="M6 56 C 200 8, 380 124, 596 117" />
        </svg>
      </div>
      <div className={s.ground} aria-hidden="true"><div className={s.lanes} /></div>
      <svg className={s.car} viewBox="0 0 320 130" width="300" height="122" aria-hidden="true">
        <defs>
          <linearGradient id="hv-car-body" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--energy-soft)" />
            <stop offset="1" stopColor="var(--sheet)" />
          </linearGradient>
        </defs>
        <ellipse cx="160" cy="118" rx="130" ry="8" fill="var(--ink)" opacity=".16" />
        <g className={s.carBody}>
          <path d="M22 92 C 20 72, 40 64, 70 60 L 104 34 C 112 28, 122 26, 134 26 L 206 26 C 222 26, 234 32, 246 44 L 266 62 C 290 66, 302 74, 302 90 L 300 98 L 26 98 Z"
            fill="url(#hv-car-body)" stroke="var(--harit)" strokeWidth="3" strokeLinejoin="round" />
          <path d="M112 38 C 118 34, 124 33, 132 33 L 168 33 L 168 60 L 86 60 Z" fill="var(--ink-2)" opacity=".85" />
          <path d="M176 33 L 204 33 C 216 33, 226 38, 236 48 L 248 60 L 176 60 Z" fill="var(--ink-2)" opacity=".85" />
          <rect className={s.underglow} x="74" y="92" width="170" height="6" rx="3" fill="var(--energy)" />
          <path className={s.headlight} d="M290 74 L 302 78 L 300 86 L 288 84 Z" fill="var(--energy-2)" />
          <circle className={s.port} cx="64" cy="70" r="5" fill="var(--energy)" />
          <path d="M150 70 L 141 82 H 149 L 145 92 L 157 78 H 149 Z" fill="var(--harit)" />
        </g>
        <g className={s.wheel} style={{ transformOrigin: "86px 98px" }}>
          <circle cx="86" cy="98" r="20" fill="var(--ink)" /><circle cx="86" cy="98" r="11" fill="var(--sheet)" />
          <path d="M86 87 V109 M75 98 H97 M78 90 L94 106 M94 90 L78 106" stroke="var(--ink-2)" strokeWidth="2.5" />
        </g>
        <g className={s.wheel} style={{ transformOrigin: "244px 98px" }}>
          <circle cx="244" cy="98" r="20" fill="var(--ink)" /><circle cx="244" cy="98" r="11" fill="var(--sheet)" />
          <path d="M244 87 V109 M233 98 H255 M236 90 L252 106 M252 90 L236 106" stroke="var(--ink-2)" strokeWidth="2.5" />
        </g>
      </svg>
      <div className={s.roadText}>
        <span className={s.roadLabel}>Charging from</span>
        <b className={s.roadTitle}>{title}</b>
        {detail && <span className={s.roadDetail}>{detail}</span>}
      </div>
    </section>
  );
}
