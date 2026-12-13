// Loading, empty, error and notice states. Errors explain what happened and how to recover; they never apologise.
import type { ReactNode } from "react";
import { Button } from "./controls";
import s from "./states.module.css";

/** Empty state: say why it is empty and offer the next action. */
export function EmptyState({ title, children, action, compact, testId }: { title: string; children?: ReactNode; action?: ReactNode; compact?: boolean; testId?: string }) {
  return (
    <div className={`${s.empty} ${compact ? s.compact : ""}`} data-testid={testId ?? "empty-state"}>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** Error state for a failed request. Shows the API's message, the error code, and a retry action. */
export function ErrorState({ error, title = "This panel could not load", onRetry, compact }: { error: unknown; title?: string; onRetry?: () => void; compact?: boolean }) {
  const e = error as Error;
  const code = (error as { code?: string } | null)?.code ?? "CLIENT_ERROR";
  return (
    <div className={`${s.error} ${compact ? s.compact : ""}`} role="alert" data-testid="error-state">
      <h3>{title}</h3>
      <p>{e?.message ?? String(error)}</p>
      <span className={s.errorCode}>{code}</span>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

/** Loading placeholder with a fixed number of lines (announced to screen readers once). */
export function Skeleton({ lines = 4, label = "Loading" }: { lines?: number; label?: string }) {
  return (
    <div className={s.skeleton} role="status" aria-live="polite" data-testid="loading-state">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: lines }, (_, i) => <div key={i} className={s.bar} style={{ width: `${92 - ((i * 17) % 40)}%` }} />)}
    </div>
  );
}

/** Inline callout for warnings and context near results. */
export function Notice({ tone = "info", children, testId }: { tone?: "info" | "warn" | "fail" | "syn"; children: ReactNode; testId?: string }) {
  const cls = { info: s.nInfo, warn: s.nWarn, fail: s.nFail, syn: s.nSyn }[tone];
  const icon = { info: "i", warn: "!", fail: "✕", syn: "S" }[tone];
  return (
    <div className={`${s.notice} ${cls}`} role={tone === "fail" ? "alert" : "note"} data-testid={testId}>
      <span className={s.noticeIcon} aria-hidden="true">{icon}</span>
      <div>{children}</div>
    </div>
  );
}

/** Convenience switch for query-backed panels. */
export function QueryBoundary<T>({ state, children, empty, loadingLines = 4, errorTitle }: {
  state: { data: T | undefined; error: Error | undefined; loading: boolean; refetch: () => void };
  children: (data: T) => ReactNode;
  empty?: (data: T) => ReactNode | null;
  loadingLines?: number;
  errorTitle?: string;
}) {
  if (state.error) return <ErrorState error={state.error} title={errorTitle} onRetry={state.refetch} />;
  if (state.data === undefined) return <Skeleton lines={loadingLines} />;
  const e = empty?.(state.data);
  if (e) return <>{e}</>;
  return <>{children(state.data)}</>;
}
