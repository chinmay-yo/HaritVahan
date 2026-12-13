// Application frame: grouped sidebar navigation, top bar, main region, status strip. Domain-neutral (content comes in as props).
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Icon } from "./icons";
import s from "./AppShell.module.css";

export interface NavItem { key: string; label: string; href: string; active: boolean; shortcut?: string; icon?: string }
export interface NavGroup { label: string; items: NavItem[] }

export function AppShell({ brand, nav, top, status, footnote, sideAction, children, overlay }: {
  brand: ReactNode;
  /** Sidebar groups, rendered in order. A flat list is accepted for compatibility and shown as one group. */
  nav: NavGroup[] | NavItem[];
  top: ReactNode;
  status: ReactNode;
  footnote?: ReactNode;
  /** Primary action shown at the top of the sidebar (for example "New study"). */
  sideAction?: ReactNode;
  children: ReactNode;
  overlay?: ReactNode;
}) {
  // Publish the top-bar height so overlays (drawers) never cover the study context.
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
  const groups: NavGroup[] = nav.length && "items" in (nav[0] as NavGroup) ? (nav as NavGroup[]) : [{ label: "", items: nav as NavItem[] }];
  return (
    <div className={s.shell}>
      <a className={s.skip} href="#main-content" onClick={(e: { preventDefault(): void }) => { e.preventDefault(); document.getElementById("main-content")?.focus(); }}>Skip to content</a>
      <nav className={s.rail} aria-label="Workbench sections">
        <div className={s.brand}>{brand}</div>
        {sideAction && <div className={s.sideAction}>{sideAction}</div>}
        <div className={s.nav}>
          {groups.map((g) => (
            <div key={g.label || "all"} className={s.group} role="group" aria-label={g.label || undefined}>
              {g.label && <div className={s.groupLabel} aria-hidden="true">{g.label}</div>}
              {g.items.map((n) => (
                <a key={n.key} className={s.navLink} href={n.href} aria-current={n.active ? "page" : undefined} data-nav={n.key}
                  title={n.shortcut ? `${n.label} (press ${n.shortcut})` : n.label} aria-keyshortcuts={n.shortcut}>
                  {n.icon && <Icon name={n.icon} className={s.navIcon} />}
                  <span className={s.navLabel}>{n.label}</span>
                  {n.shortcut && <span className={s.navKey} aria-hidden="true">{n.shortcut}</span>}
                </a>
              ))}
            </div>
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
