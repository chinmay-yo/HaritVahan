// Reviewer notes attached to one target (exchange, check, scenario, source). Used to document how a warning was handled.
import { useState } from "react";
import { Button, ErrorState, Field, StatusLabel, TextArea } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { api } from "../../services/api";
import { invalidate, useMutation, useQuery } from "../../services/query";
import { fmtDate } from "../../lib/format";

export function NotesForTarget({ targetType, targetId, label }: { targetType: "exchange" | "result" | "scenario" | "source" | "study"; targetId: string; label: string }) {
  const wb = useWorkbench();
  const sid = wb.studyId;
  const q = useQuery(sid ? `annotations:${sid}` : null, (sig) => api.annotations(sid!, sig));
  const [text, setText] = useState("");
  const add = useMutation(async () => {
    const a = await api.addAnnotation(sid!, { body: text, target_type: targetType, target_id: targetId });
    setText("");
    invalidate(`annotations:${sid}`, `audit:${sid}`);
    return a;
  });
  const toggle = useMutation(async (aid: string, status: "OPEN" | "RESOLVED") => {
    const a = await api.setAnnotation(aid, status);
    invalidate(`annotations:${sid}`, `audit:${sid}`);
    return a;
  });
  const notes = (q.data?.annotations ?? []).filter((a) => a.target_type === targetType && a.target_id === targetId);
  return (
    <div style={{ display: "grid", gap: 8 }} data-testid={`notes-${targetId}`}>
      {notes.length > 0 && (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 6 }}>
          {notes.map((a) => (
            <li key={a.annotation_id} style={{ padding: "6px 10px", borderLeft: `3px solid var(${a.status === "OPEN" ? "--st-warn" : "--st-pass"})`, background: "var(--sheet-sunk)", fontSize: 13, display: "grid", gap: 4 }}>
              <span>{a.body}</span>
              <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 11, color: "var(--muted)" }}>
                <StatusLabel status={a.status} /> {a.author}, {fmtDate(a.created_at)}
                <Button size="sm" variant="quiet" disabled={wb.readOnly} onClick={() => toggle.run(a.annotation_id, a.status === "OPEN" ? "RESOLVED" : "OPEN")}>{a.status === "OPEN" ? "Mark resolved" : "Reopen"}</Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Field label={label}>{(id) => <TextArea id={id} value={text} onChange={setText} rows={2} placeholder="How this was reviewed, resolved or accepted, with evidence" testId={`note-input-${targetId}`} />}</Field>
      <div><Button size="sm" onClick={() => add.run()} pending={add.pending} disabled={!text.trim() || wb.readOnly} title={wb.readOnly ? "Read-only demo: notes are disabled" : undefined}>Add note</Button></div>
      {add.error && <ErrorState error={add.error} compact />}
    </div>
  );
}
