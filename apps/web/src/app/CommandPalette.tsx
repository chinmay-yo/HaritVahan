// Ctrl+K lookup across sections, studies, scenarios, exchanges, sources and benchmarks (Bloomberg ref. 6/41 adapted).
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { api } from "../services/api";
import type { SearchResult } from "../services/types";
import { NAV } from "./nav";
import { navigate } from "./router";
import { useWorkbench } from "./workbench";
import s from "./shell.module.css";

interface Item { id: string; type: string; label: string; detail?: string; run: () => void }

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const wb = useWorkbench();
  const ref = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<SearchResult[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      setQ("");
      setRemote([]);
      setActive(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (!open || q.trim().length < 2) {
      setRemote([]);
      return undefined;
    }
    const ctl = new AbortController();
    const t = window.setTimeout(() => {
      api.search(q.trim(), ctl.signal).then((r) => setRemote(r.results)).catch(() => setRemote([]));
    }, 140);
    return () => {
      window.clearTimeout(t);
      ctl.abort();
    };
  }, [q, open]);

  const items: Item[] = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out: Item[] = [];
    for (const n of NAV) {
      if (!needle || n.label.toLowerCase().includes(needle) || n.summary.toLowerCase().includes(needle)) {
        out.push({ id: `nav:${n.key}`, type: "Section", label: n.label, detail: n.summary, run: () => navigate(n.key, { drill: null }) });
      }
    }
    for (const sc of wb.study.data?.scenarios ?? []) {
      if (needle && (sc.name.toLowerCase().includes(needle) || sc.scenario_id.toLowerCase().includes(needle))) {
        out.push({ id: `sc:${sc.scenario_id}`, type: "Scenario", label: sc.name, detail: sc.scenario_id, run: () => wb.selectScenario(sc.scenario_id) });
      }
    }
    for (const r of remote) {
      const id = `${r.type}:${r.study_id ?? ""}:${r.id}`;
      if (out.some((o) => o.id === id)) continue;
      const run = () => {
        if (r.type === "study") wb.selectStudy(r.id, "overview");
        else if (r.type === "exchange") navigate("inventory", { study: r.study_id ?? null, drill: `exchange:${r.id}` });
        else if (r.type === "scenario") navigate("scenarios", { study: r.study_id ?? null, scenario: r.id });
        else if (r.type === "source") wb.openDrill({ kind: "source", id: r.id });
        else if (r.type === "benchmark") navigate("validation", { drill: null, benchmark: r.id });
        else if (r.type === "factor") navigate("provenance", { tab: "factors", factor: r.id });
      };
      out.push({ id, type: r.type.charAt(0).toUpperCase() + r.type.slice(1), label: r.label, detail: r.detail ?? r.id, run });
    }
    return out.slice(0, 40);
  }, [q, remote, wb]);

  useEffect(() => {
    if (active >= items.length) setActive(0);
  }, [items.length, active]);

  const choose = (i: number) => {
    const it = items[i];
    if (!it) return;
    onClose();
    window.setTimeout(it.run, 0);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(active); }
  };

  let lastType = "";
  return (
    <dialog ref={ref} className={s.palette} onCancel={(e: Event) => { e.preventDefault(); onClose(); }} onClick={(e: MouseEvent) => { if (e.target === ref.current) onClose(); }}
      aria-label="Search the workbench" data-testid="command-palette">
      {open && (
        <div className={s.paletteInner}>
          <input ref={inputRef} className={s.paletteInput} value={q} placeholder="Search sections, studies, scenarios, exchanges, sources, benchmarks"
            onChange={(e: { target: HTMLInputElement }) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKey}
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[active] ? `pal-${active}` : undefined} data-testid="palette-input" />
          <ul className={s.paletteList} id="palette-list" role="listbox" aria-label="Results">
            {items.length === 0 && <li className={s.paletteGroup}>No matches. Try a material (graphite), a source (CEA) or an exchange id (X13).</li>}
            {items.map((it, i) => {
              const header = it.type !== lastType ? it.type : null;
              lastType = it.type;
              return (
                <li key={it.id} role="presentation">
                  {header && <div className={s.paletteGroup} aria-hidden="true">{header}s</div>}
                  <div id={`pal-${i}`} role="option" aria-selected={i === active} className={s.paletteItem} onMouseEnter={() => setActive(i)} onClick={() => choose(i)}>
                    <span className={s.paletteType}>{it.type}</span>
                    <span className={s.paletteLabel}>{it.label}<span className={s.paletteDetail}>{it.detail}</span></span>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className={s.paletteFoot}><span>↑ ↓ to move</span><span>Enter to open</span><span>Esc to close</span></div>
        </div>
      )}
    </dialog>
  );
}
