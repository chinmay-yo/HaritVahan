// Domain-neutral line icons (16 × 16 grid, 1.6 px stroke). Decorative by default; pass `label` when an icon stands alone.
import type { ReactNode } from "react";

const P: Record<string, ReactNode> = {
  overview: <><rect x="2" y="2" width="5" height="5" rx="1.2" /><rect x="9" y="2" width="5" height="5" rx="1.2" /><rect x="2" y="9" width="5" height="5" rx="1.2" /><rect x="9" y="9" width="5" height="5" rx="1.2" /></>,
  studies: <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" />,
  inventory: <><path d="M6 4h8M6 8h8M6 12h8" /><circle cx="2.8" cy="4" r=".6" fill="currentColor" /><circle cx="2.8" cy="8" r=".6" fill="currentColor" /><circle cx="2.8" cy="12" r=".6" fill="currentColor" /></>,
  provenance: <><path d="M8 2l6 3-6 3-6-3z" /><path d="M2 8.4l6 3 6-3" /><path d="M2 11.4l6 3 6-3" /></>,
  scenarios: <><path d="M2.5 4h11M2.5 8h11M2.5 12h11" /><circle cx="6" cy="4" r="1.6" fill="var(--sheet, #fff)" /><circle cx="10.5" cy="8" r="1.6" fill="var(--sheet, #fff)" /><circle cx="5" cy="12" r="1.6" fill="var(--sheet, #fff)" /></>,
  results: <><path d="M2 13.5h12" /><rect x="3" y="8" width="2.4" height="5.5" rx=".6" /><rect x="6.8" y="3.5" width="2.4" height="10" rx=".6" /><rect x="10.6" y="9.5" width="2.4" height="4" rx=".6" /></>,
  validation: <><path d="M8 1.8l5 2v4.1c0 3-2.1 5.2-5 6.3-2.9-1.1-5-3.3-5-6.3V3.8z" /><path d="M5.6 8.1l1.7 1.7 3.1-3.3" /></>,
  methodology: <><path d="M4 1.8h5.2L12.2 5v9.2H4z" /><path d="M9 1.8V5h3.2M6 8.3h4.2M6 10.8h4.2" /></>,
  network: <><circle cx="3.2" cy="4" r="1.6" /><circle cx="3.2" cy="12" r="1.6" /><circle cx="8.4" cy="8" r="1.8" /><circle cx="13.2" cy="8" r="1.4" /><path d="M4.6 4.9l2.3 1.9M4.6 11.1l2.3-1.9M10.2 8h1.6" /></>,
  material: <><path d="M8 1.9l5.4 3v6.2L8 14.1l-5.4-3V4.9z" /><path d="M2.6 4.9L8 8l5.4-3.1M8 8v6.1" /></>,
  component: <><rect x="4" y="4" width="8" height="8" rx="1.5" /><path d="M6.2 2v2M9.8 2v2M6.2 12v2M9.8 12v2M2 6.2h2M2 9.8h2M12 6.2h2M12 9.8h2" /></>,
  energy: <path d="M9.2 1.8L3.8 9.1h3.6l-.9 5.1 5.6-7.4H8.4z" />,
  sea: <><path d="M2 10.4h12l-1.7 3.2H3.7z" /><path d="M4.2 10.4V7.2h7.6v3.2M7 7.2V4.6h2v2.6" /></>,
  road: <><path d="M1.8 4.4h7.6v6.7H1.8zM9.4 7h2.7l2.1 2.4v1.7H9.4" /><circle cx="4.6" cy="12.2" r="1.3" fill="var(--sheet, #fff)" /><circle cx="11.6" cy="12.2" r="1.3" fill="var(--sheet, #fff)" /></>,
  rail: <><rect x="3.2" y="2.4" width="9.6" height="9.4" rx="1.6" /><path d="M3.2 7.4h9.6M5.2 14l1.4-2.2M10.8 14l-1.4-2.2" /></>,
  hub: <path d="M2 14V7.6l3.8 2.4V7.6l3.8 2.4V3h4.4v11zM2 14h12" />,
  gate: <><path d="M4 14.2V2.2" /><path d="M4 2.8h7.6l-1.9 2.9 1.9 2.8H4" /></>,
  search: <><circle cx="7" cy="7" r="4.6" /><path d="M10.4 10.4L14 14" /></>,
  plus: <path d="M8 3v10M3 8h10" />,
  upload: <path d="M8 10.8V2.8M4.8 6L8 2.8 11.2 6M2.8 13.2h10.4" />,
  download: <path d="M8 2.8v8M4.8 7.6L8 10.8l3.2-3.2M2.8 13.2h10.4" />,
  check: <path d="M3.4 8.6l3 3 6.2-7.2" />,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  chevronRight: <path d="M6 3.4L10.6 8 6 12.6" />,
  chevronLeft: <path d="M10 3.4L5.4 8 10 12.6" />,
  chevronDown: <path d="M3.4 6L8 10.6 12.6 6" />,
  arrowRight: <path d="M2.8 8h10.4M9 3.8L13.2 8 9 12.2" />,
  play: <path d="M5 3.2v9.6L12.4 8z" fill="currentColor" />,
  pause: <path d="M5.2 3.4v9.2M10.8 3.4v9.2" strokeWidth="2.2" />,
  info: <><circle cx="8" cy="8" r="6.2" /><path d="M8 7.2v4.1M8 4.8v.1" /></>,
  warning: <><path d="M8 2.2l6.2 11.2H1.8z" /><path d="M8 6.6v3.2M8 11.6v.1" /></>,
  moon: <path d="M13 9.6A5.5 5.5 0 0 1 6.4 3a5.6 5.6 0 1 0 6.6 6.6z" fill="currentColor" stroke="none" />,
  sun: <><circle cx="8" cy="8" r="3" fill="currentColor" stroke="none" /><path d="M8 1.4v1.5M8 13.1v1.5M1.4 8h1.5M13.1 8h1.5M3.3 3.3l1.1 1.1M11.6 11.6l1.1 1.1M3.3 12.7l1.1-1.1M11.6 4.4l1.1-1.1" /></>,
  file: <><path d="M4 1.8h5.2L12.2 5v9.2H4z" /><path d="M9 1.8V5h3.2" /></>,
  layers: <><path d="M8 2l6 3-6 3-6-3z" /><path d="M2 8.4l6 3 6-3" /></>,
  // cars module: section icon and powertrain glyphs
  car: <><path d="M2.4 10.8V8.6l1.4-3.2a1.6 1.6 0 0 1 1.5-1h5.4a1.6 1.6 0 0 1 1.5 1l1.4 3.2v2.2" /><path d="M1.8 10.8h12.4M3.4 8.4h9.2" /><circle cx="4.9" cy="11.8" r="1.3" fill="var(--sheet, #fff)" /><circle cx="11.1" cy="11.8" r="1.3" fill="var(--sheet, #fff)" /></>,
  plug: <><path d="M5.8 1.8v3M10.2 1.8v3" /><path d="M3.8 4.8h8.4v2.4a4.2 4.2 0 0 1-8.4 0z" /><path d="M8 11.4v2.8" /></>,
  pump: <><path d="M3 14.2V3.2A1.4 1.4 0 0 1 4.4 1.8h4.2A1.4 1.4 0 0 1 10 3.2v11" /><path d="M2 14.2h9M3 6.6h7" /><path d="M10 5.2l2.4 1.6v5a1 1 0 0 0 2 0V5.6L12.8 4" /></>,
  hybrid: <><path d="M8.6 1.8L4.4 8h3.2l-.8 6.2L11.6 7.6H8.2z" /><path d="M13.6 3.2c-1.2.4-2 1.4-2 2.6" /></>,
  cylinder: <><rect x="4.6" y="3.6" width="6.8" height="10.6" rx="3" /><path d="M6.6 3.6V1.8h2.8v1.8M4.6 8h6.8" /></>,
};

export type IconName = keyof typeof P;
export const ICON_NAMES = Object.keys(P) as IconName[];

export function Icon({ name, size = 16, label, className }: { name: IconName | string; size?: number; label?: string; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      focusable="false">
      {P[name] ?? P.info}
    </svg>
  );
}
