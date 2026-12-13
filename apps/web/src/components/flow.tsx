// Stepper (progress through a short task) and Dropzone (file picking by drag-and-drop or browse). Domain-neutral.
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { Icon } from "./icons";
import s from "./flow.module.css";

export interface StepDef { key: string; label: string; hint?: string }

/** Horizontal steps joined by a line. Completed steps can be revisited; later steps cannot be skipped to. */
export function Stepper({ steps, current, onSelect, testId }: { steps: StepDef[]; current: number; onSelect?: (index: number) => void; testId?: string }) {
  return (
    <ol className={s.stepper} data-testid={testId} aria-label="Progress">
      {steps.map((st, i) => {
        const state = i < current ? "done" : i === current ? "current" : "todo";
        const clickable = !!onSelect && i < current;
        const body = (
          <>
            <span className={s.stepDot} aria-hidden="true">{state === "done" ? <Icon name="check" size={13} /> : i + 1}</span>
            <span className={s.stepText}>
              <span className={s.stepLabel}>{st.label}</span>
              {st.hint && <span className={s.stepHint}>{st.hint}</span>}
            </span>
          </>
        );
        return (
          <li key={st.key} className={`${s.step} ${s[state]}`} aria-current={state === "current" ? "step" : undefined}>
            {clickable ? (
              <button type="button" className={s.stepBtn} onClick={() => onSelect!(i)} aria-label={`Back to step ${i + 1}: ${st.label}`}>{body}</button>
            ) : <span className={s.stepBtn}>{body}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export interface DropzoneProps {
  accept: string;
  file: File | null;
  onFile: (f: File | null) => void;
  title?: ReactNode;
  hint?: ReactNode;
  testId?: string;
  inputTestId?: string;
}

/** Drag a file in or browse for one. Keyboard users get the native file input (the whole zone is its label). */
export function Dropzone({ accept, file, onFile, title = "Drop a file here", hint, testId, inputTestId }: DropzoneProps) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  return (
    <div className={`${s.drop} ${over ? s.dropOver : ""} ${file ? s.dropHas : ""}`} data-testid={testId}
      onDragOver={(e: { preventDefault(): void }) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e: { preventDefault(): void; dataTransfer: DataTransfer }) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) onFile(f); }}>
      <label className={s.dropLabel}>
        <span className={s.dropIcon} aria-hidden="true"><Icon name={file ? "file" : "upload"} size={22} /></span>
        {file ? (
          <span className={s.dropText}><b>{file.name}</b><span>{(file.size / 1024).toFixed(1)} KiB. Drop another file or browse to replace it.</span></span>
        ) : (
          <span className={s.dropText}><b>{title}</b><span>{hint ?? "or browse for one"}</span></span>
        )}
        <input ref={input} className={s.dropInput} type="file" accept={accept} data-testid={inputTestId}
          onChange={(e: { target: HTMLInputElement }) => onFile(e.target.files?.[0] ?? null)} />
      </label>
      {file && <button type="button" className={s.dropClear} onClick={() => { onFile(null); if (input.current) input.current.value = ""; }}>Remove</button>}
    </div>
  );
}
