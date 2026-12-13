// ProvenanceBadge, SourceBadge and StatusLabel — never colour alone: each pairs colour with texture/glyph and text.
import { provMeta } from "../lib/provenance";
import s from "./badges.module.css";

const PROV_CLASS: Record<string, string> = { INDIAN_PRIMARY: s.ip, INDIAN_ADAPTED: s.ia, GLOBAL_PROXY: s.gp, SYNTHETIC: s.syn };

/**
 * Provenance class chip. `value` is INDIAN_PRIMARY | INDIAN_ADAPTED | GLOBAL_PROXY | SYNTHETIC; null renders "Unresolved".
 * Example: <ProvenanceBadge value="INDIAN_ADAPTED" />
 */
export function ProvenanceBadge({ value, compact, title }: { value: string | null | undefined; compact?: boolean; title?: string }) {
  const m = provMeta(value);
  if (!m) {
    return (
      <span className={`${s.prov} ${s.unresolved}`} title={title ?? "No provenance class: the exchange is unresolved and excluded from totals."}>
        <span className={s.swatch} aria-hidden="true" />
        <span className={s.code}>UNR</span>
        {!compact && <span className={s.label}>Unresolved</span>}
      </span>
    );
  }
  return (
    <span className={`${s.prov} ${PROV_CLASS[m.key]}`} title={title ?? `${m.label} (${m.texture}): ${m.definition}`} data-prov={m.key}>
      <span className={s.swatch} aria-hidden="true" />
      <span className={s.code}>{m.code}</span>
      {!compact ? <span className={s.label}>{m.label}</span> : <span className="sr-only">{m.label}</span>}
    </span>
  );
}

/** Source register chip. Clicking calls `onOpen` (the app opens the source drill-down). */
export function SourceBadge({ id, title, onOpen, user }: { id: string; title?: string; onOpen?: (id: string) => void; user?: boolean }) {
  return (
    <button type="button" className={`${s.source} ${user ? s.sourceUser : ""}`} title={title ?? `Open source ${id}`} onClick={() => onOpen?.(id)} data-source={id}>
      <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true"><path d="M1 1h5l3 3v7H1z" fill="none" stroke="currentColor" strokeWidth="1.2" /><path d="M6 1v3h3" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>
      {id}
    </button>
  );
}

type Tone = "pass" | "warn" | "fail" | "info" | "stale" | "neutral";

const TONES: Record<string, [Tone, string, string]> = {
  PASS: ["pass", "✓", "Pass"], WARN: ["warn", "!", "Warning"], FAIL: ["fail", "✕", "Fail"], INFO: ["info", "i", "Info"],
  SUCCEEDED: ["pass", "✓", "Succeeded"], PARTIAL: ["warn", "!", "Partial"], FAILED: ["fail", "✕", "Failed"],
  QUEUED: ["info", "…", "Queued"], RUNNING: ["info", "…", "Running"], STALE: ["stale", "↻", "Stale"],
  INCLUDED: ["pass", "✓", "Included"], EXCLUDED: ["neutral", "–", "Excluded"], UNRESOLVED: ["fail", "?", "Unresolved"], INACTIVE: ["neutral", "○", "Inactive"],
  DRAFT: ["neutral", "✎", "Draft"], IN_REVIEW: ["info", "◐", "In review"], FINAL: ["pass", "✓", "Final"],
  SOURCED: ["neutral", "§", "Sourced"], ASSUMPTION: ["warn", "≈", "Assumption"], SYNTHETIC: ["fail", "S", "Synthetic"],
  OPEN: ["warn", "!", "Open"], RESOLVED: ["pass", "✓", "Resolved"], MATCHED: ["pass", "✓", "Matched"], NOT_COMPARABLE: ["fail", "✕", "Not comparable"],
  GAP_EXPLAINED: ["warn", "!", "Gap explained"], OK: ["pass", "✓", "OK"], ARCHIVED: ["neutral", "▫", "Archived"],
  HIGH: ["pass", "▲", "High"], MEDIUM: ["info", "■", "Medium"], LOW: ["warn", "▼", "Low"],
};

/**
 * Inspection-stamp status label. Known statuses get a glyph, border style and plain-language word.
 * Example: <StatusLabel status="WARN" />, <StatusLabel status="STALE" label="Stale: version 1" />
 */
export function StatusLabel({ status, label, size, title }: { status: string; label?: string; size?: "md" | "lg"; title?: string }) {
  const [tone, glyph, word] = TONES[status] ?? ["neutral", "•", status.replace(/_/g, " ").toLowerCase()];
  return (
    <span className={`${s.stamp} ${s[tone]} ${size === "lg" ? s.lg : ""}`} title={title} data-status={status}>
      <span className={s.glyph} aria-hidden="true"><span>{glyph}</span></span>
      {label ?? word}
    </span>
  );
}
