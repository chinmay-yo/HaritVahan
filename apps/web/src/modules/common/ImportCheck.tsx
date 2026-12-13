// Visual summary of an inventory file check (wizard and import dialog share it): status, valid-row bar, issues, preview.
import { StatusLabel } from "../../components";
import type { InventoryValidation } from "../../services/types";
import s from "./importcheck.module.css";

export function ValidationView({ v, testId = "wizard-validation" }: { v: InventoryValidation; testId?: string }) {
  const total = v.report.rows_total ?? 0, valid = v.report.rows_valid ?? 0;
  const issues = v.report.errors ?? [];
  return (
    <div className={s.validation} data-testid={testId}>
      <div className={s.valHead}>
        <StatusLabel status={v.status} size="lg" label={v.status === "SUCCEEDED" ? "Ready to import" : v.status === "PARTIAL" ? "Some rows need fixing" : "Cannot import"} />
        <span>{valid} of {total} row{total === 1 ? "" : "s"} valid</span>
      </div>
      <div className={s.valBar} role="img" aria-label={`${valid} valid rows and ${total - valid} rows with errors`}>
        {total > 0 && <span className={s.valOk} style={{ width: `${(valid / total) * 100}%` }} />}
        {total - valid > 0 && <span className={s.valBad} style={{ width: `${((total - valid) / Math.max(total, 1)) * 100}%` }} />}
        {total === 0 && <span className={s.valBad} style={{ width: "100%" }} />}
      </div>
      {issues.length > 0 && (
        <ul className={s.issues}>
          {issues.slice(0, 6).map((e, i) => (
            <li key={i}><code>{e.code}</code><span>{e.row ? `Row ${e.row}: ` : ""}{e.message}</span></li>
          ))}
          {issues.length > 6 && <li className="muted">and {issues.length - 6} more</li>}
        </ul>
      )}
      {v.preview.length > 0 && (
        <div className={s.preview}>
          <span className="muted small">Exchanges in the file</span>
          <div className={s.previewChips}>{v.preview.slice(0, 12).map((p) => <span key={p.exchange_id} title={p.flow_name}>{p.exchange_id}</span>)}{v.preview.length > 12 && <span>+{v.preview.length - 12}</span>}</div>
        </div>
      )}
    </div>
  );
}
