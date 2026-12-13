// DetailDrawer, Dialog, ConfirmDialog and Toasts.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "./controls";
import s from "./overlay.module.css";

export interface DetailDrawerProps {
  open: boolean;
  kind?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  testId?: string;
}

/** Right-hand evidence drawer. Non-modal; Esc closes it and focus returns to where it was opened from. */
export function DetailDrawer({ open, kind, title, subtitle, onClose, children, footer, wide, testId }: DetailDrawerProps) {
  const ref = useRef<HTMLElement | null>(null);
  const returnTo = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return undefined;
    returnTo.current = document.activeElement;
    const t = window.setTimeout(() => ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement)?.closest?.("dialog")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      const r = returnTo.current as HTMLElement | null;
      if (r && document.contains(r)) r.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <aside className={`${s.drawer} ${wide ? s.wide : ""}`} ref={ref} role="dialog" aria-modal="false" aria-label={typeof title === "string" ? title : "Details"} data-testid={testId ?? "detail-drawer"}>
      <div className={s.drawerHead}>
        <div>
          {kind && <div className={s.drawerKind}>{kind}</div>}
          <h2 className={s.drawerTitle}>{title}</h2>
          {subtitle && <div className={s.drawerSub}>{subtitle}</div>}
        </div>
        <button type="button" className={s.close} onClick={onClose} aria-label="Close details" data-autofocus>×</button>
      </div>
      <div className={s.drawerBody}>{children}</div>
      {footer && <div className={s.drawerFoot}>{footer}</div>}
    </aside>
  );
}

/** A titled block inside a drawer. */
export function DrawerSection({ title, children, testId }: { title: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section className={s.section} data-testid={testId}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  tone?: "default" | "danger";
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Modal confirmation built on <dialog> (focus trap and Esc handled by the browser). */
export function ConfirmDialog({ open, title, children, confirmLabel, tone = "default", pending, onConfirm, onCancel }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={s.dialog} onCancel={(e: Event) => { e.preventDefault(); onCancel(); }} aria-labelledby="confirm-title" data-testid="confirm-dialog">
      {open && (
        <div className={s.dialogInner}>
          <h2 id="confirm-title">{title}</h2>
          <div>{children}</div>
          <div className={s.dialogActions}>
            <Button variant="secondary" onClick={onCancel}>Cancel</Button>
            <Button variant={tone === "danger" ? "danger" : "primary"} onClick={onConfirm} pending={pending} testId="confirm-action">{confirmLabel}</Button>
          </div>
        </div>
      )}
    </dialog>
  );
}

export interface DialogProps {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Content shown under the title row, for example a stepper. */
  header?: ReactNode;
  size?: "md" | "lg";
  testId?: string;
}

/** Large modal for focused tasks (study creation, imports). Built on <dialog>: the browser traps focus; Esc closes. */
export function Dialog({ open, title, description, onClose, children, footer, header, size = "lg", testId }: DialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const inner = useRef<HTMLDivElement | null>(null);
  const titleId = useRef(`dlg-${Math.random().toString(36).slice(2, 9)}`).current;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Start at the top of the dialog (APG pattern for long dialogs) rather than ringing the close button;
      // an element marked data-autofocus takes the focus instead when present.
      (d.querySelector<HTMLElement>("[data-autofocus]") ?? inner.current)?.focus({ preventScroll: true });
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={`${s.sheetDialog} ${size === "md" ? s.sheetMd : ""}`} onCancel={(e: Event) => { e.preventDefault(); onClose(); }}
      aria-labelledby={titleId} data-testid={testId}>
      {open && (
        <div className={s.sheetInner} ref={inner} tabIndex={-1}>
          <div className={s.sheetHead}>
            <div className={s.sheetTitleRow}>
              <div>
                <h2 id={titleId} className={s.sheetTitle}>{title}</h2>
                {description && <p className={s.sheetDesc}>{description}</p>}
              </div>
              <button type="button" className={s.close} onClick={onClose} aria-label="Close">×</button>
            </div>
            {header && <div className={s.sheetHeader}>{header}</div>}
          </div>
          <div className={s.sheetBody}>{children}</div>
          {footer && <div className={s.sheetFoot}>{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

interface Toast { id: number; text: string; tone: "ok" | "fail" }
const ToastCtx = createContext<(text: string, tone?: "ok" | "fail") => void>(() => undefined);

/** Toast host; announces messages politely. Use `useToast()` to push a message. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: "ok" | "fail" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), tone === "fail" ? 9000 : 5000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className={s.toasts} role="status" aria-live="polite" data-testid="toasts">
        {items.map((t) => (
          <div key={t.id} className={`${s.toast} ${t.tone === "fail" ? s.toastFail : ""}`}>
            <span>{t.text}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))}>×</button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}
