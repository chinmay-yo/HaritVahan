// Application root: providers, shell, page routing, drill-down host and global keyboard shortcuts.
import { useCallback, useEffect, useState } from "react";
import { AppShell, DetailDrawer, ToastProvider } from "../components";
import { ComponentGallery } from "../modules/gallery/ComponentGallery";
import { ExchangeDrawer } from "../modules/inventory/ExchangeDrawer";
import { InventoryPage } from "../modules/inventory/InventoryPage";
import { MethodologyPage } from "../modules/methodology/MethodologyPage";
import { OverviewPage } from "../modules/overview/OverviewPage";
import { ProvenancePage } from "../modules/provenance/ProvenancePage";
import { SourceDrawer } from "../modules/provenance/SourceDrawer";
import { ResultDrawerBody, resultDrawerTitle } from "../modules/results/ResultDrawer";
import { ResultsPage } from "../modules/results/ResultsPage";
import { ScenariosPage } from "../modules/scenarios/ScenariosPage";
import { StudiesPage } from "../modules/study/StudiesPage";
import { CheckDrawer } from "../modules/validation/CheckDetails";
import { ValidationPage } from "../modules/validation/ValidationPage";
import { BrandMark, ContextBar, StatusStrip } from "./chrome";
import { CommandPalette } from "./CommandPalette";
import { NAV } from "./nav";
import { hrefFor, navigate } from "./router";
import { useWorkbench, WorkbenchProvider } from "./workbench";

function DrillHost() {
  const wb = useWorkbench();
  const t = wb.drill;
  if (!t) return null;
  if (t.kind === "exchange") return <ExchangeDrawer id={t.id} onClose={wb.closeDrill} />;
  if (t.kind === "source") return <SourceDrawer id={t.id} onClose={wb.closeDrill} />;
  if (t.kind === "check") return <CheckDrawer id={t.id} onClose={wb.closeDrill} />;
  const r = wb.calc.data?.result;
  const head = resultDrawerTitle(t, r);
  return (
    <DetailDrawer open kind={head.kind} title={head.title} onClose={wb.closeDrill} wide testId="result-drawer"
      subtitle={r ? `${r.scenario.name}; kg CO₂e per ${r.functional_unit.description}` : undefined}>
      {r ? <ResultDrawerBody target={t} r={r} /> : <p className="muted">The result is still calculating.</p>}
    </DetailDrawer>
  );
}

function Page() {
  const wb = useWorkbench();
  switch (wb.route.page) {
    case "studies": return <StudiesPage />;
    case "inventory": return <InventoryPage />;
    case "provenance": return <ProvenancePage />;
    case "scenarios": return <ScenariosPage />;
    case "results": return <ResultsPage />;
    case "validation": return <ValidationPage />;
    case "methodology": return <MethodologyPage />;
    case "components": return <ComponentGallery />;
    default: return <OverviewPage />;
  }
}

function Shell() {
  const wb = useWorkbench();
  const [palette, setPalette] = useState(false);
  const openPalette = useCallback(() => setPalette(true), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(true); return; }
      if (typing || e.altKey || e.ctrlKey || e.metaKey || document.querySelector("dialog[open]")) return;
      if (e.key === "/") { e.preventDefault(); setPalette(true); return; }
      const n = NAV.find((x) => x.shortcut === e.key);
      if (n) navigate(n.key, { drill: null });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const label = NAV.find((n) => n.key === wb.route.page)?.label ?? (wb.route.page === "components" ? "Component examples" : "Overview");
    document.title = `${label}: HaritVahan`;
  }, [wb.route.page]);

  return (
    <AppShell
      brand={<BrandMark />}
      nav={NAV.map((n) => ({ key: n.key, label: n.label, href: hrefFor(n.key, { drill: null, tab: null, panel: null }), active: wb.route.page === n.key, shortcut: n.shortcut }))}
      top={<ContextBar onSearch={openPalette} />}
      status={<StatusStrip />}
      footnote={<>Team HaritVahan, IIIT Nagpur. Green Auto India challenge, Techfest 2026-27. Press 1–8 to switch sections.</>}
      overlay={<><DrillHost /><CommandPalette open={palette} onClose={() => setPalette(false)} /></>}>
      <Page />
    </AppShell>
  );
}

export function App() {
  return (
    <WorkbenchProvider>
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </WorkbenchProvider>
  );
}
