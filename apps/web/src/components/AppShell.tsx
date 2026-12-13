// Application frame: navigation rail, context bar, main region, status strip. Domain-neutral (content comes in as props).
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import s from "./AppShell.module.css";

export interface NavItem { key: string; label: string; href: string; active: boolean; shortcut?: string }

export function AppShell({ brand, nav, top, status, footnote, children, overlay }: {
  brand: ReactNode;
  nav: NavItem[];
  top: ReactNode;
  status: ReactNode;
  footnote?: ReactNode;
  children: ReactNode;
  overlay?: ReactNode;
}) {
  // Publish the context-bar height so overlays (drawers) never cover the study context.
  const shellRef = useRef<HTMLDivElement | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = topRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => {
      const h = el.getBoundingClientRect().bottom;
      document.documentElement.style.setProperty("--top-h", `${Math.round(h)}px`);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className={s.shell} ref={shellRef}>
      <a className={s.skip} href="#main-content" onClick={(e: { preventDefault(): void }) => { e.preventDefault(); document.getElementById("main-content")?.focus(); }}>Skip to content</a>
      <nav className={s.rail} aria-label="Workbench sections">
        <div className={s.brand}>{brand}</div>
        <div className={s.nav}>
          {nav.map((n) => (
            <a key={n.key} className={s.navLink} href={n.href} aria-current={n.active ? "page" : undefined} data-nav={n.key}>
              <span className={s.navKey} aria-hidden="true">{n.shortcut}</span>
              <span>{n.label}</span>
            </a>
          ))}
        </div>
        {footnote && <div className={s.railFoot}>{footnote}</div>}
      </nav>
      <div className={s.top} ref={topRef}>{top}</div>
      <main className={s.main} id="main-content" tabIndex={-1}>
        <div className={s.mainInner}>{children}</div>
      </main>
      <div className={s.status}>{status}</div>
      {overlay}
    </div>
  );
}
